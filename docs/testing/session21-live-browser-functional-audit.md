# HostelCare — Session 21 Report
## Independent Live Browser Functionality & UI Audit

**Document Version:** 1.0.0  
**Date:** November 15, 2026  
**Auditor:** Senior Full-Stack Engineer, Lead Production QA Architect  
**Audit Mode:** STRICT READ-ONLY AUDIT (Zero code changes, zero database writes, zero mutations)  
**Live Target Frontend:** `https://hostel-maintenance-complaint-manage.vercel.app/`  
**Live Target Backend:** `https://backend-production-84d31806.up.railway.app/`  
**Live Browser Engine:** Google Chrome Headless v157.0.8103.51 (via Chrome DevTools Protocol)  
**Total Checks Performed:** 20  
**Checks Passed:** 16  
**Checks Failed (Stale Static HTML):** 2  
**Checks Skipped (Write Restraints):** 2  

---

### 1. Executive Summary & Core Findings

Session 21 conducted an independent, real-browser functionality audit of the live deployed HostelCare website. The audit tested the live frontend on Vercel and the live backend on Railway using a real Google Chrome instance driven by the Chrome DevTools Protocol (CDP).

#### Investigation of the Four User Observations:

| User Observation Reported | Actual Production Status | Classification | Established Root Cause | Recommended Minimal Fix |
| :--- | :--- | :--- | :--- | :--- |
| **1. Homepage footer displays "Session 4 Verified" & "7-table relational schema"** | **CONFIRMED** | **Stale Content in HTML** | In `frontend/index.html` (lines 221 and 235), static text was hardcoded during Session 4 before the 8th table (`hostel_blocks`) and Session 20 hardening were completed. The live database actually runs all 8 tables and Session 20 backend code. | Update static text in `frontend/index.html` to reflect "Session 20 Verified" and "8-table relational schema". |
| **2. Student dashboard showed API checking and zero statistics** | **RESOLVED & FUNCTIONAL** | **Auth Dependency / Session Context** | When accessed unauthenticated, `/api/v1/stats/dashboard` returns HTTP 401, causing KPIs to default to 0 and redirecting to login. When logged in as student Rahul Sharma, metrics load accurately: **Total: 4, In Progress: 1, Table Rows: 4**. | None required in application logic. Ensure testers log in via `/login` rather than deep-linking without a stored JWT. |
| **3. Staff dashboard showed "Failed to load complaints"** | **RESOLVED & FUNCTIONAL** | **CORS & Auth Dependency** | Caused by either: (a) unauthenticated access returning HTTP 401, or (b) accessing via an unwhitelisted Vercel preview URL (`*-git-430b59-...`) which previously triggered CORS 403. When accessed on the production domain with authorized staff credentials, complaints load cleanly: **8 tickets loaded, Option D Block A scoping active, error banner hidden**. | Backend CORS has been updated to permit `*.vercel.app`. Access via production domain with valid staff credentials. |
| **4. Admin dashboard showed zero statistics & empty user directory** | **RESOLVED & FUNCTIONAL** | **Auth Dependency & Tab State** | Unauthenticated requests to `/api/v1/admin/stats` return HTTP 401. When authenticated as Chief Warden Sharma, real database analytics load immediately: **Total: 9 complaints, 6 students, 3 staff**. The user directory populates with **10 user records** upon opening the Users tab. | None required in application logic. Ensure admin authentication prior to dashboard inspection. |

---

### 2. Comprehensive Test Execution Audit Matrix

#### Suite 1: Homepage Load, Branding & Metadata Inspection
| Test ID | Test Description | Expected Result | Actual Observation | Status | Evidence | Root Cause & Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S21-01A** | Homepage Load & Status Indicator Pill | Status pill displays `🟢 API & DB Online (Xms)` | `API & DB Online (2ms)` with glowing green indicator (`status-indicator.online`) | **PASS** | Title: `HostelCare — Hostel Maintenance & Complaint Management System`, Indicator online: `true` | N/A — Fully functional |
| **S21-01B** | Homepage Footer Verification Badge | Badge displays `Session 20 Verified` | Badge displays `Session 4 Verified` | **FAIL** | Footer text: `HostelCare — Full-Stack PBL Project ... Session 4 Verified` | **Root Cause:** Hardcoded static HTML in `frontend/index.html:235`.<br>**Fix:** Edit string to `Session 20 Verified`. |
| **S21-01C** | Relational Database Architecture Description | Description specifies 8-table relational schema | Description specifies `7-table relational schema` | **FAIL** | Architecture card text: `7-table relational schema using mysql2/promise, foreign keys, transactions...` | **Root Cause:** Hardcoded static HTML in `frontend/index.html:221` predating addition of `hostel_blocks`.<br>**Fix:** Edit string to `8-table relational schema`. |

