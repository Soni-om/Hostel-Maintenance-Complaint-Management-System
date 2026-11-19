# HostelCare — Phase 3.1: Final Git, Rate-Limiting & File-Upload Verification

**Verification Date:** November 19, 2026  
**Auditor Role:** Senior Full-Stack Engineer, Application Security Engineer & QA Automation Lead  
**Audit Mode:** Strictly Read-Only  
**Current Branch:** `fix/advanced-user-management-audit-advisories`  
**Current HEAD Commit:** `f0d8695` (`f0d8695526e613ef0302b955eae8ba42986f8e7d`)  
**Parent Feature Branch Commit:** `9072c8c` (`9072c8c76b04f5e527b0d7fa10d3b3f5efdc7d15`)  
**Base Repository Commit:** `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`  

---

## 1. Git Ancestry & Repository Verification

### 1.1 Branch & HEAD Verification
- **Current Branch:** `fix/advanced-user-management-audit-advisories` (**MATCH**)
- **Current HEAD SHA:** `f0d8695526e613ef0302b955eae8ba42986f8e7d` (**MATCH**)
- **Working Tree Status:** Clean with respect to repository files. An uncommitted editor whitespace artifact (trailing space trim on line 241 of `bulkImportService.js`) was detected in the active IDE buffer; no functional application code changes exist in the working directory.

### 1.2 Ancestry Verification (`git merge-base` & `git rev-list`)
- `git merge-base HEAD 9072c8c` returned `9072c8c76b04f5e527b0d7fa10d3b3f5efdc7d15`, confirming that the parent feature commit is the direct ancestor.
- `git rev-list --count 9072c8c..HEAD` returned exactly `4`, verifying that all Phase 3 commits descend linearly from `9072c8c`:
  1. `96261ea` `fix(security): rate limit password setup endpoints`
  2. `3d2b815` `fix(import): enforce server-side bulk import row limit`
  3. `e07bbd0` `test(security): add advisory regression coverage`
  4. `f0d8695` `docs(audit): record Phase 3 security advisory fixes and integration readiness report`

### 1.3 Main Branch Isolation
- `git rev-parse main` returned `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`.
- `main` has **NOT** been modified, merged into, or checked out.

### 1.4 Secret Scanning
- Full patch inspection via `git log -p 9072c8c..HEAD` verified that zero API keys, passwords, database credentials, or `.env` entries were committed. `.env` remains strictly untracked and excluded via `.gitignore`.

---

## 2. Rate Limiting Security Assessment

### 2.1 Route & Middleware Architecture
The rate limiting layer is centralized in `backend/src/middleware/rateLimitMiddleware.js` utilizing `express-rate-limit` (^7.5.0) and mounted on all public authentication and onboarding mutation endpoints:
1. `GET /api/v1/auth/verify-setup-token` ➔ `verifyTokenLimiter` (30 req / 15 min / IP)
2. `POST /api/v1/auth/setup-password` ➔ `setupPasswordLimiter` (10 req / 15 min / IP)
3. `POST /api/v1/admin/users/:id/resend-invite` ➔ `resendInviteLimiter` (20 req / 15 min / IP)
4. `POST /api/v1/users/:id/resend-invite` ➔ `resendInviteLimiter` (20 req / 15 min / IP)

### 2.2 Reverse-Proxy Configuration (`app.set('trust proxy', 1)`)
In `backend/src/app.js` (line 30), Express is configured with `app.set('trust proxy', 1)`:
- **Behavior Behind Railway Ingress:** Railway's load balancer terminates TLS and appends the client IP as the last entry in `X-Forwarded-For`. Setting `trust proxy` to `1` instructs Express to trust exactly 1 upstream proxy hop.
- **Spoofing Immunity:** If an attacker injects a spoofed header `X-Forwarded-For: 1.1.1.1`, the Railway ingress proxy appends the client's actual connection IP `203.0.113.50`. Because Express only trusts 1 hop, it evaluates `203.0.113.50` as `req.ip` and ignores the preceding spoofed address. Rate limits **cannot** be bypassed by forging `X-Forwarded-For` headers.

