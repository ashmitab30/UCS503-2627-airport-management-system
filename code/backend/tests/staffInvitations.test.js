import { jest } from '@jest/globals';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import { pool } from '../src/db/pool.js';
import { employeesRouter } from '../src/routes/employees.js';
import { authRouter } from '../src/routes/auth.js';
import { hashPassword, INVITED_PASSWORD_SENTINEL } from '../src/utils/password.js';
import { signToken } from '../src/utils/jwt.js';
import {
  buildRawRfc2822Message,
  sendStaffInvitationEmail,
} from '../src/utils/mail.js';

describe('Staff Invitation Flow & Mail Provider Tests', () => {
  let server;
  let baseUrl;
  let adminUser;
  let adminToken;
  const createdUserIds = [];
  const createdEmployeeIds = [];

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/employees', employeesRouter);
    app.use('/auth', authRouter);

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
       VALUES ('Invite Test Admin', 'inv_admin_' || gen_random_uuid() || '@example.com', $1, 'admin')
       RETURNING id, name, email, role`,
      [adminHash]
    );
    adminUser = aRes.rows[0];
    adminToken = signToken(adminUser);
  });

  afterAll(async () => {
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

  async function createInvitedStaff(suffix) {
    const email = `invitee_${suffix}_${Date.now()}@meridianops.com`;
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const res = await fetch(`${baseUrl}/employees`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          name: `Invitee ${suffix}`,
          email,
          role: 'security',
          department: 'Security',
          role_title: 'Security Officer',
        }),
      });
      expect(res.status).toBe(201);
      const body = await res.json();
      createdEmployeeIds.push(body.employee.id);
      createdUserIds.push(body.employee.user_id);

      // Extract token logged by console provider in test env
      const loggedText = logSpy.mock.calls.map((c) => c.join(' ')).join('\n');
      const match = loggedText.match(/set-password\?token=([a-f0-9]+)/i);
      const rawToken = match ? match[1] : null;
      return { body, email, rawToken, employeeId: body.employee.id, userId: body.employee.user_id };
    } finally {
      logSpy.mockRestore();
    }
  }

  it('stores only a SHA-256 hash of the token (never plaintext) with 48h expiry', async () => {
    const { rawToken, userId } = await createInvitedStaff('hashcheck');
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);

    const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const { rows } = await pool.query(
      'SELECT token_hash, expires_at, used_at, created_at FROM staff_invitation WHERE user_id = $1',
      [userId]
    );

    expect(rows.length).toBe(1);
    expect(rows[0].token_hash).toBe(expectedHash);
    expect(rows[0].token_hash).not.toBe(rawToken);
    expect(rows[0].used_at).toBeNull();

    const diffHours = (new Date(rows[0].expires_at) - new Date(rows[0].created_at)) / (1000 * 60 * 60);
    expect(diffHours).toBeGreaterThan(47.5);
    expect(diffHours).toBeLessThan(48.5);
  });

  it('refuses login for a not-activated account with clear message', async () => {
    const { email } = await createInvitedStaff('loginrefuse');

    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'AnyPassword123!' }),
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Account not activated. Check your invitation email.');
  });

  it('accepts a valid invitation once, activates account, allows login, and refuses reuse with generic 400', async () => {
    const { email, rawToken, employeeId, userId } = await createInvitedStaff('acceptonce');

    // Password too short (< 8) rejected
    const shortRes = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, password: 'short' }),
    });
    expect(shortRes.status).toBe(400);

    // Password too long (> 128) rejected
    const longRes = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, password: 'a'.repeat(129) }),
    });
    expect(longRes.status).toBe(400);

    // Valid accept succeeds
    const acceptRes = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, password: 'StrongNewPassword123!' }),
    });
    expect(acceptRes.status).toBe(200);
    const acceptBody = await acceptRes.json();
    expect(acceptBody.ok).toBe(true);
    expect(acceptBody.message).toMatch(/password set/i);

    // Account is now active in GET /employees
    const empRes = await fetch(`${baseUrl}/employees/${employeeId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(empRes.status).toBe(200);
    const empBody = await empRes.json();
    expect(empBody.employee.account_status).toBe('active');

    // Login now succeeds
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'StrongNewPassword123!' }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.token).toBeDefined();

    // Reusing the same token fails with generic 400
    const reuseRes = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, password: 'AnotherPassword123!' }),
    });
    expect(reuseRes.status).toBe(400);
    const reuseBody = await reuseRes.json();
    expect(reuseBody.error).toBe('This invitation link is invalid or has expired');

    // Even if a stray unused token row existed for an already-activated user, accept-invite refuses it
    const strayToken = crypto.randomBytes(32).toString('hex');
    const strayHash = crypto.createHash('sha256').update(strayToken).digest('hex');
    await pool.query(
      `INSERT INTO staff_invitation (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '24 hours')`,
      [userId, strayHash]
    );

    const strayRes = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: strayToken, password: 'HijackAttempt123!' }),
    });
    expect(strayRes.status).toBe(400);
    expect((await strayRes.json()).error).toBe('This invitation link is invalid or has expired');

    // Resend invite on already-activated account is refused with 400
    const resendActive = await fetch(`${baseUrl}/employees/${employeeId}/resend-invite`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(resendActive.status).toBe(400);
  });

  it('returns the same generic 400 message for expired, used, and invalid tokens', async () => {
    const { rawToken, userId } = await createInvitedStaff('expired');

    // Force expiration in DB
    await pool.query(
      `UPDATE staff_invitation SET expires_at = NOW() - INTERVAL '1 hour' WHERE user_id = $1`,
      [userId]
    );

    const expiredRes = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, password: 'ValidPassword123!' }),
    });
    expect(expiredRes.status).toBe(400);
    const expiredBody = await expiredRes.json();

    const invalidRes = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'nonexistent-token-value', password: 'ValidPassword123!' }),
    });
    expect(invalidRes.status).toBe(400);
    const invalidBody = await invalidRes.json();

    expect(expiredBody.error).toBe('This invitation link is invalid or has expired');
    expect(invalidBody.error).toBe(expiredBody.error);
  });

  it('resend-invite invalidates the old token and issues a working new token', async () => {
    const { rawToken: oldToken, employeeId } = await createInvitedStaff('resend');

    let newToken = null;
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const resendRes = await fetch(`${baseUrl}/employees/${employeeId}/resend-invite`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(resendRes.status).toBe(200);
      const loggedText = logSpy.mock.calls.map((c) => c.join(' ')).join('\n');
      const match = loggedText.match(/set-password\?token=([a-f0-9]+)/i);
      newToken = match ? match[1] : null;
    } finally {
      logSpy.mockRestore();
    }

    expect(newToken).toMatch(/^[a-f0-9]{64}$/);
    expect(newToken).not.toBe(oldToken);

    // Old token must fail
    const oldAccept = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: oldToken, password: 'ValidPassword123!' }),
    });
    expect(oldAccept.status).toBe(400);
    expect((await oldAccept.json()).error).toBe('This invitation link is invalid or has expired');

    // New token must succeed
    const newAccept = await fetch(`${baseUrl}/auth/accept-invite`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: newToken, password: 'ValidPassword123!' }),
    });
    expect(newAccept.status).toBe(200);
  });

  describe('Mail Provider (gmail_api, console, production log safety)', () => {
    const envKeys = [
      'NODE_ENV',
      'MAIL_PROVIDER',
      'GMAIL_CLIENT_ID',
      'GMAIL_CLIENT_SECRET',
      'GMAIL_REFRESH_TOKEN',
      'MAIL_FROM',
      'SMTP_HOST',
      'SMTP_USER',
      'SMTP_PASS',
    ];
    let savedEnv;
    const originalFetch = global.fetch;

    beforeEach(() => {
      savedEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));
    });

    afterEach(() => {
      for (const k of envKeys) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
      global.fetch = originalFetch;
    });

    it('builds valid RFC 2822 MIME message with UTF-8 encoded subject and base64 parts', () => {
      const msg = buildRawRfc2822Message({
        from: 'ops@meridian.com',
        to: 'staff@meridian.com',
        subject: 'Set your password — Meridian Ops',
        text: 'Plain body',
        html: '<p>HTML body</p>',
      });
      expect(msg).toContain('\r\n');
      expect(msg).toContain('Subject: =?UTF-8?B?');
      expect(msg).toContain('MIME-Version: 1.0');
      expect(msg).toContain('Content-Type: multipart/alternative; boundary=');
      expect(msg).toContain('Content-Type: text/plain; charset="UTF-8"');
      expect(msg).toContain('Content-Type: text/html; charset="UTF-8"');
    });

    it('gmail_api refreshes OAuth token and sends base64url RFC 2822 message (sent)', async () => {
      process.env.MAIL_PROVIDER = 'gmail_api';
      process.env.GMAIL_CLIENT_ID = 'client-id';
      process.env.GMAIL_CLIENT_SECRET = 'client-secret';
      process.env.GMAIL_REFRESH_TOKEN = 'refresh-token';
      process.env.MAIL_FROM = 'ops@meridian.com';

      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ access_token: 'fresh-access-token' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: 'msg-123' }),
        });
      global.fetch = mockFetch;

      const result = await sendStaffInvitationEmail({
        to: 'hire@meridian.com',
        name: 'Asha Rao',
        role: 'ground_crew',
        inviteUrl: 'https://app.example.com/set-password?token=secret_tok_123',
      });

      expect(result).toEqual({ sent: true, provider: 'gmail_api' });
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(mockFetch.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/token');
      expect(mockFetch.mock.calls[1][0]).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');

      const sendInit = mockFetch.mock.calls[1][1];
      expect(sendInit.headers.Authorization).toBe('Bearer fresh-access-token');
      const parsedBody = JSON.parse(sendInit.body);
      expect(typeof parsedBody.raw).toBe('string');
      // Base64url must not contain +, /, or =
      expect(parsedBody.raw).not.toMatch(/[+/=]/);
      const decoded = Buffer.from(parsedBody.raw, 'base64url').toString('utf8');
      expect(decoded).toContain('To: hire@meridian.com');
      expect(decoded).toContain('From: ops@meridian.com');
      expect(decoded).toContain('Subject: =?UTF-8?B?');
    });

    it('gmail_api returns sent: false without throwing or logging tokens on API failure', async () => {
      process.env.MAIL_PROVIDER = 'gmail_api';
      process.env.GMAIL_CLIENT_ID = 'client-id';
      process.env.GMAIL_CLIENT_SECRET = 'client-secret';
      process.env.GMAIL_REFRESH_TOKEN = 'refresh-token';
      process.env.MAIL_FROM = 'ops@meridian.com';

      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ access_token: 'fresh-access-token' }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          text: async () => 'Upstream error',
        });

      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const secretTok = 'super_secret_invite_token_xyz';
        const result = await sendStaffInvitationEmail({
          to: 'hire@meridian.com',
          name: 'Asha Rao',
          role: 'security',
          inviteUrl: `https://app.example.com/set-password?token=${secretTok}`,
        });

        expect(result.sent).toBe(false);
        expect(result.provider).toBe('gmail_api');

        const allLogs = [
          ...errSpy.mock.calls.map((c) => c.join(' ')),
          ...logSpy.mock.calls.map((c) => c.join(' ')),
        ].join('\n');
        expect(allLogs).not.toContain(secretTok);
        expect(allLogs).not.toContain('refresh-token');
        expect(allLogs).not.toContain('fresh-access-token');
      } finally {
        errSpy.mockRestore();
        logSpy.mockRestore();
      }
    });

    it('console provider never logs tokens or links in production', async () => {
      process.env.NODE_ENV = 'production';
      process.env.MAIL_PROVIDER = 'console';

      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      try {
        const secretTok = 'prod_secret_token_999';
        const result = await sendStaffInvitationEmail({
          to: 'hire@meridian.com',
          name: 'Prod Staff',
          role: 'medical',
          inviteUrl: `https://app.example.com/set-password?token=${secretTok}`,
        });

        expect(result.sent).toBe(false);
        expect(result.provider).toBe('console');
        const allLogs = [
          ...errSpy.mock.calls.map((c) => c.join(' ')),
          ...logSpy.mock.calls.map((c) => c.join(' ')),
        ].join('\n');
        expect(allLogs).not.toContain(secretTok);
        expect(allLogs).not.toContain('/set-password');
      } finally {
        errSpy.mockRestore();
        logSpy.mockRestore();
      }
    });
  });
});
