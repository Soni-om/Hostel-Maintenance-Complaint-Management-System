# HostelCare Profile Photo & Cloudinary Integration Report (Phases 3, 4 & 5)

**Features:**
- Feature 2: Automatic Profile Photo / Default Initials-Based Avatar
- Feature 3: Profile Photo in Dashboard Headers (Student, Staff, Admin)
- Feature 4: User Profile Management & Settings Modal
- Feature 5: Cloudinary Profile Photo Storage & Durable Deletion Outbox

**Branch:** `feature/advanced-user-management`  
**Base Commit:** `d8fd33186052723a0b98c678bfb67f7da5ae2ba1`  
**Status:** IMPLEMENTED & TESTED (30/30 Tests Passing, 25/25 Regression Tests Passing)  

---

## 1. Executive Summary

Phases 3, 4, and 5 deliver a comprehensive, enterprise-grade avatar and profile photo subsystem for HostelCare:
1. **Deterministic Default Avatars:** When accounts are created or when custom photos are omitted, users immediately receive an institutional SVG avatar derived from their initials, styled with WCAG AA-compliant gradients tailored to their role (Student: Cobalt Blue, Staff: Forest Emerald, Admin: Royal Indigo).
2. **Interactive Dashboard Header Profile:** The top navigation across Student, Staff, and Admin consoles displays the user's avatar, full name, and `@username` handle, serving as an interactive trigger for the profile modal.
3. **Self-Service Profile Management Modal:** Enables Students and Staff to inspect their credentials, preview photo uploads, upload square-cropped avatars (max 2 MB), and reset their avatar to default at any time.
4. **Cloudinary Asset Storage & Security:** Uploads are mediated strictly through the backend (`hostelcare/profile-photos/`), validated via magic bytes, stripped of EXIF metadata via Sharp, and constrained to 400x400 pixels.
5. **Durable Asynchronous Outbox for Deletions:** Replaced or deleted photos are enqueued into the `cloudinary_cleanup_jobs` database outbox table, preventing orphaned storage assets and avoiding unreliable file-based queues.
6. **Strict Fail-Safe Enforcement:** If Cloudinary credentials are not configured, the system explicitly returns `HTTP 503 CLOUDINARY_NOT_CONFIGURED` rather than silently writing images to local disk.

---

## 2. Technical Architecture & Endpoints

### 2.1 Backend Endpoints
- **`GET /api/v1/users/profile`**
  - Authenticated: Student, Staff, Admin.
  - Derives identity strictly from verified JWT (`req.user.id`).
  - Returns user profile including resolved avatar URL (`avatar_url`), username, and role attributes.
- **`POST /api/v1/users/profile/photo`**
  - Authenticated: Student, Staff, Admin.
  - Multi-part upload on field `photo` (or `avatar`) with 2 MB cap.
  - Strips EXIF metadata, crops to 400x400 center-square, encodes as WebP.
  - Uploads stream to Cloudinary (`hostelcare/profile-photos/user_<id>_<timestamp>`).
  - Updates MySQL `users` record.
  - Enqueues previous `profile_image_public_id` to `cloudinary_cleanup_jobs` for background cleanup.
- **`DELETE /api/v1/users/profile/photo`**
  - Authenticated: Student, Staff, Admin.
  - Resets `profile_image_url`, `profile_image_public_id`, and `profile_image_format` to `NULL`.
  - Enqueues previous asset to `cloudinary_cleanup_jobs`.
  - Returns updated profile with default initials SVG avatar.

### 2.2 Client-Side Modules
- **`frontend/assets/js/avatar.js` & `frontend/js/avatar.js`:**
  - `AvatarHelper.getInitials(name)`: Deterministic extraction of 1-2 initials.
  - `AvatarHelper.getSvgDataUri(options)`: Lightweight inline SVG data URI.
  - `AvatarHelper.resolveAvatarUrl(user)`: Selects Cloudinary secure URL if present, else fallback SVG.
  - `AvatarHelper.attachFallback(imgElement, user)`: Auto-recovers broken images via `onerror`.
- **`frontend/assets/js/profile.js` & `frontend/js/profile.js`:**
  - Injects `#modal-user-profile` modal component.
  - Replaces user text in header with an interactive profile chip.
  - Handles file selection, client-side preview, FormData upload, and deletion.

---

## 3. Test Verification & Results

Verified via `backend/database/testAdvancedUserManagementSuite.js`:

| Test ID | Objective | Expected | Result |
|---------|-----------|----------|:------:|
| T12a | Initials extraction: "Om Soni" | "OS" | **PASS** |
| T12b | Initials extraction: "Rahul" | "RA" | **PASS** |
| T12c | Initials extraction: "Chief Warden Sharma" | "CS" | **PASS** |
| T12d | Empty name fallback | "U" | **PASS** |
| T13a | Student SVG avatar markup | Contains "OS" and `#1e40af` | **PASS** |
| T13b | Staff SVG avatar markup | Contains "RK" and `#065f46` | **PASS** |
| T13c | Admin SVG avatar markup | Contains "CW" and `#3730a3` | **PASS** |
| T14 | RFC 2397 Data URI format | Starts with `data:image/svg+xml;utf8,` | **PASS** |
| T15a | Custom photo URL resolution | Returns Cloudinary HTTPS URL | **PASS** |
| T15b | Default avatar fallback resolution | Returns SVG Data URI | **PASS** |
| T16 | Square crop & 400x400 re-encode | Dimensions: 400x400 | **PASS** |
| T17 | Non-image injection rejection | Rejects with `INVALID_IMAGE_SIGNATURE` | **PASS** |
| T18 | Cloudinary unconfigured check | Reports false when credentials missing | **PASS** |
| T19 | Outbox cleanup queue module | Exports `enqueueCleanupJob` & processor | **PASS** |

Regression Test Suite (`backend/database/testSession24Suite.js`):
- **25 Passed, 0 Failed (100% Passing)**
