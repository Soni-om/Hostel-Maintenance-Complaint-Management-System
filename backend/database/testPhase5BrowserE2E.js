/**
 * HostelCare — Phase 5 Real Browser Automation Suite
 * Uses Playwright with local Chrome against live staging frontend:
 * https://staging-backend-staging-7fe32b90.up.railway.app
 */

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'assert';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'https://staging-backend-staging-7fe32b90.up.railway.app';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

console.log('========================================================================');
console.log('  HOSTELCARE — PHASE 5 REAL BROWSER E2E AUTOMATION SUITE');
console.log(`  Target Frontend: ${BASE_URL}`);
console.log(`  Browser Binary: ${CHROME_PATH}`);
console.log('========================================================================\n');

let passCount = 0;
let failCount = 0;
const results = [];

async function step(id, name, fn) {
  try {
    await fn();
    console.log(`[PASS] ${id}: ${name}`);
    passCount++;
    results.push({ id, name, status: 'PASS' });
  } catch (err) {
    console.error(`[FAIL] ${id}: ${name}`);
    console.error(`       Error: ${err.message}`);
    failCount++;
    results.push({ id, name, status: 'FAIL', error: err.message });
  }
}

async function runBrowserTests() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }
  });

  const page = await context.newPage();

  try {
    // 1. Student Login via Username
    await step('B01', 'Student Login via Institutional Username', async () => {
      await page.goto(`${BASE_URL}/pages/auth/login.html`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'student.rahul001');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/student/dashboard.html', { timeout: 10000 });
      assert.ok(page.url().includes('student/dashboard.html'));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01_student_dashboard.png') });
    });

    // 2. Student Dashboard & Default Avatar Verification
    await step('B02', 'Student Dashboard Header & Identity Display', async () => {
      await page.waitForSelector('#user-display-name', { state: 'visible', timeout: 5000 });
      const name = await page.textContent('#user-display-name');
      assert.ok(name.includes('Rahul Sharma'));
      const welcome = await page.textContent('#welcome-heading');
      assert.ok(welcome.includes('Rahul'));
    });

    // 3. Student Lodging Complaint Workflow
    await step('B03', 'Student Complaint Lodging & Duplicate Detection Workflow', async () => {
      await page.goto(`${BASE_URL}/pages/student/new-complaint.html`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#category_id', { state: 'visible', timeout: 5000 });
      await page.selectOption('#category_id', '5'); // Furniture / Room Repair
      await page.fill('#title', `Study Table Drawer Handle Detached ${Date.now()}`);
      await page.fill('#description', 'The right side drawer handle of my study table came off completely.');
      await page.click('#submit-btn');

      // If duplicate warning triggers, confirm to proceed
      try {
        await page.waitForSelector('#dup-warning-banner', { state: 'visible', timeout: 2000 });
        await page.click('#btn-confirm-duplicate');
      } catch (noDup) {
        // No duplicate, proceeds directly to success panel
      }

      await page.waitForSelector('#success-panel', { state: 'visible', timeout: 10000 });
      const ticketNum = await page.textContent('#success-ticket-number');
      assert.ok(ticketNum.startsWith('HC-'));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02_complaint_lodged.png') });
    });

    // Clear session for next role
    await page.evaluate(() => localStorage.clear());

    // 4. Staff Login via Email
    await step('B04', 'Staff Login via Email Address', async () => {
      await page.goto(`${BASE_URL}/pages/auth/login.html`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'sunita.supervisor@hostelcare.edu');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/staff/dashboard.html', { timeout: 10000 });
      assert.ok(page.url().includes('staff/dashboard.html'));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03_staff_dashboard.png') });
    });

    // 5. Staff Dashboard & Identity Verification
    await step('B05', 'Staff Dashboard Header & Identity Verification', async () => {
      await page.waitForSelector('#user-display-name', { state: 'visible', timeout: 5000 });
      const headerName = await page.textContent('#user-display-name');
      assert.ok(headerName.includes('Sunita Sharma'));
    });

    // Clear session for next role
    await page.evaluate(() => localStorage.clear());

    // 6. Admin Login via Username
    await step('B06', 'Admin Login via Institutional Username', async () => {
      await page.goto(`${BASE_URL}/pages/auth/login.html`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'admin.chief001');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/admin/dashboard.html', { timeout: 10000 });
      assert.ok(page.url().includes('admin/dashboard.html'));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04_admin_dashboard.png') });
    });

    // 7. Admin Dashboard Analytics & Overview Metrics
    await step('B07', 'Admin Dashboard Analytics & Statistical Overview', async () => {
      await page.waitForSelector('#kpi-total-complaints', { state: 'visible', timeout: 5000 });
      const totalComplaints = await page.textContent('#kpi-total-complaints');
      assert.ok(!isNaN(parseInt(totalComplaints, 10)));
      const studentsCount = await page.textContent('#kpi-students-count');
      assert.ok(!isNaN(parseInt(studentsCount, 10)));
      const staffCount = await page.textContent('#kpi-staff-count');
      assert.ok(!isNaN(parseInt(staffCount, 10)));
    });

    // 8. Admin Single User Provisioning Modal
    await step('B08', 'Admin Controlled Student & Staff Account Provisioning Form', async () => {
      await page.evaluate(() => window.openProvisionModal && window.openProvisionModal());
      await page.waitForSelector('#modal-provision-staff', { state: 'visible', timeout: 5000 });
      
      const roleSelect = await page.$('#provision-role');
      assert.ok(roleSelect !== null);
      
      await page.evaluate(() => window.closeProvisionModal && window.closeProvisionModal());
      await page.waitForSelector('#modal-provision-staff', { state: 'hidden', timeout: 5000 });
    });

    // 9. Admin Bulk User Import Modal & Template Interface
    await step('B09', 'Admin Bulk Import Modal & Template Interface', async () => {
      await page.evaluate(() => window.openBulkImportModal && window.openBulkImportModal());
      await page.waitForSelector('#modal-bulk-import', { state: 'visible', timeout: 5000 });
      
      const roleSelector = await page.$('#bulk-import-role');
      assert.ok(roleSelector !== null);
      
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05_bulk_import_modal.png') });
      await page.evaluate(() => window.closeBulkImportModal && window.closeBulkImportModal());
      await page.waitForSelector('#modal-bulk-import', { state: 'hidden', timeout: 5000 });
    });

    // 10. Password Setup Page (Invalid Token Warning)
    await step('B10', 'Password Setup Page Rejects Invalid / Expired Tokens', async () => {
      await page.goto(`${BASE_URL}/pages/auth/setup-password.html?token=invalid-fake-token-123`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#state-error', { state: 'visible', timeout: 5000 });
      const alertText = await page.textContent('#error-message-text');
      assert.ok(alertText.toLowerCase().includes('invalid') || alertText.toLowerCase().includes('expired'));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06_setup_password_warning.png') });
    });

  } finally {
    await browser.close();
  }

  console.log('\n========================================================================');
  console.log(`  REAL BROWSER E2E RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
  console.log(`  Screenshots saved to: ${SCREENSHOT_DIR}`);
  console.log('========================================================================\n');

  if (failCount > 0) process.exit(1);
}

runBrowserTests().catch(err => {
  console.error('Fatal Browser Test Error:', err);
  process.exit(1);
});
