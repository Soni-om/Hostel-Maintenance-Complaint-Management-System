# HostelCare — Enterprise Bulk User Import & Spreadsheet Verification Report

## 1. Executive Summary
This report covers the architecture, security safeguards, input sanitization, and verification results for Feature 8: Bulk Student and Staff Account Creation via Excel (`.xlsx`) and CSV (`.csv`) spreadsheets.

The service allows administrators to onboard cohorts of student residents and maintenance staff at scale while ensuring 100% data integrity, formula injection prevention, duplicate detection, and automated welcome email queueing.

---

## 2. Architecture & Data Flow

```
[Admin Browser]
      │
      ├─► GET /api/v1/admin/import/template?role=student|staff ───► [ExcelJS Template with Styles & Notes]
      │
      ├─► POST /api/v1/admin/import/preview (multipart file)
      │         │
      │         ▼
      │   ┌─────────────────────────────────────────────────────────┐
      │   │ 1. Multer MemoryStorage (max 5MB, .xlsx / .csv filter)  │
      │   │ 2. ExcelJS Workbook Parser (disable macro execution)    │
      │   │ 3. Row Header Detection (Role-aware mapping)            │
      │   │ 4. CSV Formula Injection Sanitization                   │
      │   │ 5. Intra-file duplicate email/username detection        │
      │   │ 6. Database collision lookup                            │
      │   └─────────────────────────┬───────────────────────────────┘
      │                             │
      │◄────────────────────────────┴─ Returns { summary, rows: [ { isValid, errors } ] }
      │
      ├─► (Optional) POST /api/v1/admin/import/error-report ───────► [Download CSV Error Report]
      │
      └─► POST /api/v1/admin/import/confirm { role, filename, rows }
                │
                ▼
          ┌─────────────────────────────────────────────────────────┐
          │ 1. Create `bulk_import_jobs` record (`processing`)      │
          │ 2. For each valid row in transaction:                   │
          │    - Auto-generate sequential username if omitted       │
          │    - Resolve hostel block foreign key                   │
          │    - Create user with onboarding_status = 'pending'     │
          │    - Generate 48h single-use password setup token       │
          │    - Queue welcome invitation in `email_outbox`         │
          │ 3. Mark job `completed` with success/failure statistics │
          │ 4. Trigger asynchronous outbox delivery worker          │
          └─────────────────────────────────────────────────────────┘
```

---

## 3. Security & Anti-Abuse Defenses

### 3.1 CSV / Excel Formula Injection (DDE Mitigation)
When exporting user data or error reports to CSV or Excel, cells starting with special calculation characters (`=`, `+`, `-`, `@`, `\t`, `\r`) can be interpreted by Microsoft Excel as executable Dynamic Data Exchange (DDE) formulas or macro commands.
- **Defense Implementation:** Every cell string is sanitized through `sanitizeCellFormula`:
```javascript
export function sanitizeCellFormula(value) {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
```
Formula strings are escaped with a leading single quote `'`, forcing spreadsheet software to treat them strictly as plain text literals.

### 3.2 Two-Stage Preview Before Execution
Admins cannot accidentally inject invalid records into the database. The system mandates a preview stage:
1. File is parsed and validated in memory.
2. The UI displays an interactive inspection table with total, valid, and invalid counts.
3. Only verified valid rows are submitted to the execution endpoint.
4. If errors exist, the admin can download a CSV error report pinpointing row numbers and validation failure reasons.

---

## 4. Test Verification Summary
- **T25a-d:** Sanitization strips `=`, `+`, `@`, and preserves normal strings.
- **T26a-c:** Student template generation verified with required headers (`Full Name *`, `Official Email *`, `Hostel Block *`, `Room Number *`).
- **T27:** Staff template verified with `Staff Designation *`.
- **T28:** CSV parser validated with 2 clean student rows.
- **T29:** Intra-file duplicate email detected and row marked invalid.
- **T30:** Missing name, malformed email, and missing room numbers rejected.
- **T31:** Error report CSV generated with UTF-8 BOM and sanitized formula payloads.
- **T32:** All 4 admin bulk import routes verified under RBAC guard.