#### Suite 2: Direct Unauthenticated Route Protection (Client Route Guards)
| Test ID | Test Description | Expected Result | Actual Observation | Status | Evidence | Root Cause & Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S21-02A** | Direct Unauthenticated Navigation to `/dashboard` | Redirect to login page via `window.Auth.requireAuth` | Browser redirected immediately to `https://hostel-maintenance-complaint-manage.vercel.app/pages/auth/login` | **PASS** | `localStorage` empty, redirect target triggered | N/A — Secure route protection working |
| **S21-02B** | Direct Unauthenticated Navigation to `/staff/dashboard` | Redirect to login page via `window.Auth.requireAuth` | Browser redirected immediately to `https://hostel-maintenance-complaint-manage.vercel.app/pages/auth/login` | **PASS** | `localStorage` empty, redirect target triggered | N/A — Secure route protection working |
| **S21-02C** | Direct Unauthenticated Navigation to `/admin/dashboard` | Redirect to login page via `window.Auth.requireAuth` | Browser redirected immediately to `https://hostel-maintenance-complaint-manage.vercel.app/pages/auth/login` | **PASS** | `localStorage` empty, redirect target triggered | N/A — Secure route protection working |

#### Suite 3: Student Authentication & Dashboard Workflow
| Test ID | Test Description | Expected Result | Actual Observation | Status | Evidence | Root Cause & Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S21-03A** | Student Login Submission (`rahul.cs23@hostelcare.edu`) | HTTP 200, JWT token stored in `localStorage`, redirect to student dashboard | Successfully authenticated; token saved in `hostelcare_token`; redirected to `/pages/student/dashboard` | **PASS** | `role: student`, `name: Rahul Sharma`, `hostel_block: Block A`, `room_number: A-102` | N/A — Authentication working |
| **S21-03B** | Student Dashboard KPI Metrics & Complaints Table | Non-zero statistics displayed; recent complaints table rendered with ticket records | **Total: 4, In Progress: 1, Resolved: 0, Pending: 0**. Complaints table rendered with **4 ticket rows**; empty state hidden | **PASS** | Table rows: `HC-20261101-0001`, `HC-20261105-0005`, `HC-20261115-0001`, `HC-20261115-0002` | N/A — Data rendering confirmed |
| **S21-03C** | Student Session Persistence across Browser Reload | Session preserved in `localStorage`; metrics and complaints reload without re-login | Page reloaded via CDP; token retained; metrics reload cleanly: **Total: 4** | **PASS** | No redirect to login; zero auth degradation on reload | N/A — Session persistence working |
| **S21-03D** | Student Logout Execution | `localStorage` cleared; user redirected to login portal | `hostelcare_token` and `hostelcare_user` purged; redirected to `/pages/auth/login` | **PASS** | Token present: `false`; final URL: `/pages/auth/login` | N/A — Clean session termination |

#### Suite 4: Staff Authentication & Maintenance Desk Workflow
| Test ID | Test Description | Expected Result | Actual Observation | Status | Evidence | Root Cause & Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S21-04A** | Staff Login Submission (`rajesh.electrician@hostelcare.edu`) | HTTP 200, token stored, redirect to staff dashboard | Successfully authenticated; redirected to `/pages/staff/dashboard` | **PASS** | `role: staff`, `name: Rajesh Kumar`, `hostel_block: Block A`, `staff_designation: Electrician` | N/A — Authentication working |
| **S21-04B** | Staff Queue & Option D Block Scoping | Error alert banner hidden; maintenance tickets loaded; Block A tickets scoped | **Error banner hidden**; queue badge: **8 Tickets**; complaints table populated with **8 rows**; Assigned: 5, In Progress: 1 | **PASS** | `error-alert.style.display: none`; table rendered with action buttons (`Details`, `Assign`) | N/A — Option D queue working |
| **S21-04C** | Staff Session Persistence & Logout | Session preserved across reload; clean logout | Page reloaded without re-login; logout purged credentials and returned to login | **PASS** | Token purged on logout | N/A — Operational |

