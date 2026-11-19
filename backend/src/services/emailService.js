/**
 * HostelCare — Institutional Email Notification & Onboarding Service
 * Handles professional welcome email templates, secure single-use password setup tokens,
 * and durable database-backed email outbox processing via Twilio SendGrid Web API v3,
 * SMTP Relay (SendGrid/Ethereal/SES), or Mock delivery.
 *
 * Security: Enforces production fail-closed behavior, concurrency-safe atomic outbox claiming,
 * single-use token lifecycle, and zero credential or plaintext password exposure.
 */

import nodemailer from 'nodemailer';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import sgMail from '@sendgrid/mail';
import pool from '../config/db.js';
import UserModel from '../models/userModel.js';
import emailConfig, {
  isMockAllowed,
  isSendGridConfigured,
  getSenderEmail,
  getSenderName,
  isSenderConfigured,
  isSmtpConfigured,
  getActiveEmailProvider,
  getEmailConfig
} from '../config/emailConfig.js';

const BCRYPT_SALT_ROUNDS = 10;
const TOKEN_EXPIRY_HOURS = 48;

// Re-export configuration functions for caller convenience
export {
  isMockAllowed,
  isSendGridConfigured,
  getSenderEmail,
  getSenderName,
  isSenderConfigured,
  isSmtpConfigured,
  getActiveEmailProvider,
  getEmailConfig
};

/**
 * Creates and returns an active Nodemailer transport instance
 * @returns {object|null}
 */
export function getMailTransporter() {
  if (!isSmtpConfigured()) {
    return null;
  }

  const port = parseInt(process.env.SMTP_PORT, 10) || 587;
  const secure = port === 465;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS.trim()
    }
  });
}

/**
 * Dispatches an email directly using the highest priority available provider:
 * 1. Twilio SendGrid Web API v3 (over HTTPS port 443 — firewall & container safe)
 * 2. Nodemailer SMTP Relay (e.g. smtp.sendgrid.net, Ethereal, Amazon SES)
 * 3. Mock Delivery (strictly isolated to development/test environments)
 *
 * If credentials are missing in production/staging, fails closed with a clear error.
 *
 * @param {object} params
 * @param {string} params.to - Recipient email address
 * @param {string} [params.recipientName] - Recipient display name
 * @param {string} params.subject - Email subject line
 * @param {string} [params.html] - HTML email body
 * @param {string} [params.text] - Plain text email body
 * @param {string} [params.fromEmail] - Custom sender email (defaults to config)
 * @param {string} [params.fromName] - Custom sender display name (defaults to config)
 * @param {string} [params.replyTo] - Optional reply-to address
 * @returns {Promise<{ success: boolean, provider: string, messageId: string, statusCode?: number }>}
 */
