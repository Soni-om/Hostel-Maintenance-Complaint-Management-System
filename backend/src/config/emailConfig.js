/**
 * HostelCare — Email & Notification Configuration Module
 * Supports Twilio SendGrid Web API v3, SMTP Relay (SendGrid/Ethereal/SES), and Mock Delivery.
 */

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
 * 3. 'mock' (Offline/development mock outbox)
 * @returns {'sendgrid'|'smtp'|'mock'}
 */
export function getActiveEmailProvider() {
  if (isSendGridConfigured()) return 'sendgrid';
  if (isSmtpConfigured()) return 'smtp';
  return 'mock';
}

/**
 * Returns safe diagnostic configuration without leaking credentials
 * @returns {object}
 */
export function getEmailConfig() {
  const provider = getActiveEmailProvider();
  const defaultFromEmail = process.env.SENDGRID_FROM_EMAIL || process.env.MAIL_FROM_ADDRESS || 'no-reply@hostelcare.edu';
  const defaultFromName = process.env.SENDGRID_FROM_NAME || process.env.MAIL_FROM_NAME || 'HostelCare Administration';

  return {
    activeProvider: provider,
    sendgrid: {
      isConfigured: isSendGridConfigured(),
      apiKeyConfigured: Boolean(process.env.SENDGRID_API_KEY),
      fromEmail: defaultFromEmail,
      fromName: defaultFromName
    },
    smtp: {
      isConfigured: isSmtpConfigured(),
      host: process.env.SMTP_HOST || null,
      port: parseInt(process.env.SMTP_PORT, 10) || 587,
      secure: (parseInt(process.env.SMTP_PORT, 10) || 587) === 465,
      userConfigured: Boolean(process.env.SMTP_USER),
      fromEmail: defaultFromEmail,
      fromName: defaultFromName
    },
    defaultFrom: {
      email: defaultFromEmail,
      name: defaultFromName,
      header: `"${defaultFromName}" <${defaultFromEmail}>`
    }
  };
}

export default {
  isSendGridConfigured,
  isSmtpConfigured,
  getActiveEmailProvider,
  getEmailConfig
};
