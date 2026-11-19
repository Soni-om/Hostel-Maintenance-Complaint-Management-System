# HostelCare — Phase 4: Isolated Staging Environment Readiness Report

**Document Reference:** `docs/testing/phase4-staging-environment-readiness.md`  
**Execution Date:** November 19, 2026  
**Auditor Roles:** Senior DevOps Engineer, Database Migration Specialist, Application Security Architect & QA Engineer  
**Audit Scope:** Preparation and Configuration Auditing Only (Strictly Read-Only)  
**Current Branch:** `fix/advanced-user-management-audit-advisories`  
**Verified Phase 3 HEAD:** `f0d8695526e613ef0302b955eae8ba42986f8e7d`  
**Parent Feature Branch:** `feature/advanced-user-management` (`9072c8c76b04f5e527b0d7fa10d3b3f5efdc7d15`)  
**Production Baseline Commit:** `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`  
**Status:** **AUDIT COMPLETE — STAGING INFRASTRUCTURE BLUEPRINT READY**

---

## 1. Git Safety & Baseline Verification

### 1.1 Branch & Ancestry Integrity
- **Current Active Branch:** `fix/advanced-user-management-audit-advisories` (**MATCH**)
- **Current HEAD Commit SHA:** `f0d8695526e613ef0302b955eae8ba42986f8e7d` (**MATCH**)
- **Ancestor Verification:**
  - `git merge-base HEAD 9072c8c` ➔ `9072c8c76b04f5e527b0d7fa10d3b3f5efdc7d15` (**CONFIRMED**)
  - `git merge-base HEAD d8fd331` ➔ `d8fd33186052723a0b98c678bfb67f7da5ae2ba1` (**CONFIRMED**)
- **Production Branch (`main`) Isolation:**
  - `main` remains locked at `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`.
  - Zero commits have been added or merged into `main`.
- **Working Tree State:**
  - Application source files are fully synchronized with HEAD `f0d8695`.
  - Zero secrets or `.env` files are tracked in Git.

---

## 2. Staging Environment Discovery & Infrastructure Audit

An inspection was conducted across the live Railway infrastructure associated with project `hostelcare` (`9ed7e87f-ba0a-4af1-abed-cb1589f6da15`).

### 2.1 Existing Live Infrastructure
| Resource | Name / ID | Type | Environment | Status |
| :--- | :--- | :--- | :---: | :---: |
| **Railway Project** | `hostelcare` (`9ed7e87f-ba0a-4af1-abed-cb1589f6da15`) | Project Container | — | Active |
| **Railway Environment** | `production` (`26c25486-7cbb-4439-828e-25328b8e599a`) | Target Environment | Production | Active |
| **Live Database** | `MySQL` (`0126ee91-ab55-4503-8148-73394353ffab`) | MySQL 8 Container | Production | Live / Healthy |
| **Live Backend** | `backend` (`08a927a5-6a8e-40bd-a64d-deb431b621e3`) | Node.js Express API | Production | Live (`44fcb495`) |
| **Persistent Volumes** | `mysql-volume` (500 MB), `uploads-volume` (500 MB) | Railway Volume | Production | Mounted |
| **Live Frontend** | `hostel-maintenance-complaint-manage.vercel.app` | Vercel Static Web | Production | Live / Active |

### 2.2 Missing Staging Infrastructure
The inspection confirmed that **no isolated staging infrastructure currently exists**:
1. **No Staging Railway Environment:** Railway contains only `production` (`26c25486`). There is no `staging` environment.
2. **No Isolated Staging MySQL Database:** Only the live production database (`0126ee91`) exists. Running migrations or testing bulk imports here would pollute real complaint and user records.
3. **No Staging Backend Service:** Only the production `backend` service (`08a927a5`) is deployed.
4. **No Staging Frontend Domain:** The Vercel frontend currently routes all static requests to the production Railway backend (`https://backend-production-84d31806.up.railway.app`).
5. **No Third-Party Staging Credentials:** Neither Cloudinary credentials (`CLOUDINARY_*`) nor SMTP mail credentials (`SMTP_*`) are configured on Railway.

