/**
 * HostelCare — Complaint Management Routes
 * Architecture: ES Modules, Express Router, JWT Auth, Role RBAC & Validation
 */

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import { uploadSinglePhoto } from '../middleware/uploadMiddleware.js';
import {
  validateComplaintCreationRules,
  validateComplaintListRules,
  validateComplaintIdRules,
  validateComplaintAssignmentRules,
  validateComplaintStatusUpdateRules,
  validateComplaintPriorityUpdateRules,
  validateComplaintCloseRules,
  validateComplaintReopenRules,
  validateSubmitFeedbackRules
} from '../middleware/validationMiddleware.js';
import ComplaintController from '../controllers/complaintController.js';
import StaffController from '../controllers/staffController.js';

const router = Router();

// Enforce authentication across complaint routes
router.use(requireAuth);

/**
 * @route   POST /api/complaints or /api/v1/complaints
 * @desc    Lodge a new maintenance complaint ticket with optional photo attachment
 * @access  Student only
 * @pipeline requireAuth -> requireRole('student') -> upload.single('photo') -> validation -> controller
 */
router.post(
  '/',
  requireRole('student'),
  uploadSinglePhoto,
  validateComplaintCreationRules,
  ComplaintController.createComplaint
);

/**
 * @route   GET /api/complaints/check-duplicate or /api/v1/complaints/check-duplicate
 * @desc    Check whether student has an active duplicate complaint before submission
 * @access  Student only
 */
router.get(
  '/check-duplicate',
  requireRole('student'),
  ComplaintController.checkDuplicate
);

/**
 * @route   GET /api/complaints/mine, /api/complaints/my, or /api/v1/...
 * @desc    Retrieve personal complaint list with pagination and filters
 * @access  Student only
 */
router.get(
  ['/mine', '/my'],
  requireRole('student'),
  validateComplaintListRules,
  ComplaintController.getStudentComplaints
);

/**
 * @route   GET /api/complaints or /api/v1/complaints
 * @desc    Alias for student personal complaint list
 * @access  Student only
 */
router.get(
  '/',
  requireRole('student'),
  validateComplaintListRules,
  ComplaintController.getStudentComplaints
);

/**
 * @route   GET /api/complaints/:id or /api/v1/complaints/:id
 * @desc    Retrieve detailed information for an owned complaint ticket
 * @access  Student owner only
 */
router.get(
  '/:id',
  requireRole('student'),
  validateComplaintIdRules,
  ComplaintController.getStudentComplaintById
);

/**
 * @route   GET /api/complaints/:id/attachments/:attachmentId or /api/v1/...
 * @desc    Download / stream complaint attachment photograph
 * @access  Authenticated (Student owner, Staff, Admin)
 */
router.get(
  '/:id/attachments/:attachmentId',
  ComplaintController.downloadAttachment
);

/**
 * @route   GET /api/complaints/:id/attachment or /api/v1/...
 * @desc    Download / stream complaint attachment photograph (alias)
 * @access  Authenticated (Student owner, Staff, Admin)
 */
router.get(
  '/:id/attachment',
  ComplaintController.downloadAttachment
);

/**
 * @route   POST /api/complaints/:id/assign or /api/v1/complaints/:id/assign
 * @desc    Assign or reassign a complaint to an active maintenance staff member
 * @access  Staff and Admin only
 */
router.post(
  '/:id/assign',
  requireRole('staff', 'admin'),
  validateComplaintAssignmentRules,
  StaffController.assignComplaint
);

/**
 * @route   GET /api/complaints/:id/assignments or /api/v1/complaints/:id/assignments
 * @desc    Get chronological assignment history for a complaint
 * @access  Staff and Admin only
 */
router.get(
  '/:id/assignments',
  requireRole('staff', 'admin'),
  validateComplaintIdRules,
  StaffController.getAssignments
);

/**
 * @route   PATCH /api/complaints/:id/status or /api/v1/complaints/:id/status
 * @desc    Update complaint status through lifecycle transition engine
 * @access  Staff and Admin (Student owner for close/reopen)
 */
router.patch(
  '/:id/status',
  validateComplaintStatusUpdateRules,
  ComplaintController.updateStatus
);

/**
 * @route   PATCH /api/complaints/:id/priority or /api/v1/complaints/:id/priority
 * @desc    Update complaint priority level
 * @access  Staff and Admin only
 */
router.patch(
  '/:id/priority',
  requireRole('staff', 'admin'),
  validateComplaintPriorityUpdateRules,
  ComplaintController.updatePriority
);

/**
 * @route   PATCH /api/complaints/:id/close or /api/v1/complaints/:id/close
 * @desc    Close a resolved complaint
 * @access  Student owner and Admin
 */
router.patch(
  '/:id/close',
  requireRole('student', 'admin'),
  validateComplaintCloseRules,
  ComplaintController.closeComplaint
);

/**
 * @route   PATCH /api/complaints/:id/reopen or /api/v1/complaints/:id/reopen
 * @desc    Reopen a resolved or closed complaint
 * @access  Student owner, Staff, and Admin
 */
router.patch(
  '/:id/reopen',
  validateComplaintReopenRules,
  ComplaintController.reopenComplaint
);

/**
 * @route   GET /api/complaints/:id/history or /api/v1/complaints/:id/history
 * @desc    Retrieve full chronological status history for a complaint
 * @access  Authenticated (Student owner, Option D Staff, Admin)
 */
router.get(
  '/:id/history',
  validateComplaintIdRules,
  ComplaintController.getStatusHistory
);

/**
 * @route   POST /api/complaints/:id/feedback or /api/v1/complaints/:id/feedback
 * @desc    Submit student satisfaction feedback and 1-5 rating for a resolved/closed complaint
 * @access  Student owner only
 */
router.post(
  '/:id/feedback',
  requireRole('student'),
  validateSubmitFeedbackRules,
  ComplaintController.submitFeedback
);

/**
 * @route   GET /api/complaints/:id/feedback or /api/v1/complaints/:id/feedback
 * @desc    Retrieve feedback rating and comments for a complaint
 * @access  Authenticated (Student owner, Option D Staff, Admin)
 */
router.get(
  '/:id/feedback',
  validateComplaintIdRules,
  ComplaintController.getFeedback
);

export default router;
