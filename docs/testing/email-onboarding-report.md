# HostelCare — Institutional Email Onboarding & Token Lifecycle Report

## 1. Executive Summary
This report documents the architectural design, security mechanisms, cryptographic guarantees, and operational procedures of the HostelCare Institutional Email Onboarding & Password Setup System implemented in Session 26 under `feature/advanced-user-management`.

The system eliminates plaintext password transmissions entirely by provisioning accounts in `onboarding_status = 'pending'` and dispatching single-use, cryptographically secure 48-hour password activation tokens to official institutional email addresses.

---

## 2. Cryptographic Token Architecture

### 2.1 Entropy & Randomness
- **Entropy Source:** Cryptographically secure pseudo-random number generator via Node.js `node:crypto.randomBytes(32)`.
- **Token Size:** 32 bytes (256 bits of entropy), hex-encoded to a 64-character uniform string.
- **Storage Policy:** The raw token is **never stored in the database**. Only its one-way SHA-256 digest (`crypto.createHash('sha256').update(rawToken).digest('hex')`) is persisted in `password_setup_tokens`.

### 2.2 Token Lifecycle Table (`password_setup_tokens`)
```sql
CREATE TABLE IF NOT EXISTS password_setup_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash VARCHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_setup_token_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_setup_token_hash (token_hash),
  INDEX idx_setup_user_expires (user_id, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 2.3 Consumption Guarantees
1. **Single-Use Enforcement:** Upon initial consumption, `used_at = NOW()` is committed in the same database transaction that updates `users.password_hash` and sets `onboarding_status = 'completed'`. Any subsequent replay attempt fails with HTTP 400.
2. **Invalidation on Resend:** Whenever an administrator clicks "Resend Invite" or provisions a new token, all existing unconsumed tokens for that user ID are immediately marked `used_at = NOW()`.
3. **Time-To-Live (TTL):** Hardcoded to 48 hours. Any verification attempt after `NOW() > expires_at` is rejected.

---

## 3. Email Outbox Pattern & Resilience

To avoid request timeouts, SMTP failures blocking HTTP responses, and lost emails during external provider downtime, HostelCare implements the **Transactional Outbox Pattern**:

```
[Admin Provision / Import]
          │
          ▼
┌───────────────────┐
│ Insert User &     │
│ Setup Token       │
└─────────┬─────────┘
          │
          ▼
┌───────────────────┐
│ Insert into       │
│ `email_outbox`    │
└─────────┬─────────┘
          │ (Async trigger)
          ▼
┌───────────────────┐
│ Background Outbox │────► [Nodemailer SMTP Transporter] ───► Resident Inbox
│ Dispatcher Worker │                                         (Single-use link)
└───────────────────┘
```

### 3.1 Failure Resilience & Backoff
- Table: `email_outbox` tracks `status` (`queued`, `sending`, `sent`, `failed`), `attempts`, `max_attempts` (default: 5), and `last_error`.
- In local development or when live SMTP credentials are not configured, the service logs mock dispatches without throwing unhandled exceptions.

---

## 4. Frontend Password Setup Flow

The dedicated public page `frontend/pages/auth/setup-password.html`:
1. Parses `?token=<64-char-hex>` from URL.
2. Invokes `GET /api/v1/auth/verify-setup-token?token=...` without consuming the token.
3. If valid, displays personalized welcome screen with student/staff name, registered email, and assigned username badge.
4. Validates matching passwords (min 6 characters) on the client before submitting to `POST /api/v1/auth/setup-password`.
5. Upon success, displays confirmation and redirects the user to the role-specific login portal.

---

## 5. Verification & Test Evidence
- **T20:** Welcome email rendering verified without plaintext password leakage.
- **T21:** Role-specific institutional styling verified (Student Blue vs Staff Emerald).
- **T22:** SMTP configuration detector cleanly handles unconfigured environments.
- **T23:** Empty, short, and malformed tokens strictly rejected.
- **T24:** Unknown 64-char token hashes return `valid: false`.
- **T33 & T34:** Routes `/verify-setup-token`, `/setup-password`, and `/resend-invite` registered and verified.
