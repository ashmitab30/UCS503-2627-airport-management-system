import crypto from 'crypto';
import nodemailer from 'nodemailer';

function sanitizeHeaderValue(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function encodeUtf8Subject(subject) {
  const clean = sanitizeHeaderValue(subject);
  const encoded = Buffer.from(clean, 'utf8').toString('base64');
  return `=?UTF-8?B?${encoded}?=`;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRoleLabel(role) {
  if (!role) return 'Staff';
  return String(role)
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function getAppUrl() {
  const raw =
    process.env.APP_URL ||
    process.env.FRONTEND_URL ||
    process.env.PUBLIC_BASE_URL ||
    'http://localhost:5173';
  return raw.replace(/\/+$/, '');
}

export function buildInviteUrl(token) {
  return `${getAppUrl()}/set-password?token=${encodeURIComponent(token)}`;
}

function isMockedFunction(fn) {
  return Boolean(fn && (fn._isMockFunction || typeof fn.mock === 'object'));
}

export function resolveMailProvider() {
  const isTest = process.env.NODE_ENV === 'test';
  const explicit = (process.env.MAIL_PROVIDER || '').trim().toLowerCase();

  let provider;
  if (explicit === 'gmail_api' || explicit === 'smtp' || explicit === 'console') {
    provider = explicit;
  } else {
    const hasGmail = Boolean(
      process.env.GMAIL_CLIENT_ID &&
        process.env.GMAIL_CLIENT_SECRET &&
        process.env.GMAIL_REFRESH_TOKEN &&
        process.env.MAIL_FROM
    );
    const hasSmtp = Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
    );
    provider = hasGmail ? 'gmail_api' : hasSmtp ? 'smtp' : 'console';
  }

  if (isTest) {
    if (provider === 'gmail_api' && !isMockedFunction(globalThis.fetch)) {
      return 'console';
    }
    if (provider === 'smtp' && !isMockedFunction(nodemailer.createTransport)) {
      return 'console';
    }
  }

  return provider;
}

export function buildRawRfc2822Message({ from, to, subject, text, html }) {
  const boundary = `meridian_${crypto.randomBytes(12).toString('hex')}`;
  const cleanFrom = sanitizeHeaderValue(from);
  const cleanTo = sanitizeHeaderValue(to);
  const encodedSubject = encodeUtf8Subject(subject);

  const textBase64 = Buffer.from(String(text || ''), 'utf8').toString('base64');
  const htmlBase64 = Buffer.from(String(html || ''), 'utf8').toString('base64');

  const lines = [
    `From: ${cleanFrom}`,
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    textBase64,
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    htmlBase64,
    `--${boundary}--`,
    '',
  ];

  return lines.join('\r\n');
}

async function sendViaGmailApi({ to, subject, text, html }) {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, MAIL_FROM } = process.env;
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN || !MAIL_FROM) {
    return { sent: false, provider: 'gmail_api', error: 'MAIL_NOT_CONFIGURED' };
  }

  try {
    const tokenParams = new URLSearchParams({
      client_id: GMAIL_CLIENT_ID,
      client_secret: GMAIL_CLIENT_SECRET,
      refresh_token: GMAIL_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });

    if (!tokenRes.ok) {
      console.error(`[mail] Gmail OAuth token refresh failed with status ${tokenRes.status}`);
      return { sent: false, provider: 'gmail_api', error: 'GMAIL_AUTH_FAILED' };
    }

    const tokenData = await tokenRes.json().catch(() => null);
    const accessToken = tokenData?.access_token;
    if (!accessToken) {
      console.error('[mail] Gmail OAuth token response missing access_token');
      return { sent: false, provider: 'gmail_api', error: 'GMAIL_AUTH_FAILED' };
    }

    const rfc2822 = buildRawRfc2822Message({
      from: MAIL_FROM,
      to,
      subject,
      text,
      html,
    });
    const raw = Buffer.from(rfc2822, 'utf8').toString('base64url');

    const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    });

    if (!sendRes.ok) {
      console.error(`[mail] Gmail API send failed with status ${sendRes.status}`);
      return { sent: false, provider: 'gmail_api', error: 'GMAIL_SEND_FAILED' };
    }

    return { sent: true, provider: 'gmail_api' };
  } catch (err) {
    console.error(`[mail] Gmail API error: ${err?.name || 'Error'}`);
    return { sent: false, provider: 'gmail_api', error: 'GMAIL_SEND_FAILED' };
  }
}

