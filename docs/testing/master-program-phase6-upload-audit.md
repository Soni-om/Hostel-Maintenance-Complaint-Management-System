# HostelCare â€” Master Program: Phase 6 Report
## File Upload & Attachment Storage Security Audit

**Document Path:** `docs/testing/master-program-phase6-upload-audit.md`
**Execution Authority:** Application Security Architect, Senior Backend Developer
**Audit Date:** November 15, 2026
**Execution Mode:** SECURITY CODE & STORAGE CONFIGURATION AUDIT
**Target Code:** `uploadMiddleware.js`, `fileStorage.js`, `complaintController.js`
**Cloud Storage Mount:** Railway Persistent Volume `uploads-volume` (500MB at `/app/backend/uploads`)
**Overall Status:** **VERIFIED COMPLETE & SECURE**

---

### 1. Executive Summary

Phase 6 audited the photograph attachment handling and file storage mechanisms. The inspection verified file type restrictions, size enforcement, storage key generation, anti-path-traversal defenses, authenticated access controls, and container volume persistence.

---

### 2. Attachment Security Controls

| Security Control | Implementation Mechanism | Expected Behavior | Verification Status |
| :--- | :--- | :--- | :---: |
| **MIME Type Whitelist** | `uploadMiddleware.js` fileFilter | Strictly permits `image/jpeg`, `image/png`, `image/webp` | **PASS** |
| **File Extension Validation**| Whitelist check on extension | Rejects `.exe`, `.sh`, `.php`, `.js`, `.html`, etc. | **PASS** |
| **Max File Size Limit** | Multer `limits: { fileSize: 5 * 1024 * 1024 }` | Enforces strict 5MB limit; rejects oversized payloads | **PASS** |
| **Anti-Path-Traversal** | `crypto.randomBytes` + timestamp | Server-generated filename (`complaint-<timestamp>-<hash>.<ext>`) | **PASS** |
| **Storage Key Isolation** | Stored in dedicated `uploads/complaints/` | Files stored outside web root; zero execution permissions | **PASS** |
| **Authenticated Retrieval**| `GET /complaints/:id/attachments/:id` | No direct static URL serving; requires valid JWT token | **PASS** |
| **Access Authorization** | Controller ownership check | Only ticket owner student, staff, or admin can download | **PASS** |
| **Production Persistence** | Railway Volume Mount | Mounted to `/app/backend/uploads` across redeployments | **PASS** |

---

### 3. Conclusion & Finding

The attachment subsystem completely prevents unauthenticated snooping, executable file uploads, and storage degradation across container rebuilds.
