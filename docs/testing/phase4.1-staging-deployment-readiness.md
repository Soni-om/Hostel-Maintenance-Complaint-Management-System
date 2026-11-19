# HostelCare — Phase 4.1: Staging Configuration, Cloudinary Credential Security & Deployment Readiness Report

**Document Reference:** `docs/testing/phase4.1-staging-deployment-readiness.md`  
**Execution Date:** November 19, 2026  
**Auditor Roles:** Senior DevOps Engineer, Railway Deployment Engineer, Cloudinary Integration Specialist & Backend Security Auditor  
**Audit Scope:** Staging Environment Configuration & Security Hardening (Strictly Zero Deployment / Zero Migrations)  
**Current Active Branch:** `fix/advanced-user-management-audit-advisories`  
**Verified Fix HEAD:** `f0d8695526e613ef0302b955eae8ba42986f8e7d`  
**Production Baseline Commit:** `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`  
**Overall Readiness Verdict:** **STAGING ENVIRONMENT CONFIGURED & HARDENED — STOPPED FOR APPROVAL**

---

## 1. Git Branch & Commit Verification

| Check | Specification | Verified Status | Evidence |
| :--- | :--- | :---: | :--- |
| **Current Branch** | `fix/advanced-user-management-audit-advisories` | **PASS** | Confirmed via `git status` |
| **Current HEAD SHA** | `f0d8695526e613ef0302b955eae8ba42986f8e7d` | **PASS** | Exact match |
| **Feature Commit Ancestor** | `9072c8c76b04f5e527b0d7fa10d3b3f5efdc7d15` | **PASS** | `git merge-base` confirmed direct parentage |
| **Production Baseline Ancestor** | `d8fd33186052723a0b98c678bfb67f7da5ae2ba1` | **PASS** | `git merge-base` confirmed linear descent |
| **Main Branch Isolation** | `main` locked at `d8fd331` | **PASS** | 0 commits ahead, 0 merges, 0 remote pushes |
| **Secret Scanning (Git)** | 0 credentials tracked | **PASS** | Confirmed clean via `git log -p d8fd331..HEAD` |

---

## 2. Railway Staging Isolation Verification

All staging resources exist within the isolated `staging` environment and are separated from production:

| Dimension | Production Environment (`26c25486`) | Staging Environment (`4f705305`) | Isolation Verification |
| :--- | :--- | :--- | :---: |
| **Environment Name** | `production` | `staging` | **VERIFIED SEPARATE** |
| **Backend Service** | `backend` (`08a927a5`) | `staging-backend` (`fe4c27cc`) | **VERIFIED SEPARATE** |
| **Backend Code Status** | Live (`44fcb495`) | Empty Service (**Zero Code Deployed**) | **VERIFIED PROTECTED** |
| **Public Endpoint** | `backend-production-84d31806.up.railway.app` | `staging-backend-staging-7fe32b90.up.railway.app` | **VERIFIED SEPARATE** |
| **Database Service** | `MySQL` (`0126ee91`) | `staging-mysql` (`f1126d41`) | **VERIFIED SEPARATE** |
| **Database Engine** | `mysql:8` | `mysql:8` | **VERIFIED MATCH** |
| **Database Name** | `railway` | `hostelcare_staging` | **VERIFIED SEPARATE** |
| **Database Hostname** | `mysql.railway.internal` (Production VPC) | `staging-mysql.railway.internal` (Staging VPC) | **VERIFIED ISOLATED** |
| **Database Storage** | `mysql-volume` (`34dc43dd`) | `staging-mysql-volume` (`02abd49d`) | **VERIFIED SEPARATE DISK** |
| **Uploads Storage** | `uploads-volume` (`68a07fca`) | `staging-uploads-volume` (`5a7b3ad4`) | **VERIFIED SEPARATE DISK** |

---

## 3. Cloudinary Credential Security & Exposure Assessment

### 3.1 Exposure Scope Inspection
A comprehensive inspection was conducted across all infrastructure and repository assets to determine where Cloudinary credentials exist:
* **Production Railway Backend:** `CLOUDINARY_*` variables are **NOT PRESENT** (verified via Railway MCP).
* **Production Railway Database:** No Cloudinary credentials exist in production variables.
* **Staging Railway Backend:** `CLOUDINARY_*` variables are **NOT PRESENT** on `staging-backend`.
* **Local Project `.env`:** Verified keys in `.env` — `CLOUDINARY_*` variables are **NOT PRESENT**.
* **Git Tracked Files & History:** Only generic variable references (`process.env.CLOUDINARY_API_SECRET`) exist in code. Zero real API keys or secrets were ever committed to Git.