async function sendViaSmtp({ to, subject, text, html }) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    return { sent: false, provider: 'smtp', error: 'MAIL_NOT_CONFIGURED' };
  }

  const from = process.env.MAIL_FROM || process.env.SMTP_FROM || SMTP_USER;
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  try {
    await transporter.sendMail({ from, to, subject, text, html });
    return { sent: true, provider: 'smtp' };
  } catch (err) {
    console.error(`[mail] SMTP send failed: code=${err?.code || 'UNKNOWN'}`);
    return { sent: false, provider: 'smtp', error: err?.code || 'SMTP_SEND_FAILED' };
  }
}

function sendViaConsole({ to, subject, consolePreview }) {
  if (process.env.NODE_ENV !== 'production') {
    console.log(
      `[mail:console] To: ${to} | Subject: ${subject}\n${consolePreview}\n----------------------------------------`
    );
  } else {
    console.error('[mail] Mail provider is not configured in production environment');
  }
  return { sent: false, provider: 'console', error: 'MAIL_NOT_CONFIGURED' };
}

export async function sendMail({ to, subject, text, html, consolePreview }) {
  const provider = resolveMailProvider();

  if (provider === 'gmail_api') {
    return sendViaGmailApi({ to, subject, text, html });
  }
  if (provider === 'smtp') {
    return sendViaSmtp({ to, subject, text, html });
  }
  return sendViaConsole({
    to,
    subject,
    consolePreview: consolePreview || text,
  });
}

/**
 * Sends a staff account invitation email with a single-use password setup link.
 */
export async function sendStaffInvitationEmail({ to, name, role, inviteUrl, expiresHours = 48 }) {
  const roleLabel = formatRoleLabel(role);
  const subject = 'Set your password — Meridian Ops staff invitation';

  const text = `Hi ${name},

You have been invited to join Meridian Ops as ${roleLabel}.

Set your password using the link below:
${inviteUrl}

This invitation link expires in ${expiresHours} hours.

If you did not expect this email, you can safely ignore it.`;

  const safeName = escapeHtml(name);
  const safeRole = escapeHtml(roleLabel);
  const safeUrl = escapeHtml(inviteUrl);

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6; max-width: 560px;">
      <p>Hi ${safeName},</p>
      <p>You have been invited to join <strong>Meridian Ops</strong> as <strong>${safeRole}</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="display: inline-block; padding: 12px 20px; background: #1d63ff; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 700;">
          Set your password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">
        Or copy and paste this link into your browser:<br />
        <a href="${safeUrl}">${safeUrl}</a>
      </p>
      <p>This invitation link expires in ${expiresHours} hours.</p>
      <p style="font-size: 12px; color: #64748b;">
        If you did not expect this email, you can safely ignore it.
      </p>
    </div>
  `;

  return sendMail({
    to,
    subject,
    text,
    html,
    consolePreview: `Invitation link (${roleLabel}, expires in ${expiresHours}h): ${inviteUrl}`,
  });
}

/**
 * Sends a 6-digit confirmation code for password change verification.
 */
export async function sendPasswordChangeCodeEmail({ to, name, code }) {
  const subject = 'Your Meridian Ops Password Change Verification Code';
  const text = `Hi ${name || 'Staff Member'},

Your 6-digit confirmation code to change your password is:

${code}

This code expires in 10 minutes. If you did not request a password change, please contact an administrator immediately.

This is an automated message — please do not reply.`;

  const safeName = escapeHtml(name || 'Staff Member');
  const safeCode = escapeHtml(code);

  const html = `
    <p>Hi ${safeName},</p>
    <p>Your 6-digit confirmation code to change your password is:</p>
    <h2 style="letter-spacing: 4px; font-family: monospace; background: #f1f5f9; padding: 10px 16px; display: inline-block; border-radius: 6px;">${safeCode}</h2>
    <p>This code expires in 10 minutes. If you did not request a password change, please contact an administrator immediately.</p>
    <p style="color:#888;font-size:12px;">This is an automated message — please do not reply.</p>
  `;

  return sendMail({ to, subject, text, html });
}
