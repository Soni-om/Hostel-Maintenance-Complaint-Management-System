# HostelCare — Phase 4: Staging Infrastructure Provisioning Report

**Document Reference:** `docs/testing/phase4-staging-infrastructure-provisioning-report.md`  
**Execution Date:** November 19, 2026  
**Auditor & DevOps Lead:** Senior DevOps Engineer, Database Migration Specialist & Application Security Lead  
**Task Phase:** Phase 4 — Staging Infrastructure Provisioning Only (Strictly Zero Deployment / Zero Migrations)  
**Execution Status:** **INFRASTRUCTURE PROVISIONED & STOPPED FOR REVIEW**

---

## 1. Executive Summary

Per your explicit instructions, an isolated **Railway Staging Environment** has been provisioned. 

All strict safety conditions were adhered to:
1. **Completely Separate Staging Environment:** Created environment `staging` (`4f705305-fff9-4e24-971d-eaea29ebec2a`) within Railway project `hostelcare`.
2. **Dedicated Staging MySQL Database:** Created `staging-mysql` (`f1126d41-2db5-49d2-90f3-2fdb842048b5`) running container image `mysql:8` attached to dedicated volume `staging-mysql-volume` (500 MB).
3. **Dedicated Staging Backend Service:** Created `staging-backend` (`fe4c27cc-ca7d-4457-9e9a-7d5acb706be5`) attached to dedicated volume `staging-uploads-volume` (500 MB) with public domain `https://staging-backend-staging-7fe32b90.up.railway.app`.
4. **Complete Production Isolation:** The production environment (`26c25486-7cbb-4439-828e-25328b8e599a`), production MySQL database (`0126ee91-ab55-4503-8148-73394353ffab`), and production backend (`08a927a5-6a8e-40bd-a64d-deb431b621e3`) remain **100% untouched and active**.
5. **Zero Deployment / Zero Migrations:** Staging backend currently has zero application code deployed (`[—]`). Zero database migrations or writes have been executed.
6. **Main Branch Protected:** Local branch remains `fix/advanced-user-management-audit-advisories` at verified HEAD `f0d8695526e613ef0302b955eae8ba42986f8e7d`. No git push or merge to `main` has occurred.

---

## 2. Infrastructure Comparison: Production vs. Staging

| Attribute | Production Environment (Untouched) | Staging Environment (Provisioned) |
| :--- | :--- | :--- |
| **Railway Environment** | `production` (`26c25486-7cbb-4439-828e-25328b8e599a`) | `staging` (`4f705305-fff9-4e24-971d-eaea29ebec2a`) |
| **Backend Service** | `backend` (`08a927a5-6a8e-40bd-a64d-deb431b621e3`) | `staging-backend` (`fe4c27cc-ca7d-4457-9e9a-7d5acb706be5`) |
| **Backend Public URL** | `https://backend-production-84d31806.up.railway.app` | `https://staging-backend-staging-7fe32b90.up.railway.app` |
| **Backend Code Status**| Online (`44fcb495`) | **Empty Service (Zero Code Deployed)** |
| **MySQL Database** | `MySQL` (`0126ee91-ab55-4503-8148-73394353ffab`) | `staging-mysql` (`f1126d41-2db5-49d2-90f3-2fdb842048b5`) |
| **Database Container** | `mysql:8` | `mysql:8` |
| **Database Name** | `railway` | `hostelcare_staging` |
| **Database Volume** | `mysql-volume` (`34dc43dd-dc29-4769-a1db-638428822391`) | `staging-mysql-volume` (`02abd49d-0150-4ab3-abc5-55a4a018d85b`) |
| **Uploads Volume** | `uploads-volume` (`68a07fca-87d2-473c-83a8-96271f7a20e5`) | `staging-uploads-volume` (`5a7b3ad4-e4ee-427f-8884-ab27e0b70c90`) |
| **Database Network** | `mysql.railway.internal` (Production Private VPC) | `staging-mysql.railway.internal` (Staging Private VPC) |

---

## 3. Database Isolation Proof

The staging MySQL database is completely isolated from the production database at all layers:
1. **Network Layer Isolation:**
   - Production connects internally to `MySQL` via production VPC hostname `mysql.railway.internal`.
   - Staging connects internally to `staging-mysql` via staging VPC hostname `staging-mysql.railway.internal`.
   - Neither database can resolve or query the other's internal private endpoints.
2. **Storage Layer Isolation:**
   - Production database files reside on `mysql-volume` (ID: `34dc43dd`).
   - Staging database files reside on `staging-mysql-volume` (ID: `02abd49d`).
   - Disk storage is strictly separated on independent virtual block devices.
3. **Database Schema Isolation:**
   - Production database name: `railway`.
   - Staging database name: `hostelcare_staging`.
   - Zero production data has been copied, cloned, or linked to staging.

---

## 4. Staging Backend Service Configuration

