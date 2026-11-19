/**
 * HostelCare — Institutional Email Notification & Onboarding Service
 * Handles professional welcome email templates, secure single-use password setup tokens,
 * and durable database-backed email outbox processing via Nodemailer.
 */

import nodemailer from 'nodemailer';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import pool from '../config/db.js';
import UserModel from '../models/userModel.js';

const BCRYPT_SALT_ROUNDS = 10;
const TOKEN_EXPIRY_HOURS = 48;

/**
 * Checks whether outbound SMTP credentials are fully configured in the environment
 * @returns {boolean}
 */
export function isSmtpConfigured() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  return Boolean(
    host && host.trim() &&
    user && user.trim() &&
    pass && pass.trim() &&
    host !== 'smtp.example.com' &&
    user !== 'your_smtp_user'
  );
}

/**
 * Creates and returns an active Nodemailer transport instance
 */
export function getMailTransporter() {
  if (!isSmtpConfigured()) {
    // Return null or mock transporter for development/testing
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
 * Processes pending items from the email outbox table
 * @param {number} batchSize 
 * @returns {Promise<{ processed: number, sent: number, failed: number }>}
 */
export async function processEmailOutbox(batchSize = 10) {
  const [rows] = await pool.query(
    `SELECT id, recipient_email, recipient_name, subject, body_html, body_text, attempts, max_attempts
     FROM email_outbox
     WHERE status = 'queued' AND attempts < max_attempts
     ORDER BY id ASC
     LIMIT ?`,
    [batchSize]
  );

  if (rows.length === 0) {
    return { processed: 0, sent: 0, failed: 0 };
  }

  const transporter = getMailTransporter();
  let sent = 0;
  let failed = 0;

  const fromName = process.env.MAIL_FROM_NAME || 'HostelCare Administration';
  const fromAddress = process.env.MAIL_FROM_ADDRESS || 'no-reply@hostelcare.edu';
  const fromHeader = `"${fromName}" <${fromAddress}>`;

  for (const item of rows) {
    try {
      // Mark as sending
      await pool.query(
        `UPDATE email_outbox SET status = 'sending', attempts = attempts + 1 WHERE id = ?`,
        [item.id]
      );

      if (transporter) {
        // Send via live configured SMTP
        await transporter.sendMail({
          from: fromHeader,
          to: item.recipient_email,
          subject: item.subject,
          html: item.body_html,
          text: item.body_text
        });
      } else {
        // Mock / local development mode: simulate successful delivery
        console.log(`[EMAIL_SERVICE] (Mock Delivery) Dispatched welcome email to ${item.recipient_email} (${item.subject})`);
      }

      await pool.query(
        `UPDATE email_outbox SET status = 'sent', sent_at = NOW() WHERE id = ?`,
        [item.id]
      );
      sent++;
    } catch (err) {
      console.error(`[EMAIL_SERVICE] Delivery error for outbox #${item.id}:`, err.message);
      await pool.query(
        `UPDATE email_outbox SET status = 'queued', last_error = ? WHERE id = ?`,
        [err.message, item.id]
      );
      failed++;
    }
  }

  return { processed: rows.length, sent, failed };
}

export default {
  isSmtpConfigured,
  createPasswordSetupToken,
  verifySetupToken,
  consumeSetupToken,
  renderWelcomeEmail,
  enqueueWelcomeEmail,
  processEmailOutbox
};
