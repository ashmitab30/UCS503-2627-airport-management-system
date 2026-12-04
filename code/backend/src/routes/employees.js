import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { pool } from '../db/pool.js';
import { INVITED_PASSWORD_SENTINEL, isAccountInvited } from '../utils/password.js';
import { buildInviteUrl, sendStaffInvitationEmail } from '../utils/mail.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

export const employeesRouter = Router();

const STAFF_ROLES = ['ground_crew', 'security', 'medical', 'ops_manager', 'admin'];
const INVITE_EXPIRY_HOURS = 48;

const createEmployeeSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(120, 'name must be at most 120 characters'),
  email: z
    .string()
    .trim()
    .email('Valid email is required')
    .max(255, 'email must be at most 255 characters')
    .transform((val) => val.toLowerCase()),
  role: z.enum(STAFF_ROLES, {
    errorMap: () => ({ message: `role must be one of: ${STAFF_ROLES.join(', ')}` }),
  }),
  department: z.string().trim().min(1, 'department is required').max(100),
  role_title: z.string().trim().min(1, 'role_title is required').max(100),
  certification: z.string().trim().max(200).optional().nullable(),
  shift_pattern: z.string().trim().max(100).optional().nullable(),
});

function generateInvitationToken() {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

// POST /employees — admin only. Creates the User account (not yet activated),
// Employee record, and a 48-hour SHA-256 hashed invitation token in one
// transaction, then sends the invitation email. Never accepts or returns a
// password, token, or invitation link.
employeesRouter.post('/', authenticate, requireRole('admin'), validate({ body: createEmployeeSchema }), async (req, res) => {
  const { name, email, role, department, role_title, certification, shift_pattern } = req.body;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT id FROM "user" WHERE LOWER(BTRIM(email)) = LOWER($1)', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'An account with that email already exists' });
    }

    const userResult = await client.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role`,
      [name, email, INVITED_PASSWORD_SENTINEL, role]
    );
    const user = userResult.rows[0];

    const employeeResult = await client.query(
      `INSERT INTO employee (user_id, department, role_title, certification, shift_pattern, status)
       VALUES ($1, $2, $3, $4, $5, 'active')
       RETURNING id, user_id, department, role_title, certification, shift_pattern, status`,
      [user.id, department, role_title, certification || null, shift_pattern || null]
    );

    const { token, tokenHash } = generateInvitationToken();
    const expiresAt = new Date(Date.now() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000);

    await client.query(
      `INSERT INTO staff_invitation (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    await client.query('COMMIT');

    const mailResult = await sendStaffInvitationEmail({
      to: user.email,
      name: user.name,
      role: user.role,
      inviteUrl: buildInviteUrl(token),
      expiresHours: INVITE_EXPIRY_HOURS,
    });

    const emailSent = Boolean(mailResult?.sent);

    res.status(201).json({
      employee: { ...employeeResult.rows[0], user, account_status: 'invited' },
      email_sent: emailSent,
      emailSent,
      message: emailSent
        ? `Invitation sent to ${user.email}`
        : 'Staff member created, but the invitation email could not be sent',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with that email already exists' });
    }
    console.error('create employee error:', err.message);
    res.status(500).json({ error: 'Could not create employee' });
  } finally {
    client.release();
  }
});

// Shared handler for POST /employees/:id/resend-invite and legacy alias
// POST /employees/:id/resend-credentials — admin only.
// Invalidates previous unused invitation tokens, issues a new 48-hour token,
// sends the invitation email, and never returns a password, token, or link.
async function handleResendInvite(req, res) {
  const employeeId = parseInt(req.params.id, 10);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return res.status(400).json({ error: 'Invalid employee ID' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT e.id, e.user_id, u.name, u.email, u.role, u.password_hash
       FROM employee e
       JOIN "user" u ON u.id = e.user_id
       WHERE e.id = $1
       FOR UPDATE OF u`,
      [employeeId]
    );

    if (rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Employee not found' });
    }

    const emp = rows[0];
    if (!isAccountInvited(emp.password_hash)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Account is already activated' });
    }

    await client.query(
      `UPDATE staff_invitation
       SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [emp.user_id]
    );

    const { token, tokenHash } = generateInvitationToken();
    const expiresAt = new Date(Date.now() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000);

    await client.query(
      `INSERT INTO staff_invitation (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [emp.user_id, tokenHash, expiresAt]
    );

    await client.query('COMMIT');

    const mailResult = await sendStaffInvitationEmail({
      to: emp.email,
      name: emp.name,
      role: emp.role,
      inviteUrl: buildInviteUrl(token),
      expiresHours: INVITE_EXPIRY_HOURS,
    });

    const emailSent = Boolean(mailResult?.sent);

    res.json({
      ok: true,
      email_sent: emailSent,
      emailSent,
      message: emailSent
        ? `Invitation sent to ${emp.email}`
        : 'The invitation email could not be sent',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('resend invite error:', err.message);
    res.status(500).json({ error: 'Could not resend invitation' });
  } finally {
    client.release();
  }
}

employeesRouter.post('/:id/resend-invite', authenticate, requireRole('admin'), handleResendInvite);
employeesRouter.post('/:id/resend-credentials', authenticate, requireRole('admin'), handleResendInvite);

// GET /employees — admin + ops_manager. Simple listing, optional
// ?department= and ?status= filters.
employeesRouter.get('/', authenticate, requireRole('admin', 'ops_manager'), async (req, res) => {
  const { department, status } = req.query;
  const conditions = [];
  const params = [INVITED_PASSWORD_SENTINEL];

  if (department) {
    params.push(department);
    conditions.push(`e.department = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`e.status = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const { rows } = await pool.query(
      `SELECT e.id, e.department, e.role_title, e.certification, e.shift_pattern, e.status,
              u.id AS user_id, u.name, u.email, u.role,
              CASE WHEN u.password_hash = $1 THEN 'invited' ELSE 'active' END AS account_status
       FROM employee e
       JOIN "user" u ON u.id = e.user_id
       ${where}
       ORDER BY e.id`,
      params
    );
    res.json({ employees: rows });
  } catch (err) {
    console.error('list employees error:', err.message);
    res.status(500).json({ error: 'Could not list employees' });
  }
});

// GET /employees/:id
employeesRouter.get('/:id', authenticate, requireRole('admin', 'ops_manager'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.id, e.department, e.role_title, e.certification, e.shift_pattern, e.status,
              u.id AS user_id, u.name, u.email, u.role,
              CASE WHEN u.password_hash = $2 THEN 'invited' ELSE 'active' END AS account_status
       FROM employee e
       JOIN "user" u ON u.id = e.user_id
       WHERE e.id = $1`,
      [req.params.id, INVITED_PASSWORD_SENTINEL]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
    res.json({ employee: rows[0] });
  } catch (err) {
    console.error('get employee error:', err.message);
    res.status(500).json({ error: 'Could not fetch employee' });
  }
});

// PATCH /employees/:id/status — admin only. active <-> on_leave.
employeesRouter.patch('/:id/status', authenticate, requireRole('admin'), async (req, res) => {
  const employeeId = parseInt(req.params.id, 10);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return res.status(400).json({ error: 'Invalid employee ID' });
  }

  const { status } = req.body;
  if (!['active', 'on_leave'].includes(status)) {
    return res.status(400).json({ error: "status must be 'active' or 'on_leave'" });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const targetRes = await client.query(
      `SELECT e.id, e.status, u.role
       FROM employee e
       JOIN "user" u ON u.id = e.user_id
       WHERE e.id = $1
       FOR UPDATE OF e`,
      [employeeId]
    );
    if (targetRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Employee not found' });
    }

    const target = targetRes.rows[0];
    if (status === 'on_leave' && target.role === 'admin' && target.status === 'active') {
      const otherAdmins = await client.query(
        `SELECT e.id
         FROM employee e
         JOIN "user" u ON u.id = e.user_id
         WHERE u.role = 'admin' AND e.status = 'active' AND e.id <> $1
         FOR UPDATE OF e`,
        [employeeId]
      );
      if (otherAdmins.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Cannot put the last active admin on leave' });
      }
    }

    const { rows } = await client.query(
      `UPDATE employee SET status = $1 WHERE id = $2 RETURNING id, status`,
      [status, employeeId]
    );
    await client.query('COMMIT');
    res.json({ employee: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('update employee status error:', err.message);
    res.status(500).json({ error: 'Could not update employee status' });
  } finally {
    client.release();
  }
});
