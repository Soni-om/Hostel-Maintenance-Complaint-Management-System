# HostelCare — Phase 4: Staging Frontend Deployment Report

**Document Reference:** `docs/testing/phase4-staging-frontend-deployment.md`  
**Execution Date:** November 19, 2026  
**Auditor & Release Lead:** Senior Full-Stack Engineer & DevOps Lead  
**Staging Frontend Targets:**
1. **Primary Staging Deployment (Same-Origin Railway):** `https://staging-backend-staging-7fe32b90.up.railway.app`
2. **Preview Branch Deployment (Vercel):** `release/advanced-user-management-v1.1` branch on GitHub

---

## 1. Frontend Routing & Multi-Environment Protection

In `frontend/assets/js/config.js` and `frontend/js/config.js`, `resolveApiOrigin()` was hardened:
- **Same-Origin Railway Rule:** `window.location.origin.includes('up.railway.app')` dynamically binds API calls to `window.location.origin`. Staging Railway frontend automatically uses `https://staging-backend-staging-7fe32b90.up.railway.app`.
- **Staging / Preview Hostname Rule:** Hostnames containing `staging` or `preview` automatically route to `STAGING_API_ORIGIN`.
- **Production Domain Protection:** Only the exact production domain `hostel-maintenance-complaint-manage.vercel.app` routes to `PRODUCTION_API_ORIGIN`.
- **Zero Accidental Fallback:** Unknown origins fail safe to `STAGING_API_ORIGIN`, preventing any unauthorized external origin from submitting data to production.

---

## 2. Live Endpoint Probing & Route Verification

| Path | Primary Target | HTTP Status | Content-Type | Status |
| :--- | :--- | :---: | :---: | :---: |
| `/` | Landing page | 200 OK | `text/html; charset=UTF-8` | **PASS** |
| `/pages/auth/login.html` | Authentication Portal | 200 OK | `text/html; charset=UTF-8` | **PASS** |
| `/pages/auth/setup-password.html` | Activation & Password Setup | 200 OK | `text/html; charset=UTF-8` | **PASS** |
| `/pages/student/dashboard.html` | Student Resident Console | 200 OK | `text/html; charset=UTF-8` | **PASS** |
| `/pages/staff/dashboard.html` | Maintenance Staff Console | 200 OK | `text/html; charset=UTF-8` | **PASS** |
| `/pages/admin/dashboard.html` | Administration Governance | 200 OK | `text/html; charset=UTF-8` | **PASS** |
| `/api/health` | Backend Liveness | 200 OK | `application/json` | **PASS** |
| `/api/health/db` | Staging DB Connectivity | 200 OK | `application/json` | **PASS** |

`GET /api/health/db` response:
```json
{"success":true,"database":{"status":"connected","latencyMs":4,"targetDatabase":"hostelcare_staging"},"timestamp":"2026-11-19T18:05:46.634Z"}
```
All staging frontend routes and backend APIs are verified active and isolated.
