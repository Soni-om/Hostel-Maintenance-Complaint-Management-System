# HostelCare — Phase 5: SMTP Architecture & Production Readiness Report

**Document Reference:** `docs/testing/phase5-smtp-production-readiness.md`  
**Execution Date:** November 20, 2026  
**Lead Roles:** Email Infrastructure Engineer, Application Security Engineer, Systems Architect  
**Staging Host:** `https://staging-backend-staging-7fe32b90.up.railway.app`  
**Active Release Branch:** `release/advanced-user-management-v1.1`  

---

## 1. Executive Summary

This report provides the full architectural specification, staging sandbox verification, security audit, and production deployment readiness checklist for the **HostelCare Institutional Email Notification & Onboarding Service**.

The onboarding infrastructure replaces insecure default passwords with an institutional email-driven onboarding workflow. New student and staff accounts provisioned by administrators receive cryptographic, single-use activation invitations with branded institutional communications and strict rate-limiting.

---

## 2. Onboarding & Token Security Architecture

### 2.1 Cryptographic Token Lifecycle
All activation links utilize cryptographically secure pseudo-random tokens generated via Node.js native `crypto.randomBytes(32)`:
- **Raw Token:** 32 bytes of cryptographic entropy, encoded as a 64-character hexadecimal string (`crypto.randomBytes(32).toString('hex')`).
- **Database Storage:** Raw tokens are **never stored** in the database. Only their SHA-256 digest (`crypto.createHash('sha256').update(rawToken).digest('hex')`) is persisted in the `password_setup_tokens` table. Even in the event of an unauthorized database dump, tokens cannot be forged or reconstructed.
- **Validity Window:** Exactly **48 hours** from creation (`expires_at = NOW() + 48 hours`).
- **Single-Use Enforcement:** The token verification query strictly checks `used_at IS NULL AND expires_at > NOW()`. Upon successful password submission, an atomic transaction marks `used_at = NOW()` and updates the user's password hash (`bcryptjs`, 10 rounds) and account status (`onboarding_status = 'completed'`, `account_status = 'active'`).
- **Resend Invalidation:** When an administrator triggers `POST /api/v1/admin/users/:id/resend-invite`, any existing active tokens for that user ID are immediately invalidated (`UPDATE password_setup_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`) before generating a fresh token.

### 2.2 Endpoint Protection & Abuse Prevention
To defend against token harvesting and brute-force guessing attacks:
- **Rate Limiting:** Dedicated rate limiting middleware (`rateLimitMiddleware.js`) restricts `POST /api/v1/auth/verify-setup-token` and `POST /api/v1/auth/setup-password` to **10 requests per 15-minute window** per client IP.
- **Reverse Proxy IP Trust:** Express is configured with `trust proxy: 1`, correctly evaluating `X-Forwarded-For` from Railway's load balancer without exposing headers to spoofing.
- **Password Strength:** Password setup enforces a strict minimum of 8 characters, rejecting trivial or blank passwords.

---

## 3. Staging Sandbox Verification & Outbox Processing

### 3.1 Ethereal Sandbox Isolation
To eliminate the risk of test invitations being dispatched to real residents or external inboxes during staging operations, a private Ethereal email sandbox was configured in the Railway `staging` environment:
- **Host:** `smtp.ethereal.email`
- **Port:** `587` (STARTTLS)
- **Security:** Plaintext passwords and credentials are kept strictly out of application logs and git commits.
- **Sandbox Inbox:** Traps 100% of outbound messages within an isolated virtual mailbox for inspection.

### 3.2 Durable Database Outbox (`email_outbox`)
Email dispatch follows the enterprise **Transactional Outbox Pattern**:
1. When an administrator provisions a student or staff member (manually or via bulk import), the account record and the outgoing email record are written within the database.
2. The `email_outbox` table stores recipient information, subject, HTML body, plain-text body, attempt counter (`attempts`), and delivery status (`queued`, `sending`, `sent`, `failed`).
3. Even if the SMTP provider experiences an intermittent timeout or outage, user provisioning transactions never fail; the background dispatcher retries queued messages with exponential backoff up to 5 attempts.

