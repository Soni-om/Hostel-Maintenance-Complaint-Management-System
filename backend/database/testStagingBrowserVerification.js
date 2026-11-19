/**
 * HostelCare — Staging Browser Automation & Verification
 * Launches native Google Chrome to verify the live staging web application:
 * Target: https://staging-backend-staging-7fe32b90.up.railway.app
 * Captures clean high-resolution screenshots without private secrets.
 */

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'https://staging-backend-staging-7fe32b90.up.railway.app';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function runBrowserVerification() {
  console.log('========================================================================');
  console.log('  HOSTELCARE — STAGING BROWSER E2E AUTOMATION & SCREENSHOTS');
  console.log(`  Target URL: ${BASE_URL}`);
  console.log('========================================================================\n');

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1400,900']
  });

  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 }
  });

  const page = await context.newPage();

  try {
    // 1. Landing Page
    console.log('1. Loading Staging Landing Page...');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(2000);
    const landingPath = path.join(SCREENSHOT_DIR, 'staging_01_landing_page.png');
    await page.screenshot({ path: landingPath, fullPage: false });
    console.log(`✓ Captured Landing Page: ${landingPath}`);

    // 2. Admin Login Page
    console.log('\n2. Navigating to Login Page...');
    await page.goto(`${BASE_URL}/pages/auth/login.html`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(1500);
    const loginPagePath = path.join(SCREENSHOT_DIR, 'staging_02_login_page.png');
    await page.screenshot({ path: loginPagePath });
    console.log(`✓ Captured Login Page: ${loginPagePath}`);

    // Fill Admin Credentials
    console.log('\n3. Performing Admin Authentication...');
    await page.fill('#email', 'admin.chief001');
    await page.fill('#password', 'Password@123');
    await page.click('button[type="submit"]');

    // Wait for Dashboard
    await page.waitForURL('**/pages/admin/dashboard.html', { timeout: 25000 });
    await page.waitForTimeout(3000);
    const adminDashPath = path.join(SCREENSHOT_DIR, 'staging_03_admin_dashboard.png');
    await page.screenshot({ path: adminDashPath });
    console.log(`✓ Captured Admin Dashboard: ${adminDashPath}`);

    // 4. Admin User Management Directory
    console.log('\n4. Navigating to User Management Directory...');
    await page.goto(`${BASE_URL}/pages/admin/users.html`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(3000);
    const adminUsersPath = path.join(SCREENSHOT_DIR, 'staging_04_admin_user_directory.png');
    await page.screenshot({ path: adminUsersPath });
    console.log(`✓ Captured Admin User Directory: ${adminUsersPath}`);

    // 5. Password Setup Token Verification Page
    console.log('\n5. Inspecting Password Setup Interface...');
    await page.goto(`${BASE_URL}/pages/auth/setup-password.html?token=invalid_sample_token_demonstrating_tamper_defense`, {
      waitUntil: 'domcontentloaded',
      timeout: 25000
    });
    await page.waitForTimeout(2500);
    const setupPwdPath = path.join(SCREENSHOT_DIR, 'staging_05_password_setup_tamper_defense.png');
    await page.screenshot({ path: setupPwdPath });
    console.log(`✓ Captured Password Setup Tamper Defense: ${setupPwdPath}`);

    console.log('\n========================================================================');
    console.log('✓ ALL 5 STAGING BROWSER SCREENSHOTS CAPTURED SUCCESSFULLY!');
    console.log('========================================================================\n');
  } catch (err) {
    console.error('Browser Automation Error:', err.message);
    const errorPath = path.join(SCREENSHOT_DIR, 'staging_error.png');
    await page.screenshot({ path: errorPath }).catch(() => {});
    throw err;
  } finally {
    await browser.close();
  }
}

runBrowserVerification().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
