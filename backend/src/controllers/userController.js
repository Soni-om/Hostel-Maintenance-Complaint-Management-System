/**
 * HostelCare — User Management & Administrative Provisioning Controller
 * Implements controlled staff and administrator account creation,
 * directory lookup, and account status administration.
 */

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import UserModel from '../models/userModel.js';
import { isCloudinaryConfigured, uploadImageBufferToCloudinary } from '../utils/cloudinary.js';
import { enqueueCleanupJob } from '../utils/cloudinaryLifecycle.js';
import { validateAndProcessProfilePhoto } from '../utils/fileStorage.js';
import { resolveUserAvatar } from '../utils/avatarGenerator.js';
import { isValidUsername } from '../utils/usernameGenerator.js';
import emailService, { createPasswordSetupToken, enqueueWelcomeEmail, processEmailOutbox } from '../services/emailService.js';

const BCRYPT_SALT_ROUNDS = 10;

const UserController = {
  /**
   * Controlled Account Provisioning (Student & Staff)
   * POST /api/users or /api/v1/users
   * Access: Admin only
   * Policy: Student and Staff accounts (Admin accounts are strictly system-seeded)
   */
  async provisionUser(req, res) {
    try {
      const {
        name,
        email,
        password,
        username,
        role,
        phone,
        staff_designation,
        hostel_block,
        room_number
      } = req.body;

      // 1. Enforce strict Master Role Table policy: Student & Staff only (Admin is system-seeded)
      const requestedRole = (role || '').toLowerCase().trim();
      if (requestedRole === 'admin') {
        return res.status(400).json({
          success: false,
          message: 'Policy Denied: Administrator accounts are strictly system-seeded and cannot be created via the API.'
        });
      }
      if (requestedRole !== 'staff' && requestedRole !== 'student') {
        return res.status(400).json({
          success: false,
          message: `Invalid provisioning role '${role}'. Only 'staff' and 'student' accounts can be provisioned by an administrator.`
        });
      }

      // 2. Validate custom username if provided
      if (username) {
        if (!isValidUsername(username)) {
          return res.status(400).json({
            success: false,
            message: 'Invalid username format. Usernames must be 3-50 characters long and contain only letters, numbers, dots, hyphens, and underscores.'
          });
        }
        const usernameExists = await UserModel.isUsernameTaken(username);
        if (usernameExists) {
          return res.status(409).json({
            success: false,
            message: 'A user account with this username already exists.'
          });
        }
      }

      // 3. Normalize email
      const normalizedEmail = email.trim().toLowerCase();

      // 4. Check for duplicate email
      const existingUser = await UserModel.findByEmail(normalizedEmail);
      if (existingUser) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email address already exists.'
        });
      }

      // 5. Hash password using bcryptjs (10 rounds)
      const initialPassword = password || crypto.randomBytes(8).toString('hex') + 'A1!';
      const passwordHash = await bcrypt.hash(initialPassword, BCRYPT_SALT_ROUNDS);

      // 6. Resolve block_id if hostel_block name is provided
      let blockId = null;
      if (hostel_block) {
        const matchedBlock = await UserModel.findBlock(hostel_block);
        if (matchedBlock) {
          blockId = matchedBlock.id;
        }
      }

      // 7. Persist user record (student or staff)
      const newUser = await UserModel.createUser({
        name,
        email: normalizedEmail,
        passwordHash,
        username: username || null,
        phone,
        role: requestedRole,
        accountStatus: 'active',
        onboardingStatus: 'pending',
        blockId,
        hostelBlock: hostel_block ? hostel_block.trim() : null,
        roomNumber: requestedRole === 'student' && room_number ? room_number.trim() : null,
        staffDesignation: requestedRole === 'staff' && staff_designation ? staff_designation.trim() : null
      });

      // 8. Generate single-use password setup token and queue welcome onboarding email
      try {
        const { rawToken } = await createPasswordSetupToken(newUser.id);
        await enqueueWelcomeEmail({
          userId: newUser.id,
          name: newUser.name,
          email: newUser.email,
          username: newUser.username,
          role: newUser.role,
          rawToken
        });
        // Trigger background outbox processing asynchronously
        processEmailOutbox().catch(err => console.error('Outbox delivery notice:', err.message));
      } catch (emailErr) {
        console.warn('Welcome email queue notice:', emailErr.message);
      }

      // 9. Return safe user data without password_hash
      const roleLabel = requestedRole === 'student' ? 'Student' : 'Staff';
      return res.status(201).json({
        success: true,
        message: `${roleLabel} account provisioned successfully. Welcome invitation queued.`,
        user: {
          id: newUser.id,
          name: newUser.name,
          username: newUser.username,
          email: newUser.email,
          role: newUser.role,
          account_status: newUser.account_status,
          onboarding_status: newUser.onboarding_status,
          phone: newUser.phone,
          block_id: newUser.block_id,
          hostel_block: newUser.hostel_block,
          room_number: newUser.room_number,
          staff_designation: newUser.staff_designation,
          created_at: newUser.created_at
        }
      });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          success: false,
          message: 'An account with this email address already exists.'
        });
      }

      console.error('User Provisioning Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while provisioning the account.'
      });
    }
  },

  /**
   * List Users Directory (Paginated with Filters)
   * GET /api/users or /api/v1/users
   * Access: Admin only
   */
  async listUsers(req, res) {
    try {
      const { role, status, search, page, limit } = req.query;

      const result = await UserModel.findAll({
        role,
        status,
        search,
        page,
        limit
      });

      return res.status(200).json({
        success: true,
        users: result.users,
        pagination: result.pagination
      });
    } catch (error) {
      console.error('List Users Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while retrieving users.'
      });
    }
  },

  /**
   * Toggle User Account Status (Active / Inactive)
   * PATCH /api/users/:id/status or /api/v1/users/:id/status
   * Access: Admin only
   */
  async updateStatus(req, res) {
    try {
      const targetId = parseInt(req.params.id, 10);
      const { account_status, status } = req.body;
      const targetStatus = (account_status || status || '').toLowerCase().trim();

      if (isNaN(targetId) || targetId <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid user identifier specified.'
        });
      }

      if (!['active', 'inactive'].includes(targetStatus)) {
        return res.status(400).json({
          success: false,
          message: "Invalid account status. Permitted values are 'active' or 'inactive'."
        });
      }

      const targetUser = await UserModel.findById(targetId);
      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: 'Target user record not found.'
        });
      }

      // Safety check 1: Prevent admin from deactivating their own account
      if (req.user && req.user.id === targetId && targetStatus === 'inactive') {
        return res.status(400).json({
          success: false,
          code: 'SELF_DEACTIVATION_DENIED',
          message: 'Self-deactivation denied. Administrators cannot deactivate their own active account.'
        });
      }

      // Safety check 2: Prevent disabling the last active Administrator account
      if (targetStatus === 'inactive' && targetUser.role === 'admin' && targetUser.account_status === 'active') {
        const activeAdminCount = await UserModel.countActiveAdmins();
        if (activeAdminCount <= 1) {
          return res.status(400).json({
            success: false,
            code: 'CANNOT_DISABLE_LAST_ADMIN',
            message: 'Action denied: Cannot disable or demote the last active Administrator account.'
          });
        }
      }

      const updatedUser = await UserModel.updateStatus(targetId, targetStatus);

      return res.status(200).json({
        success: true,
        message: `Account status updated to '${targetStatus}' successfully.`,
        user: updatedUser
      });
    } catch (error) {
      console.error('Update Status Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while updating user status.'
      });
    }
  },

  /**
   * Get User by ID
   * GET /api/admin/users/:id or /api/users/:id
   * Access: Admin only
   */
  async getUserById(req, res) {
    try {
      const targetId = parseInt(req.params.id, 10);
      if (isNaN(targetId) || targetId <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid user identifier specified.'
        });
      }

      const user = await UserModel.findById(targetId);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User record not found.'
        });
      }

      return res.status(200).json({
        success: true,
        user
      });
    } catch (error) {
      console.error('Get User Details Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while retrieving user details.'
      });
    }
  },

  /**
   * Update User Account (Admin Governance)
   * PATCH /api/admin/users/:id or /api/users/:id
   * Access: Admin only
   */
  async updateUser(req, res) {
    try {
      const targetId = parseInt(req.params.id, 10);
      if (isNaN(targetId) || targetId <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid user identifier specified.'
        });
      }

      const targetUser = await UserModel.findById(targetId);
      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: 'Target user record not found.'
        });
      }

      const {
        name,
        phone,
        role,
        account_status,
        status,
        staff_designation,
        hostel_block,
        room_number
      } = req.body;

      const requestedStatus = account_status || status;

      // Validate status if provided
      if (requestedStatus && !['active', 'inactive'].includes(requestedStatus.toLowerCase())) {
        return res.status(400).json({
          success: false,
          message: "Invalid account status. Permitted values are 'active' or 'inactive'."
        });
      }

      // Validate role if provided
      if (role && !['student', 'staff', 'admin'].includes(role.toLowerCase())) {
        return res.status(400).json({
          success: false,
          message: "Invalid role specified. Permitted roles are 'student', 'staff', or 'admin'."
        });
      }

      // Safety check 1: Prevent self-deactivation
      if (req.user && req.user.id === targetId && requestedStatus && requestedStatus.toLowerCase() === 'inactive') {
        return res.status(400).json({
          success: false,
          code: 'SELF_DEACTIVATION_DENIED',
          message: 'Self-deactivation denied. Administrators cannot deactivate their own active account.'
        });
      }

      // Safety check 2: Prevent disabling or demoting the last active Administrator
      const willDeactivate = requestedStatus && requestedStatus.toLowerCase() === 'inactive';
      const willDemote = role && role.toLowerCase() !== 'admin';

      if ((willDeactivate || willDemote) && targetUser.role === 'admin' && targetUser.account_status === 'active') {
        const activeAdminCount = await UserModel.countActiveAdmins();
        if (activeAdminCount <= 1) {
          return res.status(400).json({
            success: false,
            code: 'CANNOT_DISABLE_LAST_ADMIN',
            message: 'Action denied: Cannot disable or demote the last active Administrator account.'
          });
        }
      }

      const updatedUser = await UserModel.updateUser(targetId, {
        name,
        phone,
        role,
        account_status: requestedStatus,
        staff_designation,
        hostel_block,
        room_number
      });

      return res.status(200).json({
        success: true,
        message: 'User account updated successfully.',
        user: updatedUser
      });
    } catch (error) {
      console.error('Update User Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while updating user account.'
      });
    }
  },

  /**
   * Get Current Authenticated User Profile
   * GET /api/v1/users/profile
   * Access: Authenticated (Student, Staff, Admin)
   */
  async getProfile(req, res) {
    try {
      if (!req.user || !req.user.id) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required.'
        });
      }

      const user = await UserModel.findById(req.user.id);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User profile not found.'
        });
      }

      const avatarUrl = resolveUserAvatar(user);

      return res.status(200).json({
        success: true,
        user: {
          ...user,
          avatar_url: avatarUrl
        }
      });
    } catch (error) {
      console.error('Get Profile Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while retrieving user profile.'
      });
    }
  },

  /**
   * Upload / Replace User Profile Photo (Cloudinary)
   * POST /api/v1/users/profile/photo
   * Access: Authenticated (Student, Staff, Admin)
   */
  async uploadProfilePhoto(req, res) {
    try {
      if (!req.user || !req.user.id) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required.'
        });
      }

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({
          success: false,
          message: 'Please select an image file to upload as your profile photo.'
        });
      }

      // Strict requirement: Never silently save to local disk if Cloudinary is not configured
      if (!isCloudinaryConfigured()) {
        return res.status(503).json({
          success: false,
          code: 'CLOUDINARY_NOT_CONFIGURED',
          message: 'Cloudinary storage service is not configured. Profile photo upload is unavailable.'
        });
      }

      // 1. Validate magic bytes, strip EXIF metadata, resize to 400x400 square avatar
      const { processedBuffer, format } = await validateAndProcessProfilePhoto(req.file.buffer);

      // 2. Fetch current user to inspect existing Cloudinary asset
      const currentUser = await UserModel.findById(req.user.id);
      const oldPublicId = currentUser?.profile_image_public_id;

      // 3. Upload re-encoded image buffer to Cloudinary folder
      const publicId = `user_${req.user.id}_${Date.now()}`;
      const uploadResult = await uploadImageBufferToCloudinary(processedBuffer, {
        folder: 'hostelcare/profile-photos',
        public_id: publicId,
        tag: 'profile-photo'
      });

      // 4. Update user record in MySQL
      const updatedUser = await UserModel.updateUser(req.user.id, {
        profile_image_url: uploadResult.secure_url,
        profile_image_public_id: uploadResult.public_id,
        profile_image_format: uploadResult.format || 'webp'
      });

      // 5. Asynchronously enqueue old Cloudinary image for durable deletion
      if (oldPublicId && oldPublicId !== uploadResult.public_id) {
        await enqueueCleanupJob(oldPublicId, 'profile_photo_replacement');
      }

      return res.status(200).json({
        success: true,
        message: 'Profile photo updated successfully.',
        user: {
          ...updatedUser,
          avatar_url: uploadResult.secure_url
        }
      });
    } catch (error) {
      if (error.statusCode) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message
        });
      }
      console.error('Upload Profile Photo Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while uploading profile photo.'
      });
    }
  },

  /**
   * Delete Custom Profile Photo (Reset to Default SVG Avatar)
   * DELETE /api/v1/users/profile/photo
   * Access: Authenticated (Student, Staff, Admin)
   */
  async deleteProfilePhoto(req, res) {
    try {
      if (!req.user || !req.user.id) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required.'
        });
      }

      const currentUser = await UserModel.findById(req.user.id);
      if (!currentUser) {
        return res.status(404).json({
          success: false,
          message: 'User account not found.'
        });
      }

      const oldPublicId = currentUser.profile_image_public_id;

      // 1. Reset profile image fields in MySQL
      const updatedUser = await UserModel.updateUser(req.user.id, {
        profile_image_url: null,
        profile_image_public_id: null,
        profile_image_format: null
      });

      // 2. Enqueue asset for durable background deletion
      if (oldPublicId) {
        await enqueueCleanupJob(oldPublicId, 'profile_photo_removal');
      }

      const defaultAvatar = resolveUserAvatar(updatedUser);

      return res.status(200).json({
        success: true,
        message: 'Profile photo removed. Default avatar restored.',
        user: {
          ...updatedUser,
          avatar_url: defaultAvatar
        }
      });
    } catch (error) {
      console.error('Delete Profile Photo Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while deleting profile photo.'
      });
    }
  },

  /**
   * Resend Onboarding / Password Setup Invitation Email
   * POST /api/v1/admin/users/:id/resend-invite or POST /api/v1/users/:id/resend-invite
   * Access: Admin only
   */
  async resendInvite(req, res) {
    try {
      const targetUserId = parseInt(req.params.id, 10);
      if (isNaN(targetUserId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid user ID parameter.'
        });
      }

      const targetUser = await UserModel.findById(targetUserId);
      if (!targetUser) {
        return res.status(404).json({
          success: false,
          message: 'User account not found.'
        });
      }

      if (targetUser.role === 'admin') {
        return res.status(400).json({
          success: false,
          message: 'Setup invitations cannot be sent to administrator accounts.'
        });
      }

      // Generate new single-use token (invalidates any old unconsumed tokens)
      const { rawToken } = await createPasswordSetupToken(targetUser.id);

      // Enqueue welcome email in durable email_outbox
      const outboxId = await enqueueWelcomeEmail({
        userId: targetUser.id,
        name: targetUser.name,
        email: targetUser.email,
        username: targetUser.username,
        role: targetUser.role,
        rawToken
      });

      // Update onboarding status to pending if not already
      if (targetUser.onboarding_status !== 'pending') {
        await UserModel.updateUser(targetUser.id, { onboarding_status: 'pending' });
      }

      // Asynchronously process email outbox
      processEmailOutbox().catch(err => console.error('Outbox delivery notice:', err.message));

      return res.status(200).json({
        success: true,
        message: `Invitation email resent successfully to ${targetUser.email}.`,
        outbox_id: outboxId
      });
    } catch (error) {
      console.error('Resend Invite Controller Error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'An unexpected internal error occurred while resending invitation.'
      });
    }
  }
};

export default UserController;

