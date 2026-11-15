# HostelCare â€” Master Program: Phase 7 Report
## Database Integrity, Relational Constraints & Reliability Audit

**Document Path:** `docs/testing/master-program-phase7-db-reliability.md`
**Execution Authority:** Lead MySQL Database Administrator, Systems Reliability Architect
**Audit Date:** November 15, 2026
**Execution Mode:** DDL CONSTRAINT & CONNECTION POOL RELIABILITY AUDIT
**Target Engine:** MySQL 8 Community Server (InnoDB Storage Engine)
**Overall Status:** **VERIFIED COMPLETE & RELIABLE**

---

### 1. Executive Summary

Phase 7 evaluated the relational integrity, unique constraints, referential actions, and connection pool reliability of the HostelCare database architecture.

---

### 2. Constraint & Referential Integrity Matrix

| Relational Constraint | Target Table | Referenced Table | On Delete Action | On Update Action | Integrity Purpose |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `fk_user_block` | `users` | `hostel_blocks` | `SET NULL` | `CASCADE` | Preserves user record if a hostel block is retired. |
| `fk_complaint_student` | `complaints` | `users` | `RESTRICT` | `CASCADE` | Prevents deletion of student user while active tickets exist. |
| `fk_complaint_category`| `complaints` | `complaint_categories`| `RESTRICT` | `CASCADE` | Prevents deletion of category actively referenced by tickets. |
| `fk_complaint_block` | `complaints` | `hostel_blocks` | `RESTRICT` | `CASCADE` | Prevents orphaned building complaints. |
| `fk_assignment_complaint`| `complaint_assignments`| `complaints` | `CASCADE` | `CASCADE` | Automatically cleans assignments if parent ticket is purged. |
| `fk_assignment_staff` | `complaint_assignments`| `users` | `RESTRICT` | `CASCADE` | Preserves assignment audit trail; prevents technician record deletion. |
| `fk_history_complaint` | `complaint_status_history`| `complaints` | `CASCADE` | `CASCADE` | Automatically cleans history if parent complaint is purged. |
| `fk_history_changed_by`| `complaint_status_history`| `users` | `RESTRICT` | `CASCADE` | Preserves user accountability for state changes. |
| `fk_attachment_complaint`| `complaint_attachments`| `complaints` | `CASCADE` | `CASCADE` | Purges attachment records on complaint deletion. |
| `fk_feedback_complaint`| `feedback` | `complaints` | `CASCADE` | `CASCADE` | Purges feedback record if ticket is deleted. |
| `fk_feedback_student` | `feedback` | `users` | `RESTRICT` | `CASCADE` | Prevents student account deletion if feedback is attached. |

---

### 3. Unique & Check Constraints

1. **`users.email` UNIQUE:** Guarantees one account per email address across the university.
2. **`complaints.ticket_number` UNIQUE:** Guarantees format uniqueness (`HC-YYYYMMDD-XXXX`).
3. **`feedback.complaint_id` UNIQUE:** Strictly enforces the one-feedback-per-ticket policy.
4. **`chk_feedback_rating` CHECK (rating BETWEEN 1 AND 5):** Rejects invalid quality scores at the storage engine layer.

---

### 4. Connection Pool & Readiness Architecture

* **Engine:** `mysql2/promise` connection pool with keep-alive enabled (`keepAliveInitialDelay: 10000ms`).
* **Connection Limits:** Default 10 concurrent connections (`DB_CONNECTION_LIMIT`).
* **Asymmetric Cache Policy:**
  - Successful schema readiness: 3000ms TTL.
  - Unsuccessful / degraded readiness: 1000ms TTL.
* **Single-Flight Deduplication:**
  Concurrent requests arriving during a cache miss share a single in-flight `Promise`, eliminating thundering herd connection exhaustion.
