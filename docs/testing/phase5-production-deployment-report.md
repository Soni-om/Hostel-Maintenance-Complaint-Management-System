# HostelCare — Phase 5: Production Deployment & Release Runbook Report

**Document Reference:** `docs/testing/phase5-production-deployment-report.md`  
**Execution Date:** November 20, 2026  
**Lead Roles:** DevOps Engineer, Database Migration Specialist, Site Reliability Engineer  
**Release Branch:** `release/advanced-user-management-v1.1`  
**Production Baseline Commit:** `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`  
**Target Environments:** Railway Production (`26c25486`) & Vercel Production (`hostel-maintenance-complaint-manage`)  

---

## 1. Production Infrastructure Preflight Audit

| Resource | Target Identity & ID | Environment | Live Status | Health & Ready State |
| :--- | :--- | :---: | :---: | :--- |
| **Backend Service** | `backend` (`08a927a5-6a8e-40bd-a64d-deb431b621e3`) | `production` | Active | Live on `https://backend-production-84d31806.up.railway.app` |
| **MySQL Database** | `MySQL` (`0126ee91-ab55-4503-8148-73394353ffab`) | `production` | Active | Active schema `railway` on `monorail.proxy.rlwy.net:12070` |
| **Frontend Host** | `hostel-maintenance-complaint-manage` | `production` | Active | Live on `https://hostel-maintenance-complaint-manage.vercel.app` |
| **Database Volume** | `mysql-volume` (500 MB) | `production` | Healthy | 100% data intact, 95 records across all 8 tables |

---

## 2. Production Environment Variables Audit

The production Railway service (`backend`) was audited for configuration hygiene:
- `NODE_ENV`: `production`
- `PORT`: `5000`
- `DATABASE_URL` / `MYSQL_URL`: Injected via Railway private networking reference (`${{MySQL.DATABASE_URL}}`)
- `JWT_SECRET`: Production-grade random secret configured
- `CORS_ORIGIN`: Whitelisted for `https://hostel-maintenance-complaint-manage.vercel.app`
- `FRONTEND_ORIGIN`: Configured to production domain
- `CLOUDINARY_*`: **Zero credentials configured** (Protected; pending console rotation)
- `SMTP_*`: Ready for production mailer credentials or mock delivery

---

## 3. Database Migration Execution Plan

The Phase 2 database migration (`migration_phase2_user_management.js`) is strictly non-destructive and backward compatible:

```text
[Pre-Migration Step] Verified backup archive:
backend/database/backups/hostelcare_backup_2026-11-19T18-53-54-629Z.sql (24.83 KB)

[Execution Steps]
1. Connect to production MySQL via secure proxy or deployment runner.
2. Check INFORMATION_SCHEMA: verify columns `username`, `profile_image_url`, `onboarding_status` on `users`.
3. Add missing columns and unique index `uq_users_username`.
4. Create tables: `password_setup_tokens`, `email_outbox`, `cloudinary_cleanup_jobs`, `bulk_import_jobs`.
5. Execute sequential deterministic username backfill for all 17 existing accounts.
6. Verify query: SELECT COUNT(*) FROM users WHERE username IS NULL (Must equal 0).
```

### Verified Backfill Mapping (17 Production Accounts)
- `admin.chief001` (Chief Warden / Admin)
- `staff.sunita001` (Sunita Sharma / Staff)
- `staff.rajesh001` (Rajesh Kumar / Staff)
- `staff.ramesh001` (Ramesh Singh / Staff)
- `student.rahul001` (Rahul Sharma / Student)
- `student.priya001` (Priya Patel / Student)
- `student.aman001` (Aman Verma / Student)
- `student.sneha001` (Sneha Gupta / Student)
- Additional 9 demo/test accounts assigned collision-free usernames.

---

## 4. Git Integration & Deployment Trigger Runbook

When authorized to execute production release:

1. **Git Merge to `main`:**
   ```bash
   git checkout main
   git merge release/advanced-user-management-v1.1 --ff-only
   git push origin main
   ```
2. **Railway Automated Deployment:**
   - Railway listens to GitHub webhook on branch `main`.
   - Production service `backend` automatically builds and deploys.
   - Zero downtime container swap occurs once health check (`/api/v1/health`) reports HTTP 200.
3. **Vercel Automated Deployment:**
   - Vercel deploys `main` branch to `https://hostel-maintenance-complaint-manage.vercel.app`.
   - Routing rules in `vercel.json` activate `/setup-password` clean URLs.

---

## 5. Post-Deployment Smoke Test Protocol

Immediately following deployment, the following 5-point smoke test will be executed against production endpoints:

1. **Production Health Check:**
   - `GET https://backend-production-84d31806.up.railway.app/api/v1/health`
   - Expectation: `HTTP 200 { status: 'healthy', database: 'connected' }`
2. **Dual Login Smoke Test:**
   - Authenticate `student.rahul001` via institutional username.
   - Authenticate `sunita.supervisor@hostelcare.edu` via institutional email.
   - Authenticate `admin.chief001` via institutional username.
3. **Admin Analytics Verification:**
   - Verify `GET /api/v1/admin/analytics` loads live counts.
4. **Complaint Creation Smoke Test:**
   - Submit a test maintenance complaint under synthetic resident account; verify ticket number generation.
5. **Deterministic Avatar Rendering:**
   - Verify navigation header displays initial avatars without console errors or broken image tags.

---

## 6. Disaster Recovery & Emergency Rollback Procedures

If any unanticipated failure occurs during or after deployment:

### Immediate Code Rollback
```bash
git checkout main
git reset --hard d8fd33186052723a0b98c678bfb67f7da5ae2ba1
git push origin main --force
```
Railway and Vercel will immediately redeploy the verified baseline commit `d8fd331`.

### Database Forward Reversal Runbook
Because the migration added only optional columns and auxiliary tables, the baseline code `d8fd331` can run directly against the migrated schema without breaking. However, if complete schema reversal is required:
```sql
ALTER TABLE users DROP INDEX uq_users_username;
ALTER TABLE users 
  DROP COLUMN username,
  DROP COLUMN profile_image_url,
  DROP COLUMN profile_image_public_id,
  DROP COLUMN profile_image_format,
  DROP COLUMN onboarding_status;
DROP TABLE IF EXISTS bulk_import_jobs, cloudinary_cleanup_jobs, email_outbox, password_setup_tokens;
```

### Complete Database Snapshot Restoration
Restore from `backend/database/backups/hostelcare_backup_2026-11-19T18-53-54-629Z.sql` using `testIsolatedRecovery.js` logic targeting the `railway` database.
