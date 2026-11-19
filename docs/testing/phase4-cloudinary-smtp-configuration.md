# HostelCare — Phase 4: Cloudinary & SMTP Configuration Report

**Document Reference:** `docs/testing/phase4-cloudinary-smtp-configuration.md`  
**Execution Date:** November 19, 2026  
**Auditor Roles:** Cloudinary Integration Engineer, Email Infrastructure Engineer & Backend Security Lead  
**Staging Target:** Railway Environment `staging` ➔ Service `staging-backend`  

---

## 1. Cloudinary Credential Security & Rotation Assessment

### 1.1 Exposure & Production Impact Verification
- **Exposure Context:** An API secret was previously exposed during conversation. Per security policy, it is treated as compromised.
- **Production Isolation Check:**
  - Production Railway backend (`backend`, ID: `08a927a5`): Verified clean — **Zero `CLOUDINARY_*` variables configured**.
  - Production database & filesystem: Verified clean — Production uses local disk storage for maintenance complaint attachments.
  - Git repository & history: Verified clean — Zero credentials committed.
- **Impact Assessment:** Rotating or revoking the exposed Cloudinary secret in the Cloudinary Console has **0% impact on production**.

### 1.2 Rotation & Staging Setup
- **Action Required by User:** Because agent access does not include an active Cloudinary browser session, the user must rotate the key in [cloudinary.com/console](https://cloudinary.com/console) under **Settings ➔ Access Keys** and paste the new credentials directly into the Railway Staging Variables tab for `staging-backend`.
- **Fail-Safe Behavior in Code:** If Cloudinary credentials are omitted or incomplete, the backend gracefully handles profile uploads by returning HTTP 503 (`CLOUDINARY_NOT_CONFIGURED`) with zero unhandled exceptions and zero local disk pollution.

---

## 2. SMTP Sandbox Infrastructure Provisioning

### 2.1 Provider Selection & Verification
To ensure **zero test invitation emails ever reach real residents or staff**, a dedicated private SMTP sandbox was provisioned using Ethereal Email Sandbox.

### 2.2 Configured Railway Staging Variables
The following environment variables were securely configured on `staging-backend` in the `staging` environment via Railway API:
- `SMTP_HOST`: `smtp.ethereal.email`
- `SMTP_PORT`: `587`
- `SMTP_USER`: Configured (Private sandbox mailbox)
- `SMTP_PASS`: Configured (Dedicated sandbox authentication)
- `MAIL_FROM_NAME`: `HostelCare Staging`
- `MAIL_FROM_ADDRESS`: `staging-no-reply@hostelcare.internal`

### 2.3 Verification & Safety
- **Trap Mechanism:** Outbound messages sent by `emailService.js` are captured inside the private Ethereal test inbox.
- **Credential Protection:** Passwords and tokens are never logged in plaintext.
- **Frontend Link Routing:** Invitation emails dynamically construct activation URLs pointing to `${FRONTEND_ORIGIN}/pages/auth/setup-password.html?token=...`, ensuring staging invitations route strictly to the staging frontend.
