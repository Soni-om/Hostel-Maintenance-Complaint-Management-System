/**
 * HostelCare — Administrator Governance & Operations Routes
 * Implements RBAC-protected endpoints for full platform administration,
 * user directory management, category CRUD, and system analytics.
 */

import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import AdminController from '../controllers/adminController.js';
import UserController from '../controllers/userController.js';
import CategoryController from '../controllers/categoryController.js';
import StaffController from '../controllers/staffController.js';
import { uploadSingleImportFile } from '../middleware/uploadMiddleware.js';
import { resendInviteLimiter, testEmailLimiter } from '../middleware/rateLimitMiddleware.js';
import {
  validateUserProvisioningRules,
  validateUserStatusRules,
  validateUserUpdateRules,
  validateCategoryCreationRules,
  validateCategoryUpdateRules,
  validateStaffComplaintQueryRules,
  validateComplaintIdRules
} from '../middleware/validationMiddleware.js';

const router = Router();

// Strict RBAC: All administrative endpoints require authentication and admin role
router.use(requireAuth);
router.use(requireRole('admin'));

// Analytics & Dashboard Statistics
router.get('/stats', AdminController.getStats);
router.get('/dashboard', AdminController.getStats);

// User Management Sub-Resource
router.get('/users', UserController.listUsers);
router.post('/users', validateUserProvisioningRules, UserController.provisionUser);
router.get('/users/:id', UserController.getUserById);
router.patch('/users/:id', validateUserUpdateRules, UserController.updateUser);
router.patch('/users/:id/status', validateUserStatusRules, UserController.updateStatus);
router.post('/users/:id/resend-invite', resendInviteLimiter, UserController.resendInvite);

// Bulk User Import Sub-Resource
router.get('/import/template', AdminController.downloadImportTemplate);
router.post('/import/preview', uploadSingleImportFile, AdminController.previewBulkImport);
router.post('/import/confirm', AdminController.confirmBulkImport);
router.post('/import/error-report', AdminController.downloadImportErrors);

// Email Infrastructure Diagnostics & Testing Sub-Resource
router.get('/email/status', AdminController.getEmailStatus);
router.post('/email/test', testEmailLimiter, AdminController.sendTestEmail);

// Category Management Sub-Resource
router.get('/categories', CategoryController.getAllCategories);
router.post('/categories', validateCategoryCreationRules, CategoryController.createCategory);
router.get('/categories/:id', CategoryController.getCategoryById);
router.put('/categories/:id', validateCategoryUpdateRules, CategoryController.updateCategory);
router.patch('/categories/:id', validateCategoryUpdateRules, CategoryController.updateCategory);
router.patch('/categories/:id/status', CategoryController.updateStatus);
router.delete('/categories/:id', CategoryController.deleteCategory);

// Complaint Management Sub-Resource (Full Administrative Oversight)
router.get('/complaints', validateStaffComplaintQueryRules, StaffController.getStaffComplaints);
router.get('/complaints/:id', validateComplaintIdRules, StaffController.getComplaintById);

export default router;