### 2.3 Railway Deployment Trigger Inspection
Inspection of `backend` service configuration revealed:
```json
{
  "source": {
    "repo": "Soni-om/Hostel-Maintenance-Complaint-Management-System"
  }
}
```
* **Automatic Deployment Risk:** The production backend service is directly connected to GitHub repository `Soni-om/Hostel-Maintenance-Complaint-Management-System`. Pushing directly to `origin/main` triggers an immediate automatic production build.
* **Strict Rule:** Branches `fix/advanced-user-management-audit-advisories` and `feature/advanced-user-management` must **NEVER** be merged into `main` or pushed to `origin/main` until staging validation has successfully completed.

---

## 3. Database Migration Safety & Architecture Assessment

Inspection of `backend/database/migrations/migration_phase2_user_management.js` yielded the following findings:

### 3.1 Compatibility with Existing 8-Table Schema
* **Target Table:** The migration alters only the existing `users` table; all other 7 operational tables (`categories`, `complaints`, `complaint_history`, `complaint_comments`, `blocks`, `rooms`, `notifications`) are untouched.
* **Non-Destructive DDL:**
  * Uses `INFORMATION_SCHEMA.COLUMNS` check before executing `ALTER TABLE users ADD COLUMN ...`.
  * All new profile and authentication columns (`username`, `profile_image_url`, `profile_image_public_id`, `profile_image_format`) are explicitly declared `NULL`.
  * `onboarding_status` is declared `ENUM('pending', 'completed') NOT NULL DEFAULT 'completed'`. This guarantees existing active students, staff, and administrators automatically inherit `completed` status and are never locked out of their accounts.
  * Unique index `uq_users_username` is applied after column presence verification.

### 3.2 Idempotence & Multi-Run Safety
* **Safe to Re-Run:**
  * Existing columns are identified via `columnSet.has(...)` and skipped if present.
  * Existing indexes are identified via `indexSet.has(...)` and skipped if present.
  * All 4 new tables (`password_setup_tokens`, `email_outbox`, `cloudinary_cleanup_jobs`, `bulk_import_jobs`) use `CREATE TABLE IF NOT EXISTS`.
  * The username backfill logic queries `WHERE username IS NULL OR username = ''`. Once all accounts have unique usernames, subsequent runs execute 0 updates.

### 3.3 Foreign Key & Constraint Integrity
| Table | Foreign Key | Target | On Delete | On Update | Integrity Assessment |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `password_setup_tokens` | `user_id` | `users(id)` | `CASCADE` | `CASCADE` | **Valid:** Token removed if user deleted. |
| `email_outbox` | `user_id` | `users(id)` | `SET NULL` | `CASCADE` | **Valid:** Audit trail preserved even if user deleted. |
| `cloudinary_cleanup_jobs` | *(None)* | Uncoupled | — | — | **Valid:** Self-contained queue indexed on `status`. |
| `bulk_import_jobs` | `admin_id` | `users(id)` | `CASCADE` | `CASCADE` | **Valid:** Job history scoped to provisioning admin. |

### 3.4 Rollback & Recovery Limitations
The migration script does not include an automatic programmatic down-migration (`down()`). If a rollback is required during staging recovery, the following manual SQL script must be executed:
```sql
-- MANUAL ROLLBACK RECOVERY SCRIPT (FOR STAGING ONLY)
DROP TABLE IF EXISTS bulk_import_jobs;
DROP TABLE IF EXISTS cloudinary_cleanup_jobs;
DROP TABLE IF EXISTS email_outbox;
DROP TABLE IF EXISTS password_setup_tokens;

ALTER TABLE users DROP INDEX uq_users_username;
ALTER TABLE users 
  DROP COLUMN onboarding_status,
  DROP COLUMN profile_image_format,
  DROP COLUMN profile_image_public_id,
  DROP COLUMN profile_image_url,
  DROP COLUMN username;
```