### 2.3 Credential & Token Protection in Rate Limiter
- Neither `rateLimitMiddleware.js` nor `express-rate-limit` inspects or logs `req.body.password` or `req.query.token`.
- Custom handler only formats an error response: `{ success: false, code: 'RATE_LIMIT_EXCEEDED', message: ... }`.
- Zero credentials or token values are persisted in memory stores or logged to stdout.

### 2.4 Response Standards & Usability
- Standard IETF headers (`ratelimit-limit`, `ratelimit-remaining`, `ratelimit-reset`) are enabled (`standardHeaders: true, legacyHeaders: false`).
- Default thresholds (30 for verification, 10 for setup, 20 for resend) are sufficiently high to avoid locking out legitimate students or staff on shared university NAT networks while throttling automated token-probing scripts.

---

## 3. Bulk Import & File-Upload Verification

### 3.1 Backend File-Size Enforcement (5 MB)
- In `backend/src/middleware/uploadMiddleware.js`:
  - `SPREADSHEET_MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB`
  - Configured within Multer limits: `limits: { fileSize: SPREADSHEET_MAX_FILE_SIZE, files: 1 }`.
  - Enforced by Multer's stream parser in Node memory storage. If an uploaded payload exceeds 5 MB, Multer rejects the stream before calling the route controller.
- **Finding:** Backend file-size enforcement is **PRESENT AND ACTIVE** on the backend. Frontend file-size checks serve only as UX conveniences; the backend provides defense-in-depth.

### 3.2 Maximum Row Limit Enforcement (1,000 Rows)
- In `backend/src/services/bulkImportService.js`:
  - `DEFAULT_MAX_IMPORT_ROWS = 1000` (configurable via `process.env.BULK_IMPORT_MAX_ROWS`).
  - Evaluated in `parseAndValidateImportFile`:
    ```javascript
    const maxRows = getMaxImportRows();
    const dataRowCount = rawRows.length - 1;
    if (dataRowCount > maxRows) {
      const error = new Error(`Import exceeds maximum allowed limit of ${maxRows.toLocaleString()} data rows...`);
      error.statusCode = 400;
      error.code = 'BULK_IMPORT_LIMIT_EXCEEDED';
      throw error;
    }
    ```
  - Re-evaluated in `executeBulkImport` before creating the audit job or beginning database transactions.
- **Atomicity:** An oversized file (e.g. 1,005 rows) is rejected in its entirety. Zero accounts are created, and zero database queries are executed.

### 3.3 Resource-Bounded Parsing & Security
- **ExcelJS Workbook Parsing:** Macro calculation is disabled (`workbook.calcProperties.fullCalcOnLoad = false`).
- **CSV Parsing:** Custom streaming parser processes lines sequentially with RFC 4180 quote handling and formula injection sanitization (`sanitizeCellFormula`).
- **Malformed File Handling:** Empty files trigger `EMPTY_IMPORT_SPREADSHEET` (HTTP 400). Missing headers or corrupt binary streams are caught and return descriptive HTTP 400 responses (`INVALID_IMPORT_FILE`).

---

## 4. Test Quality & Verification Breakdown

**Total Tests Executed:** 88  
**Total Passed:** 88 (100%)  
**Total Failed:** 0 (0%)  

### 4.1 Suite A: `backend/database/testAdvancedUserManagementSuite.js` (63 Tests)

| Section | Focus | Tests | Dependency Nature | Verdict |
| :--- | :--- | :---: | :--- | :---: |
| **Section 1** | Username validation, slug generation, sequential collision avoidance | T01a–T03 (8) | Real regex, real slug normalization, simulated DB collision checker | **PASS** |
| **Section 2** | Dual login, backward compatibility, enumeration defense, JWT signing | T04–T11 (8) | Real Express middleware stack, real `jsonwebtoken`, bcrypt simulation | **PASS** |
| **Section 3** | SVG avatar generation, initials extraction, role palettes | T12a–T15b (9) | Real SVG XML rendering, RFC 2397 Data URI verification | **PASS** |
| **Section 4** | Profile photo WebP cropping, EXIF stripping, Cloudinary fail-safe | T16–T19 (5) | Real native `sharp` binary processing, real magic-byte buffer inspection | **PASS** |
| **Section 5** | Email template rendering, token verification, SHA-256 matching | T20–T24 (5) | Real HTML template builder, mock DB query for unknown token | **PASS** |
| **Section 6** | Spreadsheet template builder, formula injection sanitization, CSV parsing | T25a–T31 (10) | Real `exceljs` workbook loader, real CSV stream parsing | **PASS** |
| **Section 7** | RBAC route mounts and parameter validation | T32–T34 (5) | Real Express router stack inspection (`adminRoutes`, `userRoutes`, `authRoutes`) | **PASS** |
| **Section 8** | Rate limiting boundary tests, IP isolation, response headers | T35–T39 (5) | Real `express-rate-limit` engine in-memory simulation | **PASS** |
| **Section 9** | Bulk import row limits (empty, 1 row, 1,000 rows, 1,005 rows, XLSX & CSV) | T40–T46 (8) | Real `exceljs` and CSV buffers across exact boundary sizes | **PASS** |

