# HostelCare Advanced User Management, Email Onboarding, Profile Photo & Bulk Import
## System Architecture & Technical Design Specification (Phase 1)

**Project:** HostelCare — Hostel Maintenance & Complaint Management System  
**Base Commit:** `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`  
**Working Branch:** `feature/advanced-user-management`  
**Author:** Senior Full-Stack Software Architect, Database Engineer & Application Security Specialist  
**Status:** Approved for Implementation  

---

## 1. Architectural Overview & Design Principles

The HostelCare user management extension introduces enterprise-grade user lifecycle capabilities while strictly preserving the integrity, performance, and backward compatibility of the core application.

### Core Architectural Principles:
1. **Additive, Non-Destructive Migrations:** Existing columns, indexes, and foreign keys remain completely intact. New attributes (`username`, `profile_image_url`, `profile_image_public_id`, `profile_image_format`, `onboarding_status`) are added with default nullability/safe defaults.
2. **Backward-Compatible Authentication:** Login supports dual-identifier authentication (`email` or `username`). Legacy users without usernames are seamlessly assigned unique, collision-free usernames during migration.
3. **Defense-in-Depth & Enumeration Defense:** Generic `"Invalid credentials."` responses for both non-existent identifiers and password mismatches.
4. **Cloudinary Asset Isolation:** Profile images are uploaded strictly to `hostelcare/profile-photos/` with safe re-encoding (EXIF stripping, dimension constraints), bypassing local disk storage.
5. **Durable Asynchronous Operations:** Email delivery and Cloudinary asset deletion rely on database-backed durable outbox queues (`email_outbox`, `cloudinary_cleanup_jobs`), guaranteeing idempotency and preventing orphaned assets or dropped notifications.
6. **Zero Plaintext Credentials in Transit:** Welcome invitations provide single-use, cryptographically secure (SHA-256 hashed), time-bounded (48-hour) password setup tokens; plaintext passwords are never transmitted via email.
7. **Secure Bulk Import Processing:** Uploaded spreadsheets (`.xlsx`, `.csv`) are parsed using `exceljs` with formula/macro execution disabled, validated row-by-row with transactional isolation and downloadable audit/error reporting.

---

## 2. Relational Database Design & Schema Migrations

### 2.1 Table Alterations: `users`
```sql
ALTER TABLE users
  ADD COLUMN username VARCHAR(60) NULL AFTER email,
  ADD COLUMN profile_image_url VARCHAR(500) NULL AFTER staff_designation,
  ADD COLUMN profile_image_public_id VARCHAR(255) NULL AFTER profile_image_url,
  ADD COLUMN profile_image_format VARCHAR(20) NULL AFTER profile_image_public_id,
  ADD COLUMN onboarding_status ENUM('pending', 'completed') NOT NULL DEFAULT 'completed' AFTER account_status,
  ADD UNIQUE INDEX uq_users_username (username);
```