---

## 4. Environment Configuration Review & Variable Checklist

All required environment variables for the staging environment have been cataloged. **No secret values are printed or stored in this document.**

### 4.1 Staging Environment Variables Checklist
| Category | Variable Name | Purpose | Staging Requirement |
| :--- | :--- | :--- | :--- |
| **Database** | `DATABASE_URL` (or `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) | Connection to isolated staging MySQL instance | **MANDATORY** (Must point to staging DB, never production) |
| **App Runtime** | `NODE_ENV` | Application environment mode | Set to `staging` |
| **App Runtime** | `PORT` | Listening port for Express | Set to `5000` (or Railway dynamic `$PORT`) |
| **Origins** | `FRONTEND_ORIGIN` | CORS whitelist & activation email links | **MANDATORY** (Points to staging frontend URL) |
| **Origins** | `API_PREFIX` | Express route prefix | `/api/v1` |
| **Auth** | `JWT_SECRET` | Cryptographic secret for signing JWTs | Dedicated staging secret |
| **Auth** | `JWT_EXPIRES_IN` | Token lifespan | `7d` (or custom staging TTL) |
| **Cloudinary** | `CLOUDINARY_CLOUD_NAME` | Cloudinary target tenant | Staging / Test cloud name |
| **Cloudinary** | `CLOUDINARY_API_KEY` | Cloudinary API Key | Staging / Test API key |
| **Cloudinary** | `CLOUDINARY_API_SECRET` | Cloudinary API Secret | Staging / Test API secret |
| **Email (SMTP)**| `SMTP_HOST` | Mail server host | Mailtrap, Ethereal, or staging SMTP |
| **Email (SMTP)**| `SMTP_PORT` | Mail server port | `587` or `2525` |
| **Email (SMTP)**| `SMTP_USER` | Mail server username | Staging SMTP user |
| **Email (SMTP)**| `SMTP_PASS` | Mail server password | Staging SMTP pass |
| **Email (SMTP)**| `MAIL_FROM_NAME` | Outbound sender display name | `HostelCare Staging Admin` |
| **Email (SMTP)**| `MAIL_FROM_ADDRESS`| Outbound sender email address | `staging-no-reply@hostelcare.edu` |
| **Limits** | `BULK_IMPORT_MAX_ROWS` | Server-side bulk import maximum | `1000` (or `50` for quick boundary testing) |
| **Rate Limits** | `RATE_LIMIT_SETUP_PASSWORD_MAX` | Max setup submissions per window | `10` |
| **Rate Limits** | `RATE_LIMIT_VERIFY_TOKEN_MAX` | Max verify token checks per window | `30` |
| **Rate Limits** | `RATE_LIMIT_RESEND_INVITE_MAX` | Max resend invitations per window | `20` |

### 4.2 Production Isolation Assessment
* **Origin Separation:** If `FRONTEND_ORIGIN` is incorrectly set to `https://hostel-maintenance-complaint-manage.vercel.app`, welcome email invitation links (`setup-password.html?token=...`) will navigate staging testers to the production frontend! Staging `FRONTEND_ORIGIN` must point strictly to the staging frontend origin.
* **Database Separation:** The staging backend must connect exclusively to a dedicated staging MySQL database. Staging connections must **never** be pointed to host `mysql.railway.internal` of the production environment.

---

## 5. Staging Test Plan (Advanced User Management)

The following 13 test scenarios must be executed sequentially once staging infrastructure is provisioned:

| # | Test Dimension | Test Scenario | Synthetic Test Data | Expected Outcome |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Student Provisioning** | Administrator provisions a single student account | Name: `Synthetic Resident 01`<br>Email: `synth.student01@test.hostelcare.internal`<br>Room: `301`, Block: `Block A` | Account created in `pending` onboarding status; SHA-256 setup token generated; welcome email queued in `email_outbox`. |
| **2** | **Staff Provisioning** | Administrator provisions a maintenance staff account | Name: `Synthetic Electrician 01`<br>Email: `synth.staff01@test.hostelcare.internal`<br>Designation: `Electrician` | Account created in `pending` status; staff-specific welcome email queued. |
| **3** | **Dual Login** | Authenticate via username and email | Username: `student.synthetic01`<br>Email: `synth.student01@test.hostelcare.internal` | Both credentials return valid JWT with `username` and role payload. |
| **4** | **Welcome Email Delivery** | Background worker processes `email_outbox` | Queued welcome email from Test 1 | Email arrives in staging SMTP inbox (Mailtrap/Ethereal) containing branded template, role colors, and setup URL. Zero plaintext passwords in email. |
| **5** | **Single-Use Setup Link** | Activate account and set password | Open `/pages/auth/setup-password.html?token=<token>` | Token verified; user submits new password; `password_setup_tokens.used_at` populated; account transitioned to `completed`. Subsequent use of token rejected. |
| **6** | **Profile Photo Upload** | Upload JPEG/PNG photo via `/profile` modal | 1200x1200px test JPEG image with EXIF data | Backend crops to 400x400 square WebP, strips EXIF metadata, uploads to Cloudinary; `users.profile_image_url` updated. |
| **7** | **Photo Replacement** | Upload replacement photo for user | 800x800px test PNG image | New Cloudinary asset saved; old public ID queued in `cloudinary_cleanup_jobs` table with reason `profile_photo_replacement`. |
| **8** | **Cloudinary Cleanup** | Execute background cleanup worker | Staged cleanup job from Test 7 | Cleanup job calls Cloudinary API to destroy old asset; row marked `completed`. |
| **9** | **CSV Bulk Import** | Admin imports 5 student residents via CSV | `test_students_5rows.csv` with DDE formula `=SUM(1,2)` in room field | Formula sanitized (`'=SUM(1,2)`); 5 accounts created; 5 welcome emails queued in outbox; error report CSV downloadable. |
| **10** | **XLSX Bulk Import** | Admin imports 3 staff members via XLSX | `test_staff_3rows.xlsx` generated from official template | 3 staff accounts created with usernames generated; zero cross-contamination with student fields. |
| **11** | **1,000-Row Limit** | Upload spreadsheet with 1,005 rows | Generated 1,005 row test spreadsheet | Backend rejects pre-transaction with `BULK_IMPORT_LIMIT_EXCEEDED` (HTTP 400); zero database records created. |
| **12** | **Complaint Workflows** | Student lodges maintenance complaint | Assigned Room: `301`, Category: `Electrical` | Complaint lodged successfully; duplicate detection active; staff assigned; status transitions verified. |
| **13** | **RBAC Enforcement** | Student attempts admin user provisioning | Call `POST /api/v1/admin/users` with student JWT | Blocked with HTTP 403 `FORBIDDEN_ROLE`. |

---

## 6. Actions Requiring User Approval

Because this phase is strictly read-only and configuration-auditing only, the following actions require explicit user approval before execution:

1. **Railway Staging Environment Creation:**
   * Create environment `staging` in Railway project `hostelcare`.
   * Provision a dedicated staging `MySQL` database service with its own storage volume.
2. **Third-Party Service Provisioning:**
   * Create/provide a dedicated Cloudinary testing cloud or folder credentials.
   * Create/provide a sandbox SMTP mailbox (e.g. Mailtrap or Ethereal).
3. **Database Migration Execution:**
   * Run `node backend/database/migrations/migration_phase2_user_management.js` against the newly provisioned staging database.
4. **Staging Branch Deployment:**
   * Deploy branch `fix/advanced-user-management-audit-advisories` to the Railway staging environment.
5. **Staging Frontend Deployment:**
   * Configure a Vercel staging branch/preview deployment pointing `window.__API_BASE_URL__` to the Railway staging backend domain.

---

## 7. Conclusion

The codebase at HEAD `f0d8695` is fully prepared and architecturally sound for staging deployment. Production branch `main` remains isolated and protected. 

Awaiting user approval to proceed with isolated staging environment provisioning.