### 3.2 Production Dependency Impact Assessment
* **Current Production Behavior:** The active production release (`44fcb495`) uses local filesystem uploads (`uploads-volume` mounted at `/app/backend/uploads`) for complaint attachments. The Cloudinary profile photo feature exists solely on the unmerged feature branch.
* **Production Impact of Secret Rotation:** **ZERO (0%)**. Rotating the Cloudinary API Secret in the Cloudinary Console will **NOT break, interrupt, or degrade any live production service or feature**.

### 3.3 Safe Cloudinary Secret Rotation Instructions (Manual)
Because the assistant does not have direct authenticated web session access to `cloudinary.com`, the user must rotate the compromised secret directly in the Cloudinary dashboard:

1. **Log in to Cloudinary Console:** Navigate to [cloudinary.com/console](https://cloudinary.com/console).
2. **Open Access Keys Settings:** Click the **Gear Icon (Settings)** in the top-right / sidebar ➔ Select **Access Keys** (or **API Keys**).
3. **Generate / Rotate Key:**
   * Locate the relevant API Key.
   * Click **Generate New Key** or **Rotate Secret**.
   * Cloudinary allows keeping the old secret active for a grace period, or immediately revoking it. Select immediate revocation or grace period as desired.
4. **Copy Rotated Credentials Securely:**
   * `Cloud Name`
   * `API Key`
   * `API Secret` (Keep this private; never paste it into chat or Git).
5. **Configure on Railway Staging:**
   * Open the Railway Dashboard: [railway.com/project/9ed7e87f-ba0a-4af1-abed-cb1589f6da15](https://railway.com)
   * Switch to the **`staging`** environment.
   * Click the **`staging-backend`** service.
   * Open the **Variables** tab.
   * Add the following 3 variables:
     * `CLOUDINARY_CLOUD_NAME = <your_cloud_name>`
     * `CLOUDINARY_API_KEY = <your_rotated_api_key>`
     * `CLOUDINARY_API_SECRET = <your_rotated_api_secret>`
   * Click **Save Changes**.

---

## 4. SMTP Sandbox Configuration Status

* **Status:** **BLOCKED (Awaiting User Sandbox Credentials)**
* **Requirement:** Staging must dispatch onboarding welcome emails to a dedicated sandbox SMTP provider (such as [Mailtrap](https://mailtrap.io), [Ethereal Email](https://ethereal.email), or a test mailbox) to prevent sending test invitation emails to real institutional email addresses.
* **Required Variable Names:**
  * `SMTP_HOST` (e.g. `sandbox.smtp.mailtrap.io`)
  * `SMTP_PORT` (e.g. `2525` or `587`)
  * `SMTP_USER`
  * `SMTP_PASS`
  * `MAIL_FROM_NAME` (`HostelCare Staging Administration`)
  * `MAIL_FROM_ADDRESS` (`staging-no-reply@hostelcare.internal`)
* **Safety:** When these variables are populated, zero real emails will leave the sandbox.

---

## 5. Railway Environment Variable Checklist (`staging-backend`)

The following variables have been reviewed and configured on `staging-backend` in the `staging` environment. **No secret values are shown.**

| Variable Name | Category | Status on `staging-backend` | Value / Reference Details |
| :--- | :--- | :---: | :--- |
| `NODE_ENV` | Runtime | **CONFIGURED** | `staging` |
| `PORT` | Runtime | **CONFIGURED** | `5000` |
| `UPLOAD_DIR` | Runtime | **CONFIGURED** | `/app/backend/uploads` |
| `JWT_SECRET` | Authentication | **CONFIGURED** | Dedicated high-entropy staging secret |
| `JWT_EXPIRES_IN` | Authentication | **CONFIGURED** | `7d` |
| `BULK_IMPORT_MAX_ROWS` | Governance | **CONFIGURED** | `1000` |
| `FRONTEND_ORIGIN` | Origins & CORS | **CONFIGURED** | `https://staging-backend-staging-7fe32b90.up.railway.app` |
| `DB_HOST` | Database | **CONFIGURED** | `${{staging-mysql.RAILWAY_PRIVATE_DOMAIN}}` |
| `DB_PORT` | Database | **CONFIGURED** | `${{staging-mysql.MYSQLPORT}}` |
| `DB_NAME` | Database | **CONFIGURED** | `${{staging-mysql.MYSQLDATABASE}}` (`hostelcare_staging`) |
| `DB_USER` | Database | **CONFIGURED** | `${{staging-mysql.MYSQLUSER}}` |
| `DB_PASSWORD` | Database | **CONFIGURED** | `${{staging-mysql.MYSQLPASSWORD}}` |
| `MYSQLHOST` | Database (Alias) | **CONFIGURED** | `${{staging-mysql.RAILWAY_PRIVATE_DOMAIN}}` |
| `MYSQLPORT` | Database (Alias) | **CONFIGURED** | `${{staging-mysql.MYSQLPORT}}` |
| `MYSQLDATABASE` | Database (Alias) | **CONFIGURED** | `${{staging-mysql.MYSQLDATABASE}}` |
| `MYSQLUSER` | Database (Alias) | **CONFIGURED** | `${{staging-mysql.MYSQLUSER}}` |
| `MYSQLPASSWORD` | Database (Alias) | **CONFIGURED** | `${{staging-mysql.MYSQLPASSWORD}}` |
| `CLOUDINARY_CLOUD_NAME` | Media | **BLOCKED** | Awaiting manual entry post-rotation |
| `CLOUDINARY_API_KEY` | Media | **BLOCKED** | Awaiting manual entry post-rotation |
| `CLOUDINARY_API_SECRET` | Media | **BLOCKED** | Awaiting manual entry post-rotation |
| `SMTP_HOST` | Email | **BLOCKED** | Awaiting user test sandbox credentials |
| `SMTP_PORT` | Email | **BLOCKED** | Awaiting user test sandbox credentials |
| `SMTP_USER` | Email | **BLOCKED** | Awaiting user test sandbox credentials |
| `SMTP_PASS` | Email | **BLOCKED** | Awaiting user test sandbox credentials |
| `MAIL_FROM_NAME` | Email | **BLOCKED** | Awaiting user test sandbox credentials |
| `MAIL_FROM_ADDRESS` | Email | **BLOCKED** | Awaiting user test sandbox credentials |

---

## 6. Staging Frontend Readiness & Origin Protection

### 6.1 Architectural Analysis of `config.js`
In `frontend/assets/js/config.js` and `frontend/js/config.js`:
```javascript
function resolveApiOrigin() {
  if (window.__API_BASE_URL__) return window.__API_BASE_URL__;
  ...
  // 4. Same-origin cloud deployment
  if (window.location && window.location.origin && window.location.origin.includes('backend-production-84d31806.up.railway.app')) {
    return window.location.origin;
  }
  // 5. Cloud static frontend deployment (e.g. Vercel)
  return PRODUCTION_API_ORIGIN;
}
```

### 6.2 Crucial Finding: Production Traffic Leak Prevention
* **The Risk:** If the frontend is opened directly from a Vercel preview branch, Rule 5 defaults to `PRODUCTION_API_ORIGIN` (`https://backend-production-84d31806.up.railway.app`)! Furthermore, if opened from `https://staging-backend-staging-7fe32b90.up.railway.app`, Rule 4 currently fails because it hardcodes the production domain name!
* **Required Resolution:**
  1. **Option A (Same-Origin Railway Staging — Recommended for Phase 4):**
     Because `backend/src/app.js` statically serves the frontend (`app.use(express.static(frontendPath))`), visiting `https://staging-backend-staging-7fe32b90.up.railway.app` serves the entire UI.
     In `config.js`, updating line 38 from `origin.includes('backend-production-84d31806.up.railway.app')` to `origin.includes('up.railway.app')` guarantees that **any Railway deployment (production or staging) always routes API calls strictly to itself**.
  2. **Option B (Vercel Preview Branch):**
     If testing on Vercel, the preview deployment must inject `window.__API_BASE_URL__ = 'https://staging-backend-staging-7fe32b90.up.railway.app'` to prevent traffic from hitting production.
* **CORS Verification:** `backend/src/app.js` already explicitly permits all `*.vercel.app` origins, localhost, and `FRONTEND_ORIGIN`.

---

## 7. Database Migration Safety & Recovery Plan

### 7.1 Safety Inspection of `migration_phase2_user_management.js`
* **Configuration Coupling:** Uses `src/config/db.js`, which dynamically reads environment variables (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`). Zero hardcoded connection strings exist.
* **Non-Destructive DDL:**
  * Checks `INFORMATION_SCHEMA.COLUMNS` before adding columns.
  * All added columns are nullable, except `onboarding_status ENUM('pending', 'completed') DEFAULT 'completed'`.
  * `CREATE TABLE IF NOT EXISTS` is enforced for `password_setup_tokens`, `email_outbox`, `cloudinary_cleanup_jobs`, and `bulk_import_jobs`.
  * Checks `WHERE username IS NULL OR username = ''` before backfilling usernames.

### 7.2 Staging Backup & Recovery Plan
Because `migration_phase2_user_management.js` does not feature an automatic programmatic down-migration (`down()`), the following recovery safeguards are established:
1. **Pre-Migration Snapshot:**
   * Railway persistent volume `staging-mysql-volume` (`02abd49d`) holds all staging data. A snapshot or mysqldump of `staging-mysql` can be taken prior to migration execution.
2. **Manual Rollback Script (Ready for Execution if Required):**
   ```sql
   -- STAGING ROLLBACK RECOVERY SCRIPT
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

## 8. Application Deployment Readiness (`staging-backend`)

### 8.1 Build & Runtime Specifications
- **Build System:** `RAILPACK` (Standard Node.js 20+ runtime detection).
- **Start Command:** `node server.js` (Configured on `staging-backend`).
- **Healthcheck Path:** `/api/health` (Configured with 120-second timeout).
- **Mounted Storage:** `staging-uploads-volume` (500 MB at `/app/backend/uploads`).
- **Network Region:** `sfo` (Single replica).

### 8.2 Deployment Mechanism (Zero Impact on `main`)
- When approved, deployment will be triggered using:
  ```bash
  railway up --environment staging --service staging-backend
  ```
- This directly uploads the local working tree of branch `fix/advanced-user-management-audit-advisories` (`f0d8695`).
- **Guarantees:**
  - Zero git push to `origin/main`.
  - Zero trigger of Vercel production webhooks.
  - Zero modification of live production deployments.

---

## 9. Cost & Resource Review

Actual live metrics from Railway MCP (`get-service-metrics`) for the active `staging-mysql` container:

| Metric | Verified Live Value (1-Hour Sample) | Estimated Cost Rate |
| :--- | :---: | :---: |
| **CPU Usage** | `0.0017 vCPU` (Avg) | ~$0.034 / month |
| **Memory Usage** | `0.1124 GB` (~115 MB RAM Avg) | ~$0.046 / month |
| **Persistent Storage** | `1.0 GB Total` (Staging MySQL + Uploads) | ~$0.150 / month |
| **Total Staging Cost** | — | **~$0.25 – $0.50 / month** |

* **Billing Verification:** Total verified staging charges accrued to date: **$0.00** (covered under Railway $5.00/month execution credits).
* **Unknown Costs:** None. Storage and container compute are deterministic.

---

## 10. Remaining Blockers Before Application Deployment

| # | Item | Status | Action Required |
| :-: | :--- | :---: | :--- |
| **1** | **Cloudinary Secret Rotation** | **PENDING USER ACTION** | User rotates API Secret in Cloudinary Dashboard and enters keys into Railway `staging-backend` variables. |
| **2** | **SMTP Sandbox Credentials** | **PENDING USER ACTION** | User provides Mailtrap/Ethereal credentials in Railway `staging-backend` variables. |
| **3** | **`config.js` Same-Origin Patch** | **READY TO COMMIT** | Update `resolveApiOrigin()` so `staging-backend-staging-7fe32b90.up.railway.app` routes internally rather than to production. |
| **4** | **Deployment Authorization** | **PENDING USER APPROVAL** | User authorizes running `railway up --environment staging --service staging-backend`. |
| **5** | **Migration Authorization** | **PENDING USER APPROVAL** | User authorizes running the database migration against `staging-mysql`. |

---

## 🛑 Current Status: Execution Stopped

Execution has **STOPPED** in accordance with Rule 11. Staging configuration is complete and hardened. Awaiting user action on Cloudinary/SMTP credentials and approval for staging application deployment.