### 2.2 New Durable Outbox: `password_setup_tokens`
```sql
CREATE TABLE IF NOT EXISTS password_setup_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash VARCHAR(64) NOT NULL UNIQUE COMMENT 'SHA-256 hash of single-use setup token',
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_setup_token_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_setup_tokens_hash (token_hash),
  INDEX idx_setup_tokens_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 2.3 New Durable Outbox: `email_outbox`
```sql
CREATE TABLE IF NOT EXISTS email_outbox (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  recipient_email VARCHAR(150) NOT NULL,
  recipient_name VARCHAR(100) NOT NULL,
  email_type VARCHAR(50) NOT NULL COMMENT 'student_welcome, staff_welcome, invitation_resend',
  subject VARCHAR(255) NOT NULL,
  body_html TEXT NOT NULL,
  body_text TEXT NULL,
  status ENUM('queued', 'sending', 'sent', 'failed') NOT NULL DEFAULT 'queued',
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  last_error TEXT NULL,
  sent_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_email_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_outbox_status (status),
  INDEX idx_outbox_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 2.4 New Durable Queue: `cloudinary_cleanup_jobs`
```sql
CREATE TABLE IF NOT EXISTS cloudinary_cleanup_jobs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  public_id VARCHAR(255) NOT NULL,
  resource_type VARCHAR(50) NOT NULL DEFAULT 'image',
  reason VARCHAR(100) NOT NULL COMMENT 'profile_photo_replacement, profile_photo_removal',
  status ENUM('pending', 'processing', 'completed', 'failed') NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  last_error TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME NULL,
  INDEX idx_cleanup_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 2.5 New Audit Log: `bulk_import_jobs`
```sql
CREATE TABLE IF NOT EXISTS bulk_import_jobs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  admin_id INT NOT NULL,
  target_role ENUM('student', 'staff') NOT NULL,
  filename VARCHAR(255) NOT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  successful_rows INT NOT NULL DEFAULT 0,
  failed_rows INT NOT NULL DEFAULT 0,
  error_summary JSON NULL,
  status ENUM('preview', 'processing', 'completed', 'failed') NOT NULL DEFAULT 'preview',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME NULL,
  CONSTRAINT fk_import_admin
    FOREIGN KEY (admin_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_import_admin (admin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 3. Subsystem Specifications

### 3.1 Feature 1 — Username-Based Login
- **Username Pattern:** `/^[a-zA-Z0-9._-]{3,50}$/`.
- **Generator Algorithm:**
  - Standard Student: `student.<firstname><seq>` (e.g. `student.rahul001`).
  - Standard Staff: `staff.<firstname><seq>` (e.g. `staff.rajesh001`).
  - Collision avoidance: Sequential check against `users.username` with automatic incrementing index.
- **Login Identifier Resolution:**
  - If input contains `@`, resolve via `LOWER(email) = ?`.
  - Otherwise, resolve via `LOWER(username) = ?`.
- **JWT Payload:** Includes `{ id, email, username, role, name }`.

### 3.2 Features 2 & 3 — Default Avatars & Header Profile Display
- **SVG Avatar Engine:** Generates deterministic, lightweight, inline SVG data URIs based on initials and role-colored styling:
  - Student: Cobalt Blue (`#1e40af` -> `#3b82f6`)
  - Staff: Forest Emerald (`#065f46` -> `#10b981`)
  - Admin: Royal Purple (`#3730a3` -> `#6366f1`)
- **Header Profile Integration:**
  - Positioned top-left or top-right header area across Student (`/pages/student/dashboard`), Staff (`/pages/staff/dashboard`), and Admin (`/pages/admin/dashboard`).
  - Displays user avatar with progressive image loading and error fallback to initials SVG.
  - Interactive click trigger opens Profile Management modal.

### 3.3 Features 4 & 5 — Profile Photo Management & Cloudinary Storage
- **REST Endpoints:**
  - `GET /api/v1/users/profile` (Authenticated: Student, Staff, Admin)
  - `POST /api/v1/users/profile/photo` (Authenticated: Uploads avatar image)
  - `DELETE /api/v1/users/profile/photo` (Authenticated: Resets to default avatar)
- **Pipeline:**
  1. `multer.memoryStorage({ limits: { fileSize: 2 * 1024 * 1024 } })` (2MB max)
  2. Magic-byte verification (`image/jpeg`, `image/png`, `image/webp`)
  3. `sharp`: strip metadata, resize to 400x400 center-crop, re-encode to WebP/JPEG
  4. Stream pipe to Cloudinary folder `hostelcare/profile-photos/`
  5. Atomic update of user record in MySQL
  6. Outbox enqueue of previous asset `public_id` for background cleanup

### 3.4 Feature 6 — Professional Welcome Email & Password Setup
- **Token Generation:** `crypto.randomBytes(32).toString('hex')`.
- **Storage:** SHA-256 hash stored in `password_setup_tokens` with 48h expiration.
- **Link:** `${FRONTEND_ORIGIN}/pages/auth/setup-password?token=${rawToken}`.
- **Endpoints:**
  - `GET /api/v1/auth/verify-setup-token?token=...` (Validates token without consuming)
  - `POST /api/v1/auth/setup-password` (Consumes token, hashes password with bcrypt, activates user)
  - `POST /api/v1/admin/users/:id/resend-invite` (Admin action to re-generate & re-queue invitation)
- **Delivery Service:** `backend/src/services/emailService.js` backed by Nodemailer with test-mode mock fallback when SMTP credentials are not configured.

### 3.5 Feature 7 — Bulk Student & Staff Account Creation
- **File Parsing:** `exceljs` for `.xlsx` and stream parsing for `.csv`.
- **Workflow:**
  1. **Template Download:** `GET /api/v1/admin/import/template?role=student|staff`
  2. **File Validation & Preview:** `POST /api/v1/admin/import/preview` (Validates required fields, formats, blocks, rooms, duplicates in file, duplicates in DB)
  3. **Execution:** `POST /api/v1/admin/import/confirm` (Batch creation inside transaction, auto-generating usernames, enqueuing setup invitations)
  4. **Reporting:** Returns structured summary + failure report downloadable as CSV.

### 3.6 Feature 8 — Admin User Governance Enhancements
- Unified Directory search with multi-field matching (`name`, `email`, `username`).
- Role filters (`student`, `staff`, `admin`), block filters, status filters.
- Onboarding status indicator (`Pending Setup` vs `Active`).
- Direct "Resend Invitation" trigger.
- Quick user profile drawer / modal.

---

## 4. Phase-Wise Rollout Plan

- **Phase 1:** Architectural specification & baseline verification (Complete).
- **Phase 2:** Database schema migration script & Username-based login implementation.
- **Phase 3:** Default SVG avatar generator & Header profile integration.
- **Phase 4:** User profile settings modal & profile management endpoints.
- **Phase 5:** Cloudinary profile upload pipeline with durable deletion outbox.
- **Phase 6:** Welcome email outbox system & password setup workflow.
- **Phase 7:** Admin single-user provisioning integration with auto-usernames & invitations.
- **Phase 8:** Excel/CSV bulk import pipeline (templates, preview, transactional execution).
- **Phase 9:** Database migration runner, backward compatibility checks & data seeding.
- **Phase 10:** Comprehensive automated testing suite, regression verification & security audit.