export async function sendEmailDirect({
  to,
  recipientName,
  subject,
  html,
  text,
  fromEmail,
  fromName,
  replyTo
}) {
  if (!to || typeof to !== 'string' || !to.includes('@')) {
    throw new Error(`Invalid recipient email address: "${to}"`);
  }
  if (!subject || typeof subject !== 'string') {
    throw new Error('Email subject is required.');
  }

  const provider = getActiveEmailProvider();

  // Fail-Closed Gate: If unconfigured in production/staging, reject immediately
  if (provider === 'none') {
    const env = process.env.NODE_ENV || 'production';
    const errorMsg = `Outbound email delivery is unconfigured in ${env}. ` +
      `Set SENDGRID_API_KEY and a verified SENDGRID_FROM_EMAIL (or SMTP credentials) in Railway.`;
    throw new Error(errorMsg);
  }

  // Tier 1: Twilio SendGrid Web API v3 via HTTPS
  if (provider === 'sendgrid') {
    const apiKey = process.env.SENDGRID_API_KEY.trim();
    sgMail.setApiKey(apiKey);

    const configuredSender = getSenderEmail();
    const senderEmail = (fromEmail || configuredSender)?.trim();

    if (!senderEmail || !senderEmail.includes('@')) {
      throw new Error(
        'SENDGRID_FROM_EMAIL is required and must match a verified Single Sender Identity ' +
        'or authenticated domain in Twilio SendGrid.'
      );
    }

    const senderName = (fromName || getSenderName())?.trim();

    const msg = {
      to: recipientName ? { email: to.trim(), name: recipientName.trim() } : to.trim(),
      from: { email: senderEmail, name: senderName },
      subject: subject.trim(),
      text: text || '',
      html: html || text || ''
    };

    if (replyTo) {
      msg.replyTo = replyTo.trim();
    }

    try {
      const [response] = await sgMail.send(msg);
      const messageId = response?.headers?.['x-message-id'] || `sg-${Date.now()}`;
      return {
        success: true,
        provider: 'sendgrid',
        statusCode: response?.statusCode || 202,
        messageId
      };
    } catch (err) {
      if (err.response?.body?.errors) {
        const detail = err.response.body.errors.map(e => e.message).join('; ');
        const error = new Error(`SendGrid API error (${err.code || err.statusCode || 400}): ${detail}`);
        error.sendGridErrors = err.response.body.errors;
        error.statusCode = err.code || err.statusCode || 400;
        throw error;
      }
      throw err;
    }
  }

  // Tier 2: SMTP Relay fallback
  if (provider === 'smtp') {
    const transporter = getMailTransporter();
    if (!transporter) {
      throw new Error('SMTP credentials are not fully configured.');
    }

    const senderEmail = (fromEmail || getSenderEmail() || 'no-reply@hostelcare.edu').trim();
    const senderName = (fromName || getSenderName()).trim();
    const fromHeader = `"${senderName}" <${senderEmail}>`;

    const info = await transporter.sendMail({
      from: fromHeader,
      to: recipientName ? `"${recipientName.trim()}" <${to.trim()}>` : to.trim(),
      subject: subject.trim(),
      html: html || text || '',
      text: text || '',
      replyTo: replyTo ? replyTo.trim() : undefined
    });

    return {
      success: true,
      provider: 'smtp',
      messageId: info?.messageId || `smtp-${Date.now()}`
    };
  }

  // Tier 3: Mock Delivery (Strictly isolated to development/test environments)
  if (provider === 'mock') {
    console.log(`[EMAIL_SERVICE] (Mock Delivery) Provider: mock | To: ${to} | Subject: "${subject}"`);
    return {
      success: true,
      provider: 'mock',
      messageId: `mock-${Date.now()}`
    };
  }

  throw new Error(`Unsupported email provider state: ${provider}`);
}

/**
 * Generates an unpredictable 32-byte password setup token and saves its SHA-256 hash
 * @param {number} userId 
 * @returns {Promise<{ rawToken: string, expiresAt: Date }>}
 */
export async function createPasswordSetupToken(userId) {
  // Invalidate any previously active tokens for this user
  await pool.query(
    `UPDATE password_setup_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`,
    [userId]
  );

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const expiresAt = new Date();
  expiresAt.setHours(expiresAt.getHours() + TOKEN_EXPIRY_HOURS);

  await pool.query(
    `INSERT INTO password_setup_tokens (user_id, token_hash, expires_at)
     VALUES (?, ?, ?)`,
    [userId, tokenHash, expiresAt]
  );

  return { rawToken, expiresAt };
}

/**
 * Verifies a raw setup token without consuming it
 * @param {string} rawToken 
 * @returns {Promise<{ valid: boolean, user?: object, message?: string }>}
 */