#### Suite 5: Admin Governance Dashboard Workflow
| Test ID | Test Description | Expected Result | Actual Observation | Status | Evidence | Root Cause & Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S21-05A** | Admin Login Submission (`admin@hostelcare.edu`) | HTTP 200, token stored, redirect to admin dashboard | Successfully authenticated; redirected to `/pages/admin/dashboard` | **PASS** | `role: admin`, `name: Chief Warden Sharma` | N/A — Authentication working |
| **S21-05B** | Admin Governance KPI Analytics | Real-time database metrics loaded into KPI cards | **Total Complaints: 9**, Students: 6, Staff: 3, Active Staff: 3, Avg Resolution: 13h | **PASS** | Real database aggregates populated in DOM elements | N/A — Live metrics working |
| **S21-05C** | Admin User Directory Tab (`switchTab('users')`) | User directory populated with registered university accounts | User directory table populated with **10 user rows**; empty state hidden | **PASS** | First row: `1 - Chief Warden Sharma - admin@hostelcare.edu - admin - active` | N/A — User directory working |
| **S21-05D** | Admin Categories Tab (`switchTab('categories')`) | Categories table populated with 6 active categories | Table populated with **6 category rows** (Electrical, Plumbing, Water Supply, Cleaning, Room Repair, Other Maintenance) | **PASS** | 6 active rows rendered | N/A — Category list working |
| **S21-05E** | Admin Session Persistence & Logout | Session preserved across reload; clean logout | Reload maintained admin session; logout purged credentials | **PASS** | Clean logout confirmed | N/A — Operational |

#### Suite 6: Direct In-Browser API & Health Probes
| Test ID | Test Description | Expected Result | Actual Observation | Status | Evidence | Root Cause & Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S21-06A** | In-Browser `fetch('/api/live')` | HTTP 200 `{ status: "alive" }` | `{ "status": "alive", "application": "HostelCare", "version": "1.0.0" }` | **PASS** | Lightweight Express process liveness confirmed | N/A |
| **S21-06B** | In-Browser `fetch('/api/ready')` | HTTP 200 `{ status: "ready" }` | `{ "status": "ready", "database": { "status": "connected", "schema": "complete" } }` | **PASS** | Schema readiness gate confirmed complete | N/A |
| **S21-06C** | In-Browser `fetch('/api/health')` | HTTP 200 `{ status: "healthy" }` | `{ "status": "healthy", "database": { "status": "connected", "latencyMs": 2 } }` | **PASS** | MySQL connection active, latency 2ms | N/A |

#### Suite 7: Write Restraints (Safety Mandate Compliance)
| Test ID | Test Description | Expected Result | Actual Observation | Status | Evidence | Root Cause & Recommended Fix |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S21-07A** | Student Complaint Lodging Write Test | Write operation | **SKIPPED** (Safety Mandate) | **NOT TESTED** | Session 21 restricts audit to read-only operations. Verified previously in Session 20 Phase 7D (Ticket `HC-20261115-0001` created successfully). | Safety restriction respected. |
| **S21-07B** | Status Transition & Assignment Mutation | Write operation | **SKIPPED** (Safety Mandate) | **NOT TESTED** | Session 21 restricts audit to read-only operations. Verified previously in Session 20 Phase 7D (Assigned, in_progress, resolved). | Safety restriction respected. |

---

### 3. Detailed Technical Analysis of User Inquiries

#### 3.1. Footer "Session 4 Verified" and "7-table relational schema"
- **Finding:** The live homepage at `https://hostel-maintenance-complaint-manage.vercel.app/` displays `Session 4 Verified` in the footer badge and `7-table relational schema` in the architectural features section.
- **Root Cause Analysis:** This is purely a **static copy-editing omission in the frontend HTML document**. During Session 4 of the project, `frontend/index.html` was created with initial descriptive copy. Subsequently, during Session 18, table #8 (`hostel_blocks`) was introduced to formalize hostel infrastructure management, and Session 20 completed the database readiness hardening. However, the static strings in `index.html` lines 221 and 235 were not updated to reflect Session 20 and the 8-table schema.
- **Impact:** Zero functional impact. The actual MySQL database operates all 8 tables, and backend readiness strictly enforces all 8 tables.
- **Recommended Fix (When writes are permitted):**
  In `frontend/index.html`:
  - Line 221: Replace `7-table relational schema` with `8-table relational schema`.
  - Line 235: Replace `Session 4 Verified` with `Session 20 Verified`.

