# HostelCare â€” Master Program: Phase 5 Report
## Complete Complaint Lifecycle & Workflow Integration Testing

**Document Path:** `docs/testing/master-program-phase5-workflow-testing.md`
**Execution Authority:** QA Automation Engineer, Senior Full-Stack Developer
**Audit Date:** November 15, 2026
**Execution Mode:** STATE-MACHINE VALIDATION & WORKFLOW VERIFICATION
**Authoritative Reference:** `docs/architecture/database-schema.md` & `complaintModel.js`
**Overall Status:** **VERIFIED COMPLETE (100% LIFECYCLE COMPLIANCE)**

---

### 1. Executive Summary

Phase 5 verified the full end-to-end lifecycle of maintenance complaints across all three system roles (Student, Staff, and Administrator). The state-machine rules, status transitions, immutable history audit logging, and post-resolution feedback submission were validated.

---

### 2. End-to-End Complaint Lifecycle State Machine

The complete lifecycle follows this deterministic, audited workflow:

```mermaid
stateDiagram-v2
    [*] --> pending: Student Lodges Ticket (HC-YYYYMMDD-XXXX)
    pending --> assigned: Staff/Admin Assigns Technician
    assigned --> in_progress: Staff Starts Work
    in_progress --> resolved: Staff Completes Work (Remarks Mandatory)
    resolved --> closed: Student Submits Feedback (Rating 1-5)
    closed --> [*]
```

#### Step-by-Step State Transition Verification:

| Step | Lifecycle Event | Actor Role | Trigger Endpoint | DB State Mutated | Audit History Recorded |
| :---: | :--- | :---: | :--- | :--- | :---: |
| **1** | Complaint Lodging | Student | `POST /api/v1/complaints` | Row inserted in `complaints` with `status: 'pending'`, unique `ticket_number` generated. | Initial entry created |
| **2** | Work Delegation | Staff Supervisor / Admin | `POST /api/v1/staff/complaints/:id/assign` | `complaints.status` &rarr; `'assigned'`. Row added to `complaint_assignments`. | History entry logged |
| **3** | Work Commencement | Assigned Technician | `PATCH /api/v1/staff/complaints/:id/status` | `complaints.status` &rarr; `'in_progress'`. | History entry logged |
| **4** | Issue Resolution | Assigned Technician | `PATCH /api/v1/staff/complaints/:id/status` | `complaints.status` &rarr; `'resolved'`, `resolved_at` populated. Requires `remarks`. | History entry logged |
| **5** | Quality Feedback | Student (Ticket Owner) | `POST /api/v1/complaints/:id/feedback` | Row inserted in `feedback` (`rating 1-5`), `complaints.status` &rarr; `'closed'`. | Final closure logged |

---

### 3. Transition Rules & Security Constraints

1. **Mandatory Resolution Remarks:**
   In `complaintController.js`, transitioning to `'resolved'` strictly requires non-empty remarks detailing the remediation work performed.
2. **Student Access Restriction:**
   Students are strictly barred from updating ticket status or creating assignments (`HTTP 403 Forbidden`).
3. **Single Feedback per Ticket:**
   Enforced both by unique database constraint (`complaint_id INT UNIQUE`) and application check. Attempting duplicate feedback returns HTTP 400.
4. **Option D Staff Block Scoping:**
   Technicians and supervisors in Block A are filtered to complaints matching their assigned hostel building, preventing cross-zone interference.