export async function verifySetupToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.trim().length !== 64) {
    return { valid: false, message: 'Invalid or malformed password setup token.' };
  }

  const tokenHash = crypto.createHash('sha256').update(rawToken.trim()).digest('hex');

  const [rows] = await pool.query(
    `SELECT t.id, t.user_id, t.expires_at, t.used_at, u.name, u.email, u.username, u.role
     FROM password_setup_tokens t
     JOIN users u ON t.user_id = u.id
     WHERE t.token_hash = ?
     LIMIT 1`,
    [tokenHash]
  );

  if (rows.length === 0) {
    return { valid: false, message: 'Password setup link is invalid or has expired.' };
  }

  const record = rows[0];

  if (record.used_at !== null) {
    return { valid: false, message: 'This password setup link has already been used.' };
  }

  if (new Date() > new Date(record.expires_at)) {
    return { valid: false, message: 'This password setup link has expired. Please contact administration for a new invitation.' };
  }

  return {
    valid: true,
    user: {
      id: record.user_id,
      name: record.name,
      email: record.email,
      username: record.username,
      role: record.role
    }
  };
}

/**
 * Consumes a raw setup token, updates password, and sets onboarding completed
 * @param {object} params
 * @param {string} params.rawToken
 * @param {string} params.newPassword
 * @returns {Promise<{ success: boolean, message: string, user?: object }>}
 */
