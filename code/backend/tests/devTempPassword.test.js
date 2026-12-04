import { jest } from '@jest/globals';

const mockSendStaffInvitationEmail = jest.fn();
jest.unstable_mockModule('../src/utils/mail.js', () => ({
  sendStaffInvitationEmail: mockSendStaffInvitationEmail,
  sendPasswordChangeCodeEmail: jest.fn(),
  buildInviteUrl: (token) => `http://localhost:5173/set-password?token=${encodeURIComponent(token)}`,
}));

const express = (await import('express')).default;
const http = (await import('http')).default;
const { pool } = await import('../src/db/pool.js');
const { employeesRouter } = await import('../src/routes/employees.js');
const { hashPassword } = await import('../src/utils/password.js');
const { signToken } = await import('../src/utils/jwt.js');

function assertNoSecretLeakage(body, rawInviteUrl) {
  expect(body.devTempPassword).toBeUndefined();
  expect(body.tempPassword).toBeUndefined();
  expect(body.password).toBeUndefined();
  expect(body.token).toBeUndefined();
  expect(body.inviteUrl).toBeUndefined();
  expect(body.link).toBeUndefined();

  const serialized = JSON.stringify(body);
  expect(serialized).not.toContain('set-password?token=');
  expect(serialized).not.toContain('devTempPassword');
  expect(serialized).not.toContain('tempPassword');
  if (rawInviteUrl) {
    expect(serialized).not.toContain(rawInviteUrl);
    const tokenPart = rawInviteUrl.split('token=')[1];
    if (tokenPart) {
      expect(serialized).not.toContain(tokenPart);
    }
  }
}

describe('No Password or Token Leakage Across Environments & Mail Outcomes', () => {
  let server;
  let baseUrl;
  let adminUser;
  let adminToken;
  const createdEmployeeIds = [];
  const createdUserIds = [];
  const originalEnv = process.env.NODE_ENV;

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
       VALUES ('Leakage Check Admin', 'leak_admin_' || gen_random_uuid() || '@example.com', $1, 'admin')
       RETURNING id, name, email, role`,
      [adminHash]
    );
    adminUser = aRes.rows[0];
    adminToken = signToken(adminUser);
  });

  afterAll(async () => {
    process.env.NODE_ENV = originalEnv;
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM staff_invitation WHERE user_id = $1', [uid]);
    }
    for (const eid of createdEmployeeIds) {
      await pool.query('DELETE FROM employee WHERE id = $1', [eid]);
    }
    for (const uid of createdUserIds) {
      await pool.query('DELETE FROM "user" WHERE id = $1', [uid]);
    }
    if (adminUser) {
      await pool.query('DELETE FROM "user" WHERE id = $1', [adminUser.id]);
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    mockSendStaffInvitationEmail.mockReset();
  });

  const envs = ['development', 'test', 'production'];
  const mailOutcomes = [
    { label: 'sent', mockResult: { sent: true, provider: 'gmail_api' }, expectedEmailSent: true },
    { label: 'failed', mockResult: { sent: false, provider: 'gmail_api', error: 'GMAIL_SEND_FAILED' }, expectedEmailSent: false },
    { label: 'not configured', mockResult: { sent: false, provider: 'console', error: 'MAIL_NOT_CONFIGURED' }, expectedEmailSent: false },
  ];

  const matrix = [];
  for (const nodeEnv of envs) {
    for (const outcome of mailOutcomes) {
      matrix.push([nodeEnv, outcome.label, outcome.mockResult, outcome.expectedEmailSent]);
    }
  }

  test.each(matrix)(
    'NODE_ENV=%s, mail=%s -> create, resend-invite, and resend-credentials never leak secrets and report accurate email_sent',
    async (nodeEnv, _label, mockResult, expectedEmailSent) => {
      process.env.NODE_ENV = nodeEnv;
      mockSendStaffInvitationEmail.mockResolvedValue(mockResult);

      const uniqueEmail = `matrix_${nodeEnv}_${Date.now()}_${Math.floor(Math.random() * 1e6)}@meridianops.com`;

      // 1. POST /employees
      const createRes = await fetch(`${baseUrl}/employees`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: 'Matrix Staff',
          email: uniqueEmail,
          role: 'ground_crew',
          department: 'Ground Operations',
          role_title: 'Baggage Handler',
        }),
      });

      expect(createRes.status).toBe(201);
      const createBody = await createRes.json();
      expect(createBody.employee).toBeDefined();
      expect(createBody.email_sent).toBe(expectedEmailSent);
      expect(createBody.emailSent).toBe(expectedEmailSent);

      const createInviteUrl = mockSendStaffInvitationEmail.mock.calls[0]?.[0]?.inviteUrl;
      expect(createInviteUrl).toContain('/set-password?token=');
      assertNoSecretLeakage(createBody, createInviteUrl);

      const empId = createBody.employee.id;
      const userId = createBody.employee.user_id;
      createdEmployeeIds.push(empId);
      createdUserIds.push(userId);

      // 2. POST /employees/:id/resend-invite
      mockSendStaffInvitationEmail.mockClear();
      mockSendStaffInvitationEmail.mockResolvedValue(mockResult);

      const resendRes = await fetch(`${baseUrl}/employees/${empId}/resend-invite`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
      });

      expect(resendRes.status).toBe(200);
      const resendBody = await resendRes.json();
      expect(resendBody.ok).toBe(true);
      expect(resendBody.email_sent).toBe(expectedEmailSent);
      expect(resendBody.emailSent).toBe(expectedEmailSent);

      const resendInviteUrl = mockSendStaffInvitationEmail.mock.calls[0]?.[0]?.inviteUrl;
      expect(resendInviteUrl).toContain('/set-password?token=');
      assertNoSecretLeakage(resendBody, resendInviteUrl);

      // 3. POST /employees/:id/resend-credentials (alias)
      mockSendStaffInvitationEmail.mockClear();
      mockSendStaffInvitationEmail.mockResolvedValue(mockResult);

      const aliasRes = await fetch(`${baseUrl}/employees/${empId}/resend-credentials`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
      });

      expect(aliasRes.status).toBe(200);
      const aliasBody = await aliasRes.json();
      expect(aliasBody.ok).toBe(true);
      expect(aliasBody.email_sent).toBe(expectedEmailSent);
      expect(aliasBody.emailSent).toBe(expectedEmailSent);

      const aliasInviteUrl = mockSendStaffInvitationEmail.mock.calls[0]?.[0]?.inviteUrl;
      assertNoSecretLeakage(aliasBody, aliasInviteUrl);
    }
  );
});
