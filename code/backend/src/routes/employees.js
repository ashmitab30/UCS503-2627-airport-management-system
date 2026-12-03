import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { hashPassword } from '../utils/password.js';
import { sendStaffCredentialsEmail } from '../utils/mail.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { attachDevPassword } from '../utils/devPassword.js';

export const employeesRouter = Router();

const STAFF_ROLES = ['ground_crew', 'security', 'medical', 'ops_manager', 'admin'];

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

// POST /employees — admin only. Creates the User account AND the
// Employee record in one transaction, since an employee without a
// login is useless and a staff-role user without an employee record
// is a data-integrity gap. Returns a one-time temp password so the
// admin can hand it to the new hire; only its hash is ever stored.
employeesRouter.post('/', authenticate, requireRole('admin'), validate({ body: createEmployeeSchema }), async (req, res) => {
  const { name, email, role, department, role_title, certification, shift_pattern } = req.body;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query('SELECT id FROM "user" WHERE LOWER(email) = LOWER($1)', [email]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'An account with that email already exists' });
    }

    // Temp password: admin should tell the employee to change it on
    // first login. Real systems would email a reset link instead —
    // out of scope here, called out as a simplification.
    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);

    const userResult = await client.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role`,
      [name, email, passwordHash, role]
    );
    const user = userResult.rows[0];

    const employeeResult = await client.query(
      `INSERT INTO employee (user_id, department, role_title, certification, shift_pattern, status)
       VALUES ($1, $2, $3, $4, $5, 'active')
       RETURNING id, user_id, department, role_title, certification, shift_pattern, status`,
      [user.id, department, role_title, certification || null, shift_pattern || null]
    );

    await client.query('COMMIT');

    const mailResult = await sendStaffCredentialsEmail({
      to: user.email,
      name: user.name,
      email: user.email,
      tempPassword,
      role: user.role,
    });

    if (process.env.NODE_ENV === 'production' && !mailResult.sent) {
      return res.status(500).json({ error: 'Could not send employee credentials email' });
    }

    res.status(201).json(
      attachDevPassword(
        {
          employee: { ...employeeResult.rows[0], user },
          emailSent: mailResult.sent,
          message: `Staff member registered; credentials have been emailed to ${user.email}`,
        },
        tempPassword,
        mailResult.sent,
        mailResult
      )
    );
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

// POST /employees/:id/resend-credentials — admin only.
// Generates a new random temporary password, updates password_hash,
// emails credentials to the employee, and NEVER returns the password in response.
employeesRouter.post('/:id/resend-credentials', authenticate, requireRole('admin'), async (req, res) => {
  const employeeId = parseInt(req.params.id, 10);
  if (isNaN(employeeId)) return res.status(400).json({ error: 'Invalid employee ID' });

  try {
    const { rows } = await pool.query(
      `SELECT e.id, e.user_id, u.name, u.email, u.role
       FROM employee e
       JOIN "user" u ON u.id = e.user_id
       WHERE e.id = $1`,
      [employeeId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const emp = rows[0];
    const tempPassword = generateTempPassword();
    const newHash = await hashPassword(tempPassword);

    await pool.query('UPDATE "user" SET password_hash = $1 WHERE id = $2', [newHash, emp.user_id]);

    const mailResult = await sendStaffCredentialsEmail({
      to: emp.email,
      name: emp.name,
      email: emp.email,
      tempPassword,
      role: emp.role,
    });

    if (process.env.NODE_ENV === 'production' && !mailResult.sent) {
      return res.status(500).json({ error: 'Failed to send credentials email' });
    }

    res.json(
      attachDevPassword(
        {
          ok: true,
          emailSent: mailResult.sent,
          message: `Credentials resent to ${emp.email}`,
        },
        tempPassword,
        mailResult.sent,
        mailResult
      )
    );
  } catch (err) {
    console.error('resend credentials error:', err.message);
    res.status(500).json({ error: 'Could not resend credentials' });
  }
});

// GET /employees — admin + ops_manager. Simple listing, optional
// ?department= and ?status= filters.
employeesRouter.get('/', authenticate, requireRole('admin', 'ops_manager'), async (req, res) => {
  const { department, status } = req.query;
  const conditions = [];
  const params = [];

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
              u.id AS user_id, u.name, u.email, u.role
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
              u.id AS user_id, u.name, u.email, u.role
       FROM employee e
       JOIN "user" u ON u.id = e.user_id
       WHERE e.id = $1`,
      [req.params.id]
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

function generateTempPassword() {
  // Not cryptographically precious — it's a one-time value the admin
  // relays out-of-band and the employee is expected to change. Good
  // enough for a school project; call this out in the report as a
  // simplification vs. a real email-based reset flow.
  return Math.random().toString(36).slice(-10) + 'A1!';
}