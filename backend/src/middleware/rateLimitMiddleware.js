/**
 * HostelCare — Application Layer Rate Limiting Middleware
 * Protects public authentication, password setup, token verification,
 * and invitation dispatch endpoints against brute-force and resource exhaustion.
 */

import rateLimit from 'express-rate-limit';

/**
 * Standard handler for 429 Too Many Requests responses
 */
const rateLimitHandler = (message) => (req, res, next, options) => {
  return res.status(options.statusCode || 429).json({
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: message || options.message || 'Too many requests. Please try again later.'
  });
};

/**
 * Rate Limiter: Password Setup Token Verification
 * GET /api/v1/auth/verify-setup-token
 * Default: 30 requests per 15 minutes per IP
 */
export const verifyTokenLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_VERIFY_TOKEN_WINDOW_MS, 10) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_VERIFY_TOKEN_MAX, 10) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler(
    'Too many password setup link verification attempts from this IP. Please wait 15 minutes before trying again.'
  )
});

/**
 * Rate Limiter: Password Setup Submission
 * POST /api/v1/auth/setup-password
 * Default: 10 submission attempts per 15 minutes per IP
 */
export const setupPasswordLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_SETUP_PASSWORD_WINDOW_MS, 10) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_SETUP_PASSWORD_MAX, 10) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler(
    'Too many password setup attempts from this IP. Please wait 15 minutes before trying again.'
  )
});

/**
 * Rate Limiter: Administrator Invitation Resend
 * POST /api/v1/admin/users/:id/resend-invite or /api/v1/users/:id/resend-invite
 * Default: 20 dispatches per 15 minutes per admin IP
 */
export const resendInviteLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_RESEND_INVITE_WINDOW_MS, 10) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_RESEND_INVITE_MAX, 10) || 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler(
    'Too many invitation dispatch requests. Please wait a few minutes before resending more invitations.'
  )
});

/**
 * Rate Limiter: Administrator Test Email Dispatch
 * POST /api/v1/admin/email/test
 * Default: 10 dispatches per 15 minutes per admin IP
 */
export const testEmailLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_TEST_EMAIL_WINDOW_MS, 10) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_TEST_EMAIL_MAX, 10) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler(
    'Too many test email requests. Please wait a few minutes before sending another test email.'
  )
});

export default {
  verifyTokenLimiter,
  setupPasswordLimiter,
  resendInviteLimiter,
  testEmailLimiter
};
