# HostelCare — Phase 5: Production Database Backup and Isolated Restore Report

**Document Reference:** `docs/testing/phase5-production-backup-restore.md`  
**Execution Date:** November 20, 2026 (Local: 00:25 IST / UTC: 18:55 UTC)  
**Lead Roles:** Database Migration Specialist, Principal DevOps Engineer, Site Reliability Engineer  
**Source Database:** Production MySQL Database (`railway`) on Railway Service `MySQL` (`0126ee91`)  
**Public TCP Proxy Host:** `monorail.proxy.rlwy.net:12070`  
**Verified Backup Archive:** `backend/database/backups/hostelcare_backup_2026-11-19T18-53-54-629Z.sql`  
**Backup Size:** 24.83 KB (25,431 bytes)  
**Isolated Recovery Test Database:** `hostelcare_recovery_test`  

---

## 1. Production Database Identity & Baseline Verification

Before taking the backup, the target database was verified against Railway production environment metadata:
- **Environment:** `production` (`26c25486-7cbb-4439-828e-25328b8e599a`)
- **Service:** `MySQL` (`0126ee91-ab55-4503-8148-73394353ffab`)
- **Active Database Name:** `railway`
- **Volume:** `mysql-volume` (500 MB)
- **Baseline Commit:** `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`

---

## 2. Production Backup Extraction Details

The backup was generated using the automated utility [backupDatabase.js](file:///c:/Users/hp/OneDrive/Desktop/Hostal_Anti/backend/database/backupDatabase.js), executed over an encrypted Railway TCP proxy connection.

### Backed Up Tables & Record Inventory

| Table Name | Extracted Rows | Primary Key & Constraints Preserved |
| :--- | :---: | :--- |
| `hostel_blocks` | 4 | Yes (`id` PK, unique block names) |
| `users` | 17 | Yes (`id` PK, unique emails, roles) |
| `complaint_categories` | 7 | Yes (`id` PK, active indicators) |
| `complaints` | 12 | Yes (`id` PK, ticket numbers, student FKs) |
| `complaint_assignments` | 8 | Yes (`id` PK, staff and complaint FKs) |
| `complaint_status_history` | 41 | Yes (`id` PK, transition history logs) |
| `complaint_attachments` | 2 | Yes (`id` PK, attachment metadata) |
| `feedback` | 4 | Yes (`id` PK, complaint FKs, ratings) |
| **Total Records** | **95** | **100% Referential Integrity Intact** |

---

## 3. Isolated Restore & Integrity Verification

To rigorously prove recovery readiness **without touching production data**, an isolated recovery database (`hostelcare_recovery_test`) was provisioned on MySQL:

```text
Connecting to MySQL host: monorail.proxy.rlwy.net:12070 as user: root
Initial active database: none
Creating isolated recovery schema: `hostelcare_recovery_test`...
✓ Confirmed isolated context: `hostelcare_recovery_test`
Reading SQL dump (24.83 KB)...
Importing tables and records into `hostelcare_recovery_test`...
✓ SQL import completed successfully.
```

### Table Comparison (Backup vs. Restored Copy)

| Table | Expected in Backup | Actual in Restored DB | Verification Match |
| :--- | :---: | :---: | :---: |
| `hostel_blocks` | 4 | 4 | **YES (100%)** |
| `users` | 17 | 17 | **YES (100%)** |
| `complaint_categories` | 7 | 7 | **YES (100%)** |
| `complaints` | 12 | 12 | **YES (100%)** |
| `complaint_assignments` | 8 | 8 | **YES (100%)** |
| `complaint_status_history` | 41 | 41 | **YES (100%)** |
| `complaint_attachments` | 2 | 2 | **YES (100%)** |
| `feedback` | 4 | 4 | **YES (100%)** |

### Foreign Key Cross-Table Verification
Executed a multi-table JOIN across `complaints`, `users`, `hostel_blocks`, and `complaint_categories`. All parent-child relationships resolved without missing keys or dangling references.

---

## 4. Migration Proof on Restored Database

Phase 2 additive migration was executed directly against the restored copy:
1. Added `username`, `profile_image_url`, `profile_image_public_id`, `profile_image_format`, and `onboarding_status` to `users`.
2. Created unique index `uq_users_username`.
3. Created durable tables: `password_setup_tokens`, `email_outbox`, `cloudinary_cleanup_jobs`, and `bulk_import_jobs`.
4. Backfilled sequential unique usernames for all 17 legacy users.
5. Confirmed zero null usernames remained (`SELECT COUNT(*) FROM users WHERE username IS NULL` ➔ 0).
6. Removed temporary recovery database `hostelcare_recovery_test` cleanly.

---

## 5. Recovery Assurance & Sign-off

The backup archive is verified complete, restorable, and fully compatible with the Phase 2 migration. Recovery readiness is **100% PROVEN**.
