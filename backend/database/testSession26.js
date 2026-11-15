/**
 * Session 26 Verification Script
 * Validates:
 * 1. POST /api/v1/auth/register is disabled (returns 403 Forbidden with REGISTRATION_DISABLED code)
 * 2. Admin user provisioning validation middleware allows 'student' and 'staff' but blocks 'admin'
 * 3. Frontend HTML structure for index.html, login.html, register.html, dashboard.html
 */

import express from 'express';
import authRoutes from '../src/routes/authRoutes.js';
import { validateUserProvisioningRules } from '../src/middleware/validationMiddleware.js';
import fs from 'fs';
import path from 'path';

let passed = 0;
let failed = 0;

function assert(condition, testName, detail = '') {
  if (condition) {
    console.log(`[PASS] ${testName}`);
    if (detail) console.log(`       Evidence: ${detail}`);
    passed++;
  } else {
    console.error(`[FAIL] ${testName}`);
    if (detail) console.error(`       Detail: ${detail}`);
    failed++;
  }
}

async function runTests() {
  console.log('========================================================================');
  console.log('  HOSTELCARE — SESSION 26 AUTH & PROVISIONING VERIFICATION');
  console.log('========================================================================\n');

  // TEST 1: authRoutes /register endpoint returns 403 REGISTRATION_DISABLED
  console.log('--- SECTION 1: PUBLIC REGISTRATION ROUTE HARDENING ---');
  {
    const req = { method: 'POST', url: '/register', body: { name: 'Test', email: 'test@student.test' } };
    let statusSent = null;
    let jsonSent = null;
    const res = {
      status(code) {
        statusSent = code;
        return this;
      },
      json(payload) {
        jsonSent = payload;
        return this;
      }
    };

    // Find the route handler directly from authRoutes stack
    const registerLayer = authRoutes.stack.find(layer => layer.route && layer.route.path === '/register');
    assert(registerLayer !== undefined, 'Route POST /register exists in authRoutes stack');

    // Execute the handler
    const handler = registerLayer.route.stack[0].handle;
    handler(req, res);

    assert(statusSent === 403, 'POST /register returns HTTP 403 Forbidden', `Status: ${statusSent}`);
    assert(jsonSent && jsonSent.code === 'REGISTRATION_DISABLED', 'Returns code: REGISTRATION_DISABLED', JSON.stringify(jsonSent));
    assert(jsonSent && jsonSent.success === false, 'Returns success: false');
  }

  // TEST 2: Validation Middleware for User Provisioning
  console.log('\n--- SECTION 2: ADMIN PROVISIONING VALIDATION RULES ---');
  {
    // Test role custom validator
    const roleRule = validateUserProvisioningRules.find(r => r.builder && r.builder.fields && r.builder.fields.includes('role'));
    assert(roleRule !== undefined, "Validation rule for 'role' exists in validateUserProvisioningRules");

    // We can simulate validation by running an express mock app with validateUserProvisioningRules
    const testApp = express();
    testApp.use(express.json());
    testApp.post('/test-provision', validateUserProvisioningRules, (req, res) => {
      res.status(200).json({ success: true, message: 'Validation passed' });
    });

    // Helper to simulate request via express router
    const simulateReq = (body) => {
      return new Promise((resolve) => {
        const req = {
          method: 'POST',
          url: '/test-provision',
          headers: { 'content-type': 'application/json' },
          body
        };
        let statusCode = 200;
        let responseBody = null;
        const res = {
          status(code) { statusCode = code; return this; },
          json(data) { responseBody = data; resolve({ statusCode, responseBody }); },
          setHeader() {},
          getHeader() { return 'application/json'; }
        };
        testApp.handle(req, res, () => {
          resolve({ statusCode: 404, responseBody: { message: 'Not found' } });
        });
      });
    };

    // 2a. Reject 'admin' role
    const resAdmin = await simulateReq({
      name: 'Super Admin',
      email: 'admin.new@hostelcare.test',
      password: 'SecurePassword123!',
      role: 'admin'
    });
    assert(resAdmin.statusCode === 400, "Role 'admin' is rejected with HTTP 400", `Status: ${resAdmin.statusCode}`);
    const adminErrMsg = JSON.stringify(resAdmin.responseBody);
    assert(adminErrMsg.includes('Administrator accounts are strictly system-seeded'), 'Error message states admin accounts are strictly system-seeded', adminErrMsg);

    // 2b. Reject invalid role 'manager'
    const resInvalid = await simulateReq({
      name: 'Manager User',
      email: 'mgr@hostelcare.test',
      password: 'SecurePassword123!',
      role: 'manager'
    });
    assert(resInvalid.statusCode === 400, "Invalid role 'manager' is rejected with HTTP 400", `Status: ${resInvalid.statusCode}`);

    // 2c. Accept 'student' role
    const resStudent = await simulateReq({
      name: 'Aarav Sharma',
      email: 'aarav.sharma@hostelcare.test',
      password: 'StudentPassword123!',
      role: 'student',
      hostel_block: 'Block A',
      room_number: '101'
    });
    assert(resStudent.statusCode === 200, "Role 'student' passes validation successfully", `Status: ${resStudent.statusCode}`);

    // 2d. Accept 'staff' role
    const resStaff = await simulateReq({
      name: 'Ramesh Kumar',
      email: 'ramesh.electrician@hostelcare.test',
      password: 'StaffPassword123!',
      role: 'staff',
      staff_designation: 'Electrician'
    });
    assert(resStaff.statusCode === 200, "Role 'staff' passes validation successfully", `Status: ${resStaff.statusCode}`);
  }

  // TEST 3: Frontend Files Verification
  console.log('\n--- SECTION 3: FRONTEND FILES AUDIT ---');
  {
    const rootDir = path.resolve('.');
    
    // 3a. index.html contains institutional portal design and 3 role cards
    const indexHtml = fs.readFileSync(path.join(rootDir, 'frontend', 'index.html'), 'utf8');
    assert(indexHtml.includes('Student Portal'), 'index.html has Student Portal card');
    assert(indexHtml.includes('Hostel Staff Portal'), 'index.html has Hostel Staff Portal card');
    assert(indexHtml.includes('Administrator Portal'), 'index.html has Administrator Portal card');
    assert(indexHtml.includes('login.html?portal=student'), 'index.html links to login.html?portal=student');
    assert(indexHtml.includes('login.html?portal=staff'), 'index.html links to login.html?portal=staff');
    assert(indexHtml.includes('login.html?portal=admin'), 'index.html links to login.html?portal=admin');
    assert(!indexHtml.includes('Student Registration'), 'index.html has zero public student registration links');
    assert(indexHtml.includes('#1769D2') || indexHtml.includes('--primary-blue'), 'index.html uses institutional blue color palette');

    // 3b. login.html handles role badge and removes public registration
    const loginHtml = fs.readFileSync(path.join(rootDir, 'frontend', 'pages', 'auth', 'login.html'), 'utf8');
    assert(!loginHtml.includes('register.html'), 'login.html has zero links to register.html');
    assert(loginHtml.includes('Hostel Administration'), 'login.html informs users accounts are provisioned by Administration');
    assert(loginHtml.includes('portal') && loginHtml.includes('student'), 'login.html contains portal role handling logic');

    // 3c. register.html is closed
    const registerHtml = fs.readFileSync(path.join(rootDir, 'frontend', 'pages', 'auth', 'register.html'), 'utf8');
    assert(registerHtml.includes('Public Registration Closed'), 'register.html states Public Registration Closed');
    assert(!registerHtml.includes('<form id="register-form"'), 'register.html has no active self-registration form');

    // 3d. legacy landing preserved
    const legacyLanding = fs.readFileSync(path.join(rootDir, 'frontend', 'pages', 'legacy', 'landing.html'), 'utf8');
    assert(legacyLanding.length > 500, 'frontend/pages/legacy/landing.html exists and is preserved');

    // 3e. admin dashboard provisioning modal
    const adminDashboard = fs.readFileSync(path.join(rootDir, 'frontend', 'pages', 'admin', 'dashboard.html'), 'utf8');
    assert(adminDashboard.includes('Controlled Account Provisioning'), 'Admin dashboard modal title updated');
    assert(adminDashboard.includes('value="student"'), 'Admin dashboard modal includes Student Resident option');
    assert(adminDashboard.includes('value="staff"'), 'Admin dashboard modal includes Hostel Staff option');
    assert(adminDashboard.includes('toggleProvisionRoleFields'), 'Admin dashboard includes dynamic field toggle function');
  }

  console.log('\n========================================================================');
  console.log(`  SESSION 26 VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('========================================================================');
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('Test execution exception:', err);
  process.exit(1);
});
