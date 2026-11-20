import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 5055;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ROOT_DIR = path.resolve(__dirname, '..', '..');
const SCREENSHOT_DIR = path.resolve(ROOT_DIR, 'docs', 'design', 'screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

// 1. Setup static server
const app = express();
app.use(express.static(path.join(ROOT_DIR, 'frontend')));

// Mock health probe so status pills show Online
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    application: 'HostelCare',
    database: { status: 'connected', latencyMs: 2 }
  });
});

const server = app.listen(PORT, async () => {
  console.log(`Static server running on http://localhost:${PORT}`);

  try {
    const browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true
    });

    console.log('Chromium browser launched.');

    // Helper for taking screenshot
    async function capture(urlPath, filename, { width = 1280, height = 800, user = null } = {}) {
      const context = await browser.newContext({
        viewport: { width, height }
      });
      const page = await context.newPage();

      if (user) {
        await page.addInitScript((u) => {
          localStorage.setItem('hostelcare_token', 'mock_jwt_test_token_2026');
          localStorage.setItem('hostelcare_user', JSON.stringify(u));
        }, user);
      }

      const fullUrl = `http://localhost:${PORT}${urlPath}`;
      await page.goto(fullUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(600); // let animations settle

      const outPath = path.join(SCREENSHOT_DIR, filename);
      await page.screenshot({ path: outPath, fullPage: true });
      console.log(`✓ Captured: ${filename} (${width}x${height})`);
      await context.close();
    }

    // 1. Portal selection landing
    await capture('/', '01-portal-landing.png', { width: 1280, height: 800 });

    // 2. Login page desktop
    await capture('/pages/auth/login.html?portal=student', '02-login-desktop.png', { width: 1280, height: 800 });

    // 3. Login page mobile
    await capture('/pages/auth/login.html?portal=student', '03-login-mobile.png', { width: 390, height: 844 });

    // 4. Setup password page
    await capture('/pages/auth/setup-password.html', '04-setup-password.png', { width: 1280, height: 800 });

    // 5. Student Dashboard
    const studentUser = {
      id: 1,
      name: 'Rahul Sharma',
      email: 'rahul.cs23@hostelcare.edu',
      username: 'student.rahul001',
      role: 'student',
      hostel_block: 'Block A',
      room_number: '101'
    };
    await capture('/pages/student/dashboard.html', '05-student-dashboard.png', {
      width: 1280,
      height: 800,
      user: studentUser
    });

    // 6. Student New Complaint
    await capture('/pages/student/new-complaint.html', '06-student-new-complaint.png', {
      width: 1280,
      height: 800,
      user: studentUser
    });

    // 7. Student Complaints List
    await capture('/pages/student/complaints.html', '07-student-complaints-list.png', {
      width: 1280,
      height: 800,
      user: studentUser
    });

    // 8. Staff Dashboard
    const staffUser = {
      id: 2,
      name: 'Rajesh Kumar',
      email: 'rajesh.electrician@hostelcare.edu',
      username: 'staff.rajesh001',
      role: 'staff',
      staff_designation: 'Electrician'
    };
    await capture('/pages/staff/dashboard.html', '08-staff-dashboard.png', {
      width: 1280,
      height: 800,
      user: staffUser
    });

    // 9. Admin Dashboard (Desktop 1440px)
    const adminUser = {
      id: 3,
      name: 'Chief Warden Admin',
      email: 'admin@hostelcare.edu',
      username: 'admin.chief001',
      role: 'admin'
    };
    await capture('/pages/admin/dashboard.html', '09-admin-dashboard.png', {
      width: 1440,
      height: 900,
      user: adminUser
    });

    // 10. Admin Mobile (390px)
    await capture('/pages/admin/dashboard.html', '10-admin-mobile.png', {
      width: 390,
      height: 844,
      user: adminUser
    });

    // 11. Small Mobile (320px)
    await capture('/', '11-portal-mobile-320px.png', { width: 320, height: 568 });

    console.log('All 11 screenshots successfully captured.');
    await browser.close();
  } catch (err) {
    console.error('Error during screenshot capture:', err);
  } finally {
    server.close(() => {
      console.log('Server stopped.');
      process.exit(0);
    });
  }
});
