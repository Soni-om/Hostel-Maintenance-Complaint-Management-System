/**
 * HostelCare — Email & Notification Configuration Module
 * Supports Twilio SendGrid Web API v3, SMTP Relay (SendGrid/Ethereal/SES), and Mock Delivery.
 * Enforces production fail-closed security and sender verification.
 */

/**
 * Checks whether mock email delivery is permitted in the current runtime environment.
 * Strictly restricted to local development or isolated testing.
 * Prohibited in production and staging environments to prevent silent delivery failures.
 * @returns {boolean}
 */
export function isMockAllowed() {
  const nodeEnv = (process.env.NODE_ENV || 'development').toLowerCase();
  const railwayEnv = (process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_ENVIRONMENT || '').toLowerCase();

  // Strict Production & Staging Lock: Mock mode is NEVER allowed in production or staging under ANY circumstances, even if ALLOW_MOCK_EMAIL is set
  if (nodeEnv === 'production' || nodeEnv === 'staging' || railwayEnv === 'production' || railwayEnv === 'staging') {
    return false;
  }

  if (process.env.ALLOW_MOCK_EMAIL === 'false') return false;
  if (process.env.ALLOW_MOCK_EMAIL === 'true') return true;

  return nodeEnv === 'development' || nodeEnv === 'test';
}

/**
 * Checks whether Twilio SendGrid Web API credentials are validly configured
 * @returns {boolean}
 */
export function isSendGridConfigured() {
  const key = process.env.SENDGRID_API_KEY;
  return Boolean(
    key &&
    typeof key === 'string' &&
    key.trim().startsWith('SG.') &&
    key.trim().length > 20
  );
}

/**
 * Returns the configured verified sender email address.
 * Prioritizes SENDGRID_FROM_EMAIL, then MAIL_FROM_ADDRESS.
 * In production/staging, does NOT silently fallback to an unverified domain default.
 * @returns {string|null}
 */
export function getSenderEmail() {
  const email = process.env.SENDGRID_FROM_EMAIL || process.env.MAIL_FROM_ADDRESS;
  if (email && typeof email === 'string' && email.trim().includes('@')) {
    return email.trim();
  }
  // In development/test mode only, allow a synthetic fallback
  if (isMockAllowed()) {
    return 'no-reply@hostelcare.edu';
  }
  return null;
}

/**
 * Returns the institutional sender display name
 * @returns {string}
 */
export function getSenderName() {
  return (process.env.SENDGRID_FROM_NAME || process.env.MAIL_FROM_NAME || 'HostelCare Administration').trim();
}

/**
 * Checks whether an outbound sender address is explicitly configured
 * @returns {boolean}
 */
export function isSenderConfigured() {
  const email = getSenderEmail();
  return Boolean(email && email.includes('@'));
}

/**
 * Checks whether outbound SMTP relay credentials are fully configured in the environment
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
 * Returns the active email delivery provider based on configuration priority:
 * 1. 'sendgrid' (SendGrid Web API v3 via HTTPS)
 * 2. 'smtp' (SendGrid SMTP relay or standard SMTP)
 * 3. 'mock' (Offline/development mock outbox - only in dev/test)
 * 4. 'none' (Unconfigured - fail closed in staging/production)
 * @returns {'sendgrid'|'smtp'|'mock'|'none'}
 */
export function getActiveEmailProvider() {
  if (isSendGridConfigured()) return 'sendgrid';
  if (isSmtpConfigured()) return 'smtp';
  if (isMockAllowed()) return 'mock';
  return 'none';
}

/**
 * Returns safe diagnostic configuration without leaking credentials
 * @returns {object}
 */
export function getEmailConfig() {
  const provider = getActiveEmailProvider();
  const senderEmail = getSenderEmail();
  const senderName = getSenderName();

  return {
    activeProvider: provider,
    mockAllowed: isMockAllowed(),
    sendgrid: {
      isConfigured: isSendGridConfigured(),
      apiKeyConfigured: Boolean(process.env.SENDGRID_API_KEY),
      senderConfigured: Boolean(senderEmail),
      fromEmail: senderEmail || null,
      fromName: senderName
    },
    smtp: {
      isConfigured: isSmtpConfigured(),
      host: process.env.SMTP_HOST || null,
      port: parseInt(process.env.SMTP_PORT, 10) || 587,
      secure: (parseInt(process.env.SMTP_PORT, 10) || 587) === 465,
      userConfigured: Boolean(process.env.SMTP_USER),
      fromEmail: senderEmail || null,
      fromName: senderName
    },
    defaultFrom: {
      email: senderEmail || 'no-reply@hostelcare.edu',
      name: senderName,
      header: senderEmail ? `"${senderName}" <${senderEmail}>` : `"${senderName}" <no-reply@hostelcare.edu>`
    }
  };
}

export default {
  isMockAllowed,
  isSendGridConfigured,
  getSenderEmail,
  getSenderName,
  isSenderConfigured,
  isSmtpConfigured,
  getActiveEmailProvider,
  getEmailConfig
};
