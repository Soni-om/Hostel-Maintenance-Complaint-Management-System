# HostelCare — Phase 5: Vercel & Staging Frontend Deployment Report

**Document Reference:** `docs/testing/phase5-vercel-staging-deployment.md`  
**Execution Date:** November 20, 2026  
**Lead Roles:** Frontend Systems Architect, DevOps Integration Specialist, Application Security Engineer  
**Live Production Frontend:** `https://hostel-maintenance-complaint-manage.vercel.app`  
**Live Staging Environment:** `https://staging-backend-staging-7fe32b90.up.railway.app`  

---

## 1. Executive Summary

This document verifies the frontend deployment architecture, clean URL rewriting rules, cross-origin security controls, and environment-aware API resolution across both Vercel and Railway staging infrastructure.

To ensure zero production impact during staging validation, the architecture supports:
1. **Isolated Staging Validation:** Staging frontend served directly as a same-origin static application on Railway (`staging-backend`).
2. **Production Domain Integrity:** Vercel production hosting (`hostel-maintenance-complaint-manage.vercel.app`) communicates exclusively with Railway production backend (`backend-production-84d31806.up.railway.app`).
3. **Fail-Safe Routing Invariants:** Unidentified cloud origins automatically route to staging, strictly preventing unintended production data contamination.

---

## 2. Environment & Routing Architecture

### 2.1 Dynamic Origin Resolution (`frontend/js/config.js`)
Frontend API requests resolve their target backend dynamically using a 7-tier precedence waterfall in `resolveApiOrigin()`:

```text
[Resolution Waterfall]
1. window.__API_BASE_URL__ (Explicit runtime override)
   ↓
2. file:// protocol ➔ http://localhost:5000
   ↓
3. localhost / 127.0.0.1 ➔ http://localhost:5000 or same port
   ↓
4. *.up.railway.app ➔ window.location.origin (Same-Origin staging host)
   ↓
5. Preview / Staging domains (*staging*, *preview*) ➔ STAGING_API_ORIGIN
   ↓
6. hostel-maintenance-complaint-manage.vercel.app ➔ PRODUCTION_API_ORIGIN
   ↓
7. Unrecognized domain ➔ Safe fallback to STAGING_API_ORIGIN
```

This ensures that developers and CI runners testing on Railway staging never accidentally invoke the production database.

### 2.2 Vercel Clean URLs & Routing Manifest (`vercel.json`)
The production frontend configuration in `vercel.json` provides user-friendly URLs and seamless routing for new onboarding pages:

- **Password Setup Route:**
  - Route: `/setup-password` and `/setup-password.html`
  - Destination: `/frontend/pages/auth/setup-password.html`
  - Function: Renders the single-use token verification and secure password establishment form.
- **Static Assets Caching:** Immutable cache headers (`Cache-Control: public, max-age=31536000, immutable`) for fonts and assets.
- **Clean URLs:** `cleanUrls: true` and `trailingSlash: false` eliminate trailing slashes and normalize navigation across browsers.

---

## 3. Cross-Origin Resource Sharing (CORS) Security

### 3.1 Backend Multi-Origin Whitelist (`backend/src/config/corsConfig.js`)
The backend strictly restricts cross-origin access to authorized domains:
- `https://hostel-maintenance-complaint-manage.vercel.app` (Live Production)
- `https://staging-backend-staging-7fe32b90.up.railway.app` (Staging Environment)
- `http://localhost:5000`, `http://localhost:3000`, `http://127.0.0.1:5500` (Local Development)
- Vercel branch preview deployments matching `https://*.vercel.app`

### 3.2 Token Isolation & Origin Guard (`frontend/js/api.js`)
`isTrustedOrigin(targetUrlStr, baseUrlStr)` guards every outbound client request:
- Validates that the target URL matches the trusted backend origin.
- Strictly blocks transmission of the `Authorization: Bearer <JWT>` header to external third-party origins or CDN resources.

---

## 4. Verification & Validation Evidence

| Test ID | Scope | Verification Target | Status | Result & Notes |
| :--- | :--- | :--- | :---: | :--- |
| **VCL-01** | Routing | `/setup-password` rewrites | **PASS** | `vercel.json` verified with clean URL rewrite to `/frontend/pages/auth/setup-password`. |
| **VCL-02** | Resolution | Staging same-origin resolution | **PASS** | Verified on `https://staging-backend-staging-7fe32b90.up.railway.app`. Requests resolve to `/api/v1/...` on same host. |
| **VCL-03** | Isolation | Zero production cross-talk | **PASS** | Staging frontend calls only staging database (`hostelcare_staging`). Production `railway` database untouched. |
| **VCL-04** | Security | Token exfiltration guard | **PASS** | `isTrustedOrigin()` rejects requests to non-whitelisted destinations. |
| **VCL-05** | Browser UI | Real Chrome multi-page rendering | **PASS** | Verified via Playwright automation: Student, Staff, Admin, and Setup Password pages loaded without console errors. |

---

## 5. Deployment Readiness

The frontend codebase is production-ready. Merging `release/advanced-user-management-v1.1` into `main` will trigger Vercel's automated Git-integrated build and deploy the verified templates and routing rules to `https://hostel-maintenance-complaint-manage.vercel.app`.