### 4.1 Staging Backend Service Details
- **Service Name:** `staging-backend`
- **Service ID:** `fe4c27cc-ca7d-4457-9e9a-7d5acb706be5`
- **Assigned Region:** `sfo` (1 replica)
- **Assigned Public URL:** `https://staging-backend-staging-7fe32b90.up.railway.app`
- **Mounted Volume:** `staging-uploads-volume` (500 MB mounted at `/app/backend/uploads`)
- **Pre-configured Internal Reference Variables:**
  - `DB_HOST`: `${{staging-mysql.RAILWAY_PRIVATE_DOMAIN}}`
  - `DB_PORT`: `${{staging-mysql.MYSQLPORT}}`
  - `DB_NAME`: `${{staging-mysql.MYSQLDATABASE}}`
  - `DB_USER`: `${{staging-mysql.MYSQLUSER}}`
  - `DB_PASSWORD`: `${{staging-mysql.MYSQLPASSWORD}}`
  - `NODE_ENV`: `staging`
  - `PORT`: `5000`
  - `UPLOAD_DIR`: `/app/backend/uploads`

---

## 5. Deployment Source Branch & Deployment Strategy

### 5.1 Source Branch to Deploy
- **Branch:** `fix/advanced-user-management-audit-advisories`
- **Verified Commit SHA:** `f0d8695526e613ef0302b955eae8ba42986f8e7d`
- **Status:** Staged locally; production branch `main` remains untouched.

### 5.2 Recommended Deployment Strategy (CLI Package Upload)
- **Mechanism:** Deploy directly from the local verified working copy to the Railway staging environment using Railway CLI:
  ```bash
  railway up --environment staging --service staging-backend
  ```
- **Why this Strategy is Safest:**
  - Guarantees zero code is pushed to GitHub remote `origin/main`.
  - Prevents triggering Vercel production webhooks or Railway production automatic deployments.
  - Deploys the exact byte-level code that passed all 88 audit test suites.

---

## 6. Expected Resource Usage & Cost Analysis

Railway operates on a resource-metered model (billed per second of vCPU and memory consumed).

### Estimated Usage for Staging Services:
| Component | Allocated RAM | Allocated vCPU | Storage Volume | Monthly Estimated Cost |
| :--- | :---: | :---: | :---: | :---: |
| **`staging-mysql`** | ~80 – 120 MB | ~0.05 vCPU | 500 MB (`staging-mysql-volume`) | ~$0.20 – $0.35 / month |
| **`staging-backend`** | ~60 – 100 MB | ~0.02 vCPU | 500 MB (`staging-uploads-volume`) | ~$0.15 – $0.25 / month |
| **Persistent Storage** | — | — | 1.0 GB total | ~$0.15 / month |
| **Total Estimated Cost** | — | — | — | **~$0.50 – $0.75 / month** |

* **Subscription Cost Impact:** Free-tier accounts on Railway receive $5.00/month in free execution credits. The combined staging resource footprint uses **< 15% of the standard credit allowance**. No plan upgrades or subscription tier changes are required.

---

## 7. Required Staging Environment Variables (Names Only)

Before application deployment, the following remaining environment variables must be populated for `staging-backend`:

### A. Core Authentication & Origins
- `JWT_SECRET`: Dedicated secret for signing staging tokens (distinct from production).
- `FRONTEND_ORIGIN`: URL of the staging frontend (e.g. Vercel staging preview URL or localhost) so that password setup activation links direct testers to staging.

### B. Third-Party Integrations (Testing Accounts)
- `CLOUDINARY_CLOUD_NAME`: Dedicated test/staging Cloudinary cloud name.
- `CLOUDINARY_API_KEY`: Staging Cloudinary API Key.
- `CLOUDINARY_API_SECRET`: Staging Cloudinary API Secret.
- `SMTP_HOST`: Sandbox SMTP server (e.g., `smtp.mailtrap.io` or Ethereal).
- `SMTP_PORT`: Sandbox SMTP port (`587` or `2525`).
- `SMTP_USER`: Sandbox SMTP username.
- `SMTP_PASS`: Sandbox SMTP password.
- `MAIL_FROM_NAME`: Outbound sender name (e.g., `HostelCare Staging`).
- `MAIL_FROM_ADDRESS`: Outbound sender address (e.g., `staging@hostelcare.internal`).

### C. Operational Tunables (Optional)
- `BULK_IMPORT_MAX_ROWS`: Default is `1000`. Can be set to `50` for boundary validation.

---

## 8. Remaining Approvals Required Before Deployment

To maintain strict change control, execution has **STOPPED**. 

The following sequential steps require your explicit authorization before proceeding:

1. **Approval of Infrastructure Topology:** Confirm that the provisioned staging environment (`staging-mysql` and `staging-backend`) meets your isolation standards.
2. **Environment Variables Provisioning:** Provide or authorize setting the test staging credentials (`JWT_SECRET`, `FRONTEND_ORIGIN`, and sandbox Cloudinary/SMTP credentials).
3. **Application Code Deployment:** Authorize CLI deployment of branch `fix/advanced-user-management-audit-advisories` (`f0d8695`) to `staging-backend`.
4. **Database Migration Execution:** Authorize running `migration_phase2_user_management.js` strictly against `staging-mysql`.
5. **Execution of 13-Point Synthetic Test Plan:** Authorize staging smoke testing.

---

## 9. Current Status

🛑 **EXECUTION STOPPED.** Staging infrastructure is provisioned and ready. Awaiting user review and approval before proceeding with application code deployment.
