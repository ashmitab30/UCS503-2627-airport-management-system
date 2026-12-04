import express from 'express';
import http from 'http';
import { pool } from '../src/db/pool.js';
import { employeesRouter } from '../src/routes/employees.js';
import { hashPassword, INVITED_PASSWORD_SENTINEL } from '../src/utils/password.js';
import { signToken } from '../src/utils/jwt.js';

describe('Employee Invitation & Resend Tests (POST /employees)', () => {
  let server;
  let baseUrl;
  let adminUser;
  let adminToken;
  let nonAdminUser;
  let nonAdminToken;
  let createdEmployeeId;
  let createdUserId;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/employees', employeesRouter);

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const adminHash = await hashPassword('AdminPass123!');
    const aRes = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('Emp Test Admin', 'emp_admin_' || gen_random_uuid() || '@example.com', $1, 'admin')
       RETURNING id, name, email, role`,
      [adminHash]
    );
    adminUser = aRes.rows[0];
    adminToken = signToken(adminUser);

    const nonAdminHash = await hashPassword('StaffPass123!');
    const naRes = await pool.query(
      `INSERT INTO "user" (name, email, password_hash, role)
       VALUES ('Emp Test Staff', 'emp_staff_' || gen_random_uuid() || '@example.com', $1, 'ground_crew')
       RETURNING id, name, email, role`,
      [nonAdminHash]
    );
    nonAdminUser = naRes.rows[0];
    nonAdminToken = signToken(nonAdminUser);
  });

  afterAll(async () => {
    if (createdUserId) {
      await pool.query('DELETE FROM staff_invitation WHERE user_id = $1', [createdUserId]);
    }
    if (createdEmployeeId) {
      await pool.query('DELETE FROM employee WHERE id = $1', [createdEmployeeId]);
    }
    if (createdUserId) {
      await pool.query('DELETE FROM "user" WHERE id = $1', [createdUserId]);
    }
    if (adminUser) {
      await pool.query('DELETE FROM "user" WHERE id = $1', [adminUser.id]);
    }
    if (nonAdminUser) {
      await pool.query('DELETE FROM "user" WHERE id = $1', [nonAdminUser.id]);
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('1. POST /employees creates an invited employee without returning password or token', async () => {
    const email = `emp_new_${Date.now()}@meridianops.com`;
    const res = await fetch(`${baseUrl}/employees`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: 'New Hire Officer',
        email,
        role: 'security',
        department: 'Security',
        role_title: 'Security Officer',
        certification: 'Aviation Security',
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.employee).toBeDefined();
    expect(body.employee.user.email).toBe(email);
    expect(body.employee.account_status).toBe('invited');
    expect(body.tempPassword).toBeUndefined();
    expect(body.devTempPassword).toBeUndefined();
    expect(body.password).toBeUndefined();
    expect(body.token).toBeUndefined();
    expect(body.inviteUrl).toBeUndefined();
    expect(typeof body.email_sent).toBe('boolean');
    expect(body.emailSent).toBe(body.email_sent);
    expect(body.message).toMatch(/invitation/i);

    createdEmployeeId = body.employee.id;
    createdUserId = body.employee.user_id;

    const uRow = await pool.query('SELECT password_hash FROM "user" WHERE id = $1', [createdUserId]);
    expect(uRow.rows[0].password_hash).toBe(INVITED_PASSWORD_SENTINEL);

    const invRow = await pool.query(
      'SELECT token_hash, used_at FROM staff_invitation WHERE user_id = $1',
      [createdUserId]
    );
    expect(invRow.rows.length).toBe(1);
    expect(invRow.rows[0].token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(invRow.rows[0].used_at).toBeNull();
  });

  it('2. POST /employees/:id/resend-invite and legacy resend-credentials alias rotate invitation token hash without returning password or token', async () => {
    const beforeInv = await pool.query(
      'SELECT id, token_hash FROM staff_invitation WHERE user_id = $1 AND used_at IS NULL',
      [createdUserId]
    );
    expect(beforeInv.rows.length).toBe(1);
    const firstInvId = beforeInv.rows[0].id;
    const firstHash = beforeInv.rows[0].token_hash;

    const res1 = await fetch(`${baseUrl}/employees/${createdEmployeeId}/resend-invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
    });
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.ok).toBe(true);
    expect(typeof body1.email_sent).toBe('boolean');
    expect(body1.emailSent).toBe(body1.email_sent);
    expect(body1.message).toMatch(/invitation/i);
    expect(body1.tempPassword).toBeUndefined();
    expect(body1.devTempPassword).toBeUndefined();
    expect(body1.password).toBeUndefined();
    expect(body1.token).toBeUndefined();

    const oldRow = await pool.query('SELECT used_at FROM staff_invitation WHERE id = $1', [firstInvId]);
    expect(oldRow.rows[0].used_at).not.toBeNull();

    const midInv = await pool.query(
      'SELECT id, token_hash FROM staff_invitation WHERE user_id = $1 AND used_at IS NULL',
      [createdUserId]
    );
    expect(midInv.rows.length).toBe(1);
    expect(midInv.rows[0].token_hash).not.toBe(firstHash);

    // Legacy alias POST /employees/:id/resend-credentials also works
    const res2 = await fetch(`${baseUrl}/employees/${createdEmployeeId}/resend-credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
    });
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.ok).toBe(true);
    expect(body2.tempPassword).toBeUndefined();
    expect(body2.devTempPassword).toBeUndefined();
    expect(body2.password).toBeUndefined();
    expect(body2.token).toBeUndefined();

    const secondOldRow = await pool.query('SELECT used_at FROM staff_invitation WHERE id = $1', [midInv.rows[0].id]);
    expect(secondOldRow.rows[0].used_at).not.toBeNull();
  });

  it('3. POST /employees/:id/resend-invite and resend-credentials reject non-admin with 403', async () => {
    const res1 = await fetch(`${baseUrl}/employees/${createdEmployeeId}/resend-invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nonAdminToken}`,
      },
    });
    expect(res1.status).toBe(403);
    expect((await res1.json()).error).toBe('Forbidden');

    const res2 = await fetch(`${baseUrl}/employees/${createdEmployeeId}/resend-credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nonAdminToken}`,
      },
    });
    expect(res2.status).toBe(403);
    expect((await res2.json()).error).toBe('Forbidden');
  });
});