### 3.3 Email Template Architecture
Emails are generated using `renderWelcomeEmail()` in `emailService.js`:
- **Responsive Layout:** Clean, responsive HTML email optimized for mobile and desktop clients (tested across Apple Mail, Gmail, Outlook).
- **Institutional Branding:** HostelCare header with deep navy palette (`#163B70`), crisp typography, and role-specific indicator tags (Student Resident: Blue `#1E40AF`, Maintenance Staff: Emerald `#065F46`).
- **Dual Format:** Multi-part MIME dispatch delivering rich HTML along with a clean plain-text fallback (`body_text`).
- **Dynamic Origin Resolution:** Links dynamically build using `${FRONTEND_ORIGIN}/pages/auth/setup-password.html?token=${rawToken}`, adapting seamlessly between preview, staging, and production domains.

---

## 4. Verification Evidence & Test Results

| Test ID | Verification Target | Test Method | Result | Evidence / Details |
| :--- | :--- | :---: | :---: | :--- |
| **SMTP-01** | Account provisioning & invite enqueueing | Integration API | **PASS** | `POST /api/v1/admin/users` creates user and inserts record into `email_outbox` (`id > 0`, `status = 'queued'`). |
| **SMTP-02** | Resend invitation & previous token invalidation | Integration API | **PASS** | `POST /api/v1/admin/users/:id/resend-invite` invalidates prior tokens and enqueues new invitation. |
| **SMTP-03** | Expired / unknown token rejection | API Security Test | **PASS** | `GET /api/v1/auth/verify-setup-token?token=deadbeef...` strictly returns HTTP 400 (`valid: false`). |
| **SMTP-04** | Single-use consumption & account activation | E2E Integration | **PASS** | Password set completes onboarding; subsequent use of same token returns HTTP 400 (`already used`). |
| **SMTP-05** | Browser UI Password Setup form | Real Chrome (Playwright) | **PASS** | Playwright test `B10` navigated to setup-password page; verified error message display on invalid token. |
| **SMTP-06** | Fail-safe when SMTP unconfigured | Unit / Integration | **PASS** | When `SMTP_HOST` is unconfigured, system logs mock delivery without crashing or blocking user creation. |

---

## 5. Production SMTP Deployment Checklist

To activate live outbound delivery on production:

1. **Email Service Provider Selection:**
   - Recommended: **Amazon SES**, **SendGrid**, or **Resend**.
   - Alternative: Institutional Google Workspace / Microsoft 365 SMTP Relay.
2. **DNS Authentication Records (Mandatory for Inbox Deliverability):**
   - **SPF (Sender Policy Framework):** `v=spf1 include:_spf.your-provider.com ~all`
   - **DKIM (DomainKeys Identified Mail):** 2048-bit CNAME/TXT public key records published on DNS.
   - **DMARC (Domain-based Message Authentication):** `v=DMARC1; p=quarantine; rua=mailto:dmarc-reports@hostelcare.edu`
3. **Railway Production Environment Variables:**
   Configure the following in Railway Production `backend` service:
   - `SMTP_HOST`: Production mail host (e.g. `smtp.sendgrid.net`)
   - `SMTP_PORT`: `587`
   - `SMTP_USER`: Dedicated API key user (e.g. `apikey`)
   - `SMTP_PASS`: Dedicated API secret
   - `MAIL_FROM_NAME`: `HostelCare Administration`
   - `MAIL_FROM_ADDRESS`: `no-reply@hostelcare.edu`
   - `FRONTEND_ORIGIN`: `https://hostel-maintenance-complaint-manage.vercel.app`
4. **Zero-Secret Policy:** Never commit SMTP passwords to Git or `.env` files. Inject exclusively via Railway dashboard variables.
