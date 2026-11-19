/**
 * HostelCare — Phase 5.1 Post-Production Comprehensive Browser E2E Automation
 * Runs native Google Chrome against live production:
 * Frontend: https://hostel-maintenance-complaint-manage.vercel.app
 * Backend: https://backend-production-84d31806.up.railway.app
 */

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'assert';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'https://hostel-maintenance-complaint-manage.vercel.app';
const API_URL = 'https://backend-production-84d31806.up.railway.app';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

console.log('========================================================================');
console.log('  HOSTELCARE — PHASE 5.1 POST-PRODUCTION BROWSER VERIFICATION SUITE');
console.log(`  Target Frontend: ${BASE_URL}`);
console.log(`  Target Backend:  ${API_URL}`);
console.log(`  Browser Binary:  ${CHROME_PATH}`);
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
    // 1. Student Login using Username
    await step('B01', 'Student Login using Institutional Username (student.rahul001)', async () => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'student.rahul001');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/student/dashboard**', { timeout: 15000 });
      assert.ok(page.url().includes('student/dashboard'));
      await page.waitForSelector('#user-display-name', { state: 'visible', timeout: 5000 });
      const name = await page.textContent('#user-display-name');
      assert.ok(name.includes('Rahul Sharma'));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_01_student_username_login.png') });
    });

    // 2. Student Profile View & Deterministic SVG Avatar
    await step('B02', 'Student Profile View & Default Deterministic SVG Avatar Display', async () => {
      const avatarEl = await page.waitForSelector('#header-user-avatar', { state: 'visible', timeout: 5000 });
      const src = await avatarEl.getAttribute('src');
      assert.ok(src && src.startsWith('data:image/svg+xml'), 'Avatar must be an SVG Data URI');

      await page.click('#header-user-profile');
      await page.waitForSelector('#modal-user-profile', { state: 'visible', timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_02_student_profile_modal.png') });
      await page.click('button[onclick="ProfileModule.closeModal()"]');
    });

    // 3. Student Existing Complaint Workflow (Lodge Complaint & Duplicate Detection)
    await step('B03', 'Student Lodge Complaint & Duplicate Detection Workflow', async () => {
      await page.goto(`${BASE_URL}/pages/student/new-complaint.html`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#category_id', { state: 'visible', timeout: 5000 });
      await page.selectOption('#category_id', '5'); // Room Repair
      await page.fill('#title', `Table Drawer Alignment Fixed ${Date.now()}`);
      await page.fill('#description', 'The bottom drawer of my study desk does not slide shut completely.');
      await page.click('#submit-btn');

      // Check if duplicate banner appears, click confirm
      try {
        await page.waitForSelector('#duplicate-warning-banner', { state: 'visible', timeout: 3000 });
        await page.click('#btn-confirm-duplicate');
      } catch (noDup) {
        // Direct submission
      }

      await page.waitForSelector('#success-panel', { state: 'visible', timeout: 15000 });
      const ticketNum = await page.textContent('#success-ticket-number');
      assert.ok(ticketNum.startsWith('HC-'), 'Ticket number must follow HC- convention');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_03_student_complaint_ticket.png') });
    });

    await page.evaluate(() => localStorage.clear());

    // 4. Student Login using Email
    await step('B04', 'Student Login using Registered Email Address (rahul.cs23@hostelcare.edu)', async () => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'rahul.cs23@hostelcare.edu');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/student/dashboard**', { timeout: 15000 });
      assert.ok(page.url().includes('student/dashboard'));
    });

    await page.evaluate(() => localStorage.clear());

    // 5. Staff Login using Username
    await step('B05', 'Staff Login using Institutional Username (staff.sunita001)', async () => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'staff.sunita001');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/staff/dashboard**', { timeout: 15000 });
      assert.ok(page.url().includes('staff/dashboard'));
      await page.waitForSelector('#user-display-name', { state: 'visible', timeout: 5000 });
      const name = await page.textContent('#user-display-name');
      assert.ok(name.includes('Sunita Sharma'));
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_04_staff_dashboard.png') });
    });

    // 6. Staff Profile View & Emerald Initials Avatar
    await step('B06', 'Staff Profile View & Emerald Initials Avatar Display', async () => {
      const avatarEl = await page.waitForSelector('#header-user-avatar', { state: 'visible', timeout: 5000 });
      const src = await avatarEl.getAttribute('src');
      assert.ok(src && src.startsWith('data:image/svg+xml'));
      assert.ok(decodeURIComponent(src).includes('#065f46') || decodeURIComponent(src).includes('#065F46'), 'Staff avatar must use Emerald palette');
    });

    // 7. Staff Complaint Workflow (Review Assigned Maintenance Queue on Staff Dashboard)
    await step('B07', 'Staff Maintenance Queue & Assigned Tickets Workflow', async () => {
      await page.waitForSelector('#welcome-heading', { state: 'visible', timeout: 5000 });
      await page.waitForSelector('#queue-total-badge', { state: 'visible', timeout: 10000 });
      const badgeText = await page.textContent('#queue-total-badge');
      assert.ok(badgeText.includes('Ticket'), 'Staff dashboard queue badge must be populated');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_05_staff_complaints_list.png') });
    });

    await page.evaluate(() => localStorage.clear());

    // 8. Staff Login using Email
    await step('B08', 'Staff Login using Email Address (sunita.supervisor@hostelcare.edu)', async () => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'sunita.supervisor@hostelcare.edu');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/staff/dashboard**', { timeout: 15000 });
      assert.ok(page.url().includes('staff/dashboard'));
    });

    await page.evaluate(() => localStorage.clear());

    // 9. Admin Login using Username
    await step('B09', 'Admin Login using Institutional Username (admin.chief001)', async () => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'admin.chief001');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/admin/dashboard**', { timeout: 15000 });
      assert.ok(page.url().includes('admin/dashboard'));
      await page.waitForSelector('#user-display-name', { state: 'visible', timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_06_admin_dashboard.png') });
    });

    // 10. Admin Dashboard Analytics & KPI Statistics
    await step('B10', 'Admin Dashboard Analytics & Statistical Overview Verification', async () => {
      await page.waitForSelector('#kpi-total-complaints', { state: 'visible', timeout: 5000 });
      await page.waitForFunction(() => {
        const el = document.querySelector('#kpi-total-complaints');
        return el && el.textContent.trim() !== '0';
      }, { timeout: 10000 });
      const totalComplaints = await page.textContent('#kpi-total-complaints');
      assert.ok(parseInt(totalComplaints, 10) >= 12, 'Must display live database complaints count (>=12)');
    });

    // 11. Admin Single-User Provisioning Modal
    await step('B11', 'Admin Controlled Single-User Provisioning Modal & Form', async () => {
      await page.click('button[onclick="openProvisionModal()"]');
      await page.waitForSelector('#modal-provision-staff', { state: 'visible', timeout: 5000 });
      await page.waitForSelector('#provision-role', { state: 'visible', timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_07_admin_provision_modal.png') });
      await page.click('button[onclick="closeProvisionModal()"]');
    });

    // 12. Admin Bulk Import Modal & Template Interface
    await step('B12', 'Admin Bulk Import Modal, Dropzone & Template Downloads', async () => {
      await page.click('button[onclick="switchTab(\'users\')"]');
      await page.waitForSelector('#tab-pane-users', { state: 'visible', timeout: 5000 });
      await page.click('button[onclick="openBulkImportModal()"]');
      await page.waitForSelector('#modal-bulk-import', { state: 'visible', timeout: 5000 });
      await page.waitForSelector('#bulk-import-role', { state: 'visible', timeout: 5000 });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_08_admin_bulk_import_modal.png') });
      await page.click('button[onclick="closeBulkImportModal()"]');
    });

    await page.evaluate(() => localStorage.clear());

    // 13. Admin Login using Email
    await step('B13', 'Admin Login using Registered Email Address (admin@hostelcare.edu)', async () => {
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.fill('#email', 'admin@hostelcare.edu');
      await page.fill('#password', 'Password@123');
      await page.click('button[type="submit"]');

      await page.waitForURL('**/pages/admin/dashboard**', { timeout: 15000 });
      assert.ok(page.url().includes('admin/dashboard'));
    });

    await page.evaluate(() => localStorage.clear());

    // 14. Password Setup Workflow (Rejection of Invalid / Malformed Token)
    await step('B14', 'Password Setup Workflow Rejection of Invalid / Expired Token', async () => {
      await page.goto(`${BASE_URL}/setup-password?token=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#state-error', { state: 'visible', timeout: 10000 });
      const errorMsg = await page.textContent('#error-message-text');
      assert.ok(errorMsg.includes('invalid') || errorMsg.includes('expired'), 'Must display invalid/expired error state');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'p51_09_setup_password_rejection.png') });
    });

  } finally {
    await browser.close();
  }

  console.log('\n========================================================================');
  console.log(`  BROWSER VERIFICATION SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
  console.log('========================================================================\n');

  if (failCount > 0) process.exit(1);
}

runBrowserTests().catch(err => {
  console.error('Fatal Browser Suite Runner Error:', err);
  process.exit(1);
});