export async function consumeSetupToken({ rawToken, newPassword }) {
  const verification = await verifySetupToken(rawToken);
  if (!verification.valid) {
    const error = new Error(verification.message);
    error.statusCode = 400;
    throw error;
  }

  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
    const error = new Error('Password must be at least 6 characters long.');
    error.statusCode = 400;
    throw error;
  }

  const tokenHash = crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // 1. Mark token as consumed
    await connection.query(
      `UPDATE password_setup_tokens SET used_at = NOW() WHERE token_hash = ?`,
      [tokenHash]
    );

    // 2. Update user's password and complete onboarding
    await connection.query(
      `UPDATE users
       SET password_hash = ?, onboarding_status = 'completed', account_status = 'active'
       WHERE id = ?`,
      [passwordHash, verification.user.id]
    );

    await connection.commit();

    const updatedUser = await UserModel.findById(verification.user.id);
    return {
      success: true,
      message: 'Password set successfully! Your account is now fully active. You may now sign in.',
      user: updatedUser
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

/**
 * Builds professional branded HTML & Text welcome email template
 * @param {object} options
 * @returns {{ subject: string, html: string, text: string }}
 */
export function renderWelcomeEmail({ name, email, username, role, setupUrl, rawToken }) {
  const frontendOrigin = process.env.FRONTEND_ORIGIN || 'https://hostel-maintenance-complaint-manage.vercel.app';
  const resolvedSetupUrl = setupUrl || (rawToken ? `${frontendOrigin.replace(/\/+$/, '')}/pages/auth/setup-password.html?token=${rawToken}` : `${frontendOrigin.replace(/\/+$/, '')}/pages/auth/setup-password.html`);
  const roleTitle = role === 'staff' ? 'Hostel Maintenance Staff' : 'Student Resident';
  const roleBadgeColor = role === 'staff' ? '#065F46' : '#1E40AF';
  const subject = `Welcome to HostelCare — Your ${roleTitle} Account Is Ready`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #F8FAFC; margin: 0; padding: 20px; color: #1E293B; }
    .card { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #E2E8F0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #163B70; padding: 28px 32px; text-align: center; color: #ffffff; }
    .body { padding: 32px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: ${roleBadgeColor}; color: #ffffff; margin-bottom: 12px; }
    .btn { display: inline-block; background: #1769D2; color: #ffffff !important; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 700; font-size: 15px; margin: 20px 0; }
    .info-box { background: #F1F5F9; border-radius: 8px; padding: 16px; margin: 20px 0; border-left: 4px solid #1769D2; }
    .footer { background: #F8FAFC; border-top: 1px solid #E2E8F0; padding: 20px 32px; font-size: 12px; color: #64748B; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1 style="margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">HostelCare</h1>
      <p style="margin: 6px 0 0; font-size: 13px; color: #93C5FD;">Hostel Maintenance & Complaint Management System</p>
    </div>
    <div class="body">
      <div class="badge">${roleTitle}</div>
      <h2 style="margin: 0 0 12px; font-size: 20px; color: #0F172A;">Welcome, ${name}!</h2>
      <p style="line-height: 1.6; margin: 0 0 16px;">
        An official HostelCare account has been provisioned for you by the Hostel Administration. You can use your account to report maintenance issues, track resolution timelines, and communicate with hostel operations.
      </p>

      <div class="info-box">
        <div style="font-size: 13px; margin-bottom: 6px;"><strong>Assigned Username:</strong> <code style="background: #E2E8F0; padding: 2px 6px; border-radius: 4px; color: #0F172A;">${username || 'N/A'}</code></div>
        <div style="font-size: 13px; margin-bottom: 6px;"><strong>Registered Email:</strong> ${email}</div>
        <div style="font-size: 13px;"><strong>Assigned Role:</strong> ${roleTitle}</div>
      </div>

      <p style="line-height: 1.6; margin: 0 0 16px;">
        To activate your account and start using HostelCare, please click the button below to set your secure password:
      </p>

      <div style="text-align: center;">
        <a href="${resolvedSetupUrl}" class="btn" target="_blank">Set Your Password & Activate Account</a>
      </div>

      <p style="font-size: 12px; color: #64748B; line-height: 1.5; margin: 16px 0 0;">
        ⚠️ <strong>Security Note:</strong> This setup link is single-use and will expire in 48 hours. If the button above does not work, copy and paste this link into your browser:<br>
        <span style="color: #1769D2; word-break: break-all;">${resolvedSetupUrl}</span>
      </p>
    </div>
    <div class="footer">
      This is an automated system notification from HostelCare Administration.<br>
      Please do not reply directly to this email. For assistance, contact your Hostel Warden.
    </div>
  </div>
</body>
</html>`;

  const text = `Welcome to HostelCare, ${name}!

An official account has been provisioned for you by Hostel Administration.
- Role: ${roleTitle}
- Username: ${username || 'N/A'}
- Email: ${email}

Please set your secure password using this activation link (valid for 48 hours):
${resolvedSetupUrl}

Best regards,
HostelCare Administration Team
`;

  return { subject, html, text };
}

/**
 * Enqueues a welcome email into the durable email_outbox table
 * @param {object} params
 * @returns {Promise<number>} Inserted email outbox ID
 */
export async function enqueueWelcomeEmail({ userId, name, email, username, role, rawToken, connection = null }) {
  const frontendOrigin = process.env.FRONTEND_ORIGIN || 'https://hostel-maintenance-complaint-manage.vercel.app';
  const setupUrl = `${frontendOrigin.replace(/\/+$/, '')}/pages/auth/setup-password.html?token=${rawToken}`;

  const { subject, html, text } = renderWelcomeEmail({ name, email, username, role, setupUrl });

  const emailType = role === 'staff' ? 'staff_welcome' : 'student_welcome';

  const executor = connection || pool;
  const [result] = await executor.query(
    `INSERT INTO email_outbox (user_id, recipient_email, recipient_name, email_type, subject, body_html, body_text, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued')`,
    [userId || null, email.trim().toLowerCase(), name.trim(), emailType, subject, html, text]
  );

  return result.insertId;
}

/**
 * Processes pending items from the email outbox table.
 * Enforces:
 * 1. Fail-closed suspension when provider is unconfigured in production/staging (preserves records).
 * 2. Concurrency-safe atomic row claiming via FOR UPDATE SKIP LOCKED to prevent dual delivery.
 * 3. Durable retry accounting and transition to 'failed' upon exceeding max_attempts.
 *
 * @param {number} batchSize 
 * @returns {Promise<{ processed: number, sent: number, failed: number, suspended?: boolean, reason?: string }>}
 */
export async function processEmailOutbox(batchSize = 10) {
  const provider = getActiveEmailProvider();

  // Fail-Closed Gate: If unconfigured in production/staging, suspend outbox to preserve records for recovery
  if (provider === 'none') {
    const errorMsg = `SUSPENDED_UNCONFIGURED: Outbound email provider is unconfigured in ${process.env.NODE_ENV || 'production'}. Outbox processing suspended to preserve queued records for recovery.`;
    console.warn(`[EMAIL_SERVICE] ${errorMsg}`);

    // Update last_error on pending records without burning attempts or marking failed
    try {
      await pool.query(
        `UPDATE email_outbox 
         SET last_error = ? 
         WHERE status = 'queued' AND (last_error IS NULL OR last_error NOT LIKE 'SUSPENDED_%')`,
        [errorMsg]
      );
    } catch {}

    return { processed: 0, sent: 0, failed: 0, suspended: true, reason: errorMsg };
  }

  // Atomically claim rows using transaction and row locks to eliminate duplicate dispatch
  const connection = await pool.getConnection();
  let rows = [];

  try {
    await connection.beginTransaction();

    let lockedRows = [];
    try {
      // Use MySQL 8 SKIP LOCKED to prevent concurrent workers from claiming the same rows
      const [res] = await connection.query(
        `SELECT id, recipient_email, recipient_name, subject, body_html, body_text, attempts, max_attempts
         FROM email_outbox
         WHERE status = 'queued' AND attempts < max_attempts
         ORDER BY id ASC
         LIMIT ?
         FOR UPDATE SKIP LOCKED`,
        [batchSize]
      );
      lockedRows = res;
    } catch (lockErr) {
      // Fallback for older database versions or mock pools lacking SKIP LOCKED
      const [res] = await connection.query(
        `SELECT id, recipient_email, recipient_name, subject, body_html, body_text, attempts, max_attempts
         FROM email_outbox
         WHERE status = 'queued' AND attempts < max_attempts
         ORDER BY id ASC
         LIMIT ?
         FOR UPDATE`,
        [batchSize]
      );
      lockedRows = res;
    }

    if (lockedRows.length === 0) {
      await connection.commit();
      return { processed: 0, sent: 0, failed: 0 };
    }

    const ids = lockedRows.map(r => r.id);
    await connection.query(
      `UPDATE email_outbox SET status = 'sending', attempts = attempts + 1 WHERE id IN (?)`,
      [ids]
    );

    await connection.commit();
    rows = lockedRows;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  let sent = 0;
  let failed = 0;

  for (const item of rows) {
    try {
      await sendEmailDirect({
        to: item.recipient_email,
        recipientName: item.recipient_name,
        subject: item.subject,
        html: item.body_html,
        text: item.body_text
      });

      await pool.query(
        `UPDATE email_outbox SET status = 'sent', sent_at = NOW(), last_error = NULL WHERE id = ?`,
        [item.id]
      );
      sent++;
    } catch (err) {
      let errorMsg = err.message;
      if (err.sendGridErrors && Array.isArray(err.sendGridErrors)) {
        errorMsg = `SendGrid API Error: ${err.sendGridErrors.map(e => e.message).join('; ')}`;
      }

      console.error(`[EMAIL_SERVICE] Delivery error for outbox #${item.id}:`, errorMsg);

      const nextAttempts = item.attempts + 1;
      const nextStatus = nextAttempts >= item.max_attempts ? 'failed' : 'queued';

      await pool.query(
        `UPDATE email_outbox SET status = ?, last_error = ? WHERE id = ?`,
        [nextStatus, errorMsg, item.id]
      );
      failed++;
    }
  }

  return { processed: rows.length, sent, failed };
}

export default {
  isMockAllowed,
  isSendGridConfigured,
  getSenderEmail,
  getSenderName,
  isSenderConfigured,
  isSmtpConfigured,
  getActiveEmailProvider,
  getEmailConfig,
  getMailTransporter,
  sendEmailDirect,
  createPasswordSetupToken,
  verifySetupToken,
  consumeSetupToken,
  renderWelcomeEmail,
  enqueueWelcomeEmail,
  processEmailOutbox
};