### 4.2 Suite B: `backend/database/testSession24Suite.js` (25 Tests)
- Regression coverage for student complaint lodging, magic bytes, path traversal defenses, staff block-level access rules, complaint state machine transitions, and admin provisioning rules: **25 PASSED (100%)**.

### 4.3 Mocked vs. Real Dependencies Clarification
- **Real:** Sharp image re-encoding, ExcelJS workbook generation/parsing, JWT generation and verification, rate-limit state tracking, formula sanitization, and express-validator pipelines are executed against real binaries and libraries.
- **Mocked / Isolated:** MySQL network connections are caught or mocked in unit tests where no live database server is reachable on `127.0.0.1:3306`. Cloudinary uploads and SMTP transmissions are strictly simulated; live provider credentials are intentionally not tested in local unit harnesses.

---

## 5. Verification Matrix

| Verification Criterion | Expected | Verified Actual | Status |
| :--- | :--- | :--- | :---: |
| **Current Branch** | `fix/advanced-user-management-audit-advisories` | `fix/advanced-user-management-audit-advisories` | **PASS** |
| **HEAD Commit** | `f0d8695` | `f0d8695526e613ef0302b955eae8ba42986f8e7d` | **PASS** |
| **Parent Commit** | `9072c8c` | `9072c8c76b04f5e527b0d7fa10d3b3f5efdc7d15` | **PASS** |
| **Main Branch Unaltered** | `d8fd331` | `d8fd33186052723a0b98c678bfb67f7da5ae2ba1` | **PASS** |
| **Secret Scan (Git)** | 0 credentials committed | 0 credentials found | **PASS** |
| **Rate Limiter on Setup Token** | Active on `/verify-setup-token` | 30 requests / 15 min / IP | **PASS** |
| **Rate Limiter on Setup Submit** | Active on `/setup-password` | 10 requests / 15 min / IP | **PASS** |
| **Rate Limiter on Resend Invite** | Active on `/users/:id/resend-invite` | 20 requests / 15 min / IP | **PASS** |
| **Proxy Spoofing Defense** | `app.set('trust proxy', 1)` | 1-hop trusted upstream proxy | **PASS** |
| **Backend File-Size Cap** | 5 MB Multer limit | `limits: { fileSize: 5242880 }` | **PASS** |
| **Backend Max Row Cap** | 1,000 data rows | Enforced in parser and execute service | **PASS** |
| **Oversized Batch Rejection** | HTTP 400 before DB transaction | `BULK_IMPORT_LIMIT_EXCEEDED` thrown pre-tx | **PASS** |
| **Automated Tests** | 88 tests passing | 88 passed, 0 failed | **PASS** |

---

## 6. Remaining Blockers Before Staging Integration

All code modifications and security advisories are verified. The only remaining operational prerequisites before staging deployment are:

1. **Database Migration Execution:**
   - Execute `node backend/database/migrations/migration_phase2_user_management.js` against the staging database to apply schema changes (`username`, `profile_image_*`, `onboarding_status`, and the 4 outbox tables).
2. **Staging Environment Variables:**
   - Set staging Cloudinary credentials (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`).
   - Set staging SMTP credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM_NAME`, `MAIL_FROM_ADDRESS`).
   - Set `FRONTEND_ORIGIN` to the staging frontend URL.
3. **Outbox Polling Worker:**
   - Establish a cron or background interval to process `email_outbox` and `cloudinary_cleanup_jobs`.

---

## 7. Conclusion

Phase 3 is **100% VERIFIED AND READY** for isolated staging integration and review.
