/**
 * HostelCare — Authentication Routes
 * Public routing endpoints for User Registration and Authentication
 */

import { Router } from 'express';
import AuthController from '../controllers/authController.js';
import { validateRegistrationRules, validateLoginRules } from '../middleware/validationMiddleware.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

/**
 * @route   POST /api/auth/register or /api/v1/auth/register
 * @desc    Public student self-registration disabled per institutional security policy
 * @access  Disabled / Restricted (Student accounts must be provisioned by Admin)
 */
router.post('/register', (req, res) => {
  return res.status(403).json({
    success: false,
    code: 'REGISTRATION_DISABLED',
    message: 'Public student self-registration is disabled per institutional security policy. Student resident accounts must be provisioned directly by an authorized Hostel Administrator.'
  });
});

/**
 * @route   POST /api/auth/login or /api/v1/auth/login
 * @desc    User login & JWT token issuance
 * @access  Public
 */
router.post('/login', validateLoginRules, AuthController.login);

/**
 * @route   GET /api/auth/me or /api/v1/auth/me
 * @desc    Get currently authenticated user's profile
 * @access  Protected (Student, Staff, Admin)
 */
router.get('/me', requireAuth, AuthController.getMe);

/**
 * @route   POST /api/auth/logout or /api/v1/auth/logout
 * @desc    Client logout acknowledgment
 * @access  Public / Authenticated
 */
router.post('/logout', AuthController.logout);

export default router;
