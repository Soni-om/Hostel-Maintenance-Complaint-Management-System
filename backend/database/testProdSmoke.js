import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  console.log('Navigating to live production login page...');
  await page.goto('https://hostel-maintenance-complaint-manage.vercel.app/login', { waitUntil: 'networkidle' });
  await page.fill('#email', 'student.rahul001');
  await page.fill('#password', 'Password@123');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/dashboard**', { timeout: 15000 });
  console.log('Production Student Login Redirected to:', page.url());
  await page.waitForSelector('#user-display-name', { state: 'visible', timeout: 5000 });
  const name = await page.textContent('#user-display-name');
  console.log('Production User Display Name:', name.trim());
  await page.screenshot({ path: path.join(__dirname, 'screenshots', 'prod_student_dashboard.png') });
  await browser.close();
  console.log('✓ Live production real browser smoke test passed!');
}

main().catch(e => {
  console.error('Browser Test Failed:', e);
  process.exit(1);
});