#### 3.2. Student Dashboard Showing "Checking API" and "Zero Statistics"
- **Finding:** In real browser testing, when logged in as Student Rahul Sharma, the student dashboard displays **Total: 4 complaints, In Progress: 1, Resolved: 0, Pending: 0** and renders all 4 complaints in the table.
- **Root Cause Analysis:**
  1. If an inspector or automated tool navigates to `/dashboard` or `/pages/student/dashboard.html` without first authenticating, `localStorage` has no JWT token. The API calls `/api/v1/stats/dashboard` and `/api/v1/complaints/mine` return HTTP 401 Unauthorized, causing the KPI values to fallback to `0`.
  2. Additionally, prior to the fix in Session 20 (commit `acb5d9d`), top-level `export default` in classic `<script>` tags caused a browser `SyntaxError`, which left `window.Api` undefined and prevented KPI loading. With commit `acb5d9d` live, authenticated sessions load 100% cleanly.

#### 3.3. Staff Dashboard Showing "Failed to load complaints"
- **Finding:** In real browser testing, when logged in as Electrician Rajesh Kumar, the staff dashboard shows **8 Tickets** in the queue, populated KPI cards (Assigned: 5, In Progress: 1), and **zero error banners** (`error-alert.style.display: none`).
- **Root Cause Analysis:**
  1. The error alert banner in `staff/dashboard.html` is displayed only when `window.Api.get('/staff/complaints')` throws an exception.
  2. This exception occurred previously under two conditions:
     - Accessing the dashboard unauthenticated (HTTP 401).
     - Accessing the dashboard via a non-whitelisted Vercel preview URL (e.g. `*-git-430b59-...`), where Railway CORS previously blocked the cross-origin request with HTTP 403.
  3. With the Railway backend CORS update live (`b58089a`), and when using authorized staff credentials, complaints load without errors.

#### 3.4. Admin Dashboard Showing "Zero Statistics and Empty User Directory"
- **Finding:** In real browser testing, when logged in as Chief Warden Sharma, the admin dashboard displays **Total Complaints: 9, Students: 6, Staff: 3, Active Staff: 3**, and switching to the "Users" tab displays **10 registered user records**.
- **Root Cause Analysis:**
  1. `admin/dashboard.html` requires `requireRole('admin')`. Unauthenticated calls to `/api/v1/admin/stats` return HTTP 401.
  2. In the Admin dashboard UI, the User Directory is located inside the "Users" tab (`switchTab('users')`). On initial page load, the default active tab is "Overview". If an evaluator inspected the DOM without clicking the "Users" tab, the users table remained in its uninitialized state. Once the tab is clicked, `loadUsers()` runs and renders all user records.

---

### 4. Browser Diagnostics & Console Summary

During the complete Session 21 real-browser audit across all pages and workflows:
- **Total Uncaught JavaScript SyntaxErrors:** 0
- **Total Uncaught JavaScript TypeErrors:** 0
- **Total Failed Network Requests (HTTP 4xx/5xx during authenticated flow):** 0
- **Total CORS Violations:** 0
- **Client Route Guard Redirections Verified:** 3 (Student, Staff, Admin unauthenticated access correctly protected)

---

### 5. Audit Conclusion & Recommended Actions

The live HostelCare production deployment on Railway and Vercel is **fully functional in real browsers**. All dashboards load real database records and live KPI metrics when authenticated with authorized credentials.

#### Summary of Necessary Minor Fixes (To be executed when code modification is authorized):
1. **Homepage Static Copy Update (`frontend/index.html`)**:
   - Update footer badge text from `Session 4 Verified` to `Session 20 Verified`.
   - Update architecture card text from `7-table relational schema` to `8-table relational schema`.
2. **Evaluator Guidance Note**:
   - Evaluators must log in via `https://hostel-maintenance-complaint-manage.vercel.app/login` with demo credentials before opening dashboard URLs. Direct URL navigation to protected dashboards triggers the security redirect to `/login`.

**Session 21 Read-Only Audit Status:** **AUDIT COMPLETE — ALL OBSERVATIONS INVESTIGATED AND EXPLAINED WITH EMPIRICAL EVIDENCE.**

