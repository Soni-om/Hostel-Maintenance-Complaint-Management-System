/**
 * HostelCare — Staging Live API Full Regression & Verification Runner
 * Runs live API integration tests against the isolated Railway Staging Backend:
 * Target: https://staging-backend-staging-7fe32b90.up.railway.app
 */

const BASE_URL = 'https://staging-backend-staging-7fe32b90.up.railway.app';
let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    Error: ${err.message}`);
    failed++;
  }
}

async function main() {
  console.log('========================================================================');
  console.log('  HOSTELCARE — STAGING LIVE API FULL REGRESSION & VERIFICATION');
  console.log(`  Target Backend: ${BASE_URL}`);
  console.log('========================================================================\n');

  // 1. Healthcheck
  console.log('--- 1. Health & Database Probe ---');
  await runTest('H01: Staging backend reports healthy status on /api/health', async () => {
    const res = await fetch(`${BASE_URL}/api/health`).then(r => r.json());
    if (res.status !== 'healthy' || res.environment !== 'staging') {
      throw new Error(`Unexpected health response: ${JSON.stringify(res)}`);
    }
  });

  await runTest('H02: Staging connects to dedicated hostelcare_staging MySQL database', async () => {
    const res = await fetch(`${BASE_URL}/api/health`).then(r => r.json());
    if (res.database?.database !== 'hostelcare_staging') {
      throw new Error(`Connected to wrong DB: ${res.database?.database}`);
    }
  });

  // 2. Authentication
  console.log('\n--- 2. Role & Identifier Authentication ---');
  let adminToken = '';
  let adminUser = null;

  await runTest('A01: Admin login with email identifier succeeds', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin@hostelcare.edu', password: 'Password@123' })
    }).then(r => r.json());

    if (!res.success || !res.token || res.user?.role !== 'admin') {
      throw new Error(`Login failed: ${res.message || JSON.stringify(res)}`);
    }
    adminToken = res.token;
    adminUser = res.user;
  });

  await runTest('A02: Admin login with username identifier (admin.chief001) succeeds', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin.chief001', password: 'Password@123' })
    }).then(r => r.json());

    if (!res.success || !res.token) {
      throw new Error(`Username login failed: ${res.message || JSON.stringify(res)}`);
    }
  });

  let staffToken = '';
  await runTest('A03: Staff login with username identifier (staff.sunita001) succeeds', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'staff.sunita001', password: 'Password@123' })
    }).then(r => r.json());

    if (!res.success || res.user?.role !== 'staff') {
      throw new Error(`Staff login failed: ${res.message || JSON.stringify(res)}`);
    }
    staffToken = res.token;
  });

  let studentToken = '';
  await runTest('A04: Student login with username identifier (student.rahul001) succeeds', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'student.rahul001', password: 'Password@123' })
    }).then(r => r.json());

    if (!res.success || res.user?.role !== 'student') {
      throw new Error(`Student login failed: ${res.message || JSON.stringify(res)}`);
    }
    studentToken = res.token;
  });

  // 3. User Provisioning & Setup Token Lifecycle
  console.log('\n--- 3. User Provisioning & Setup Token Lifecycle ---');
  const synthTs = Date.now();
  const synthEmail = `staging.resident.${synthTs}@synthetic-test.edu`;
  let provisionedStudent = null;

  await runTest('U01: Admin provisions synthetic Student account with valid password & name', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        name: 'Synthetic Resident Staging Alpha',
        email: synthEmail,
        password: 'Password@123',
        role: 'student',
        room_number: 'B-204',
        hostel_block: 'Block-B'
      })
    }).then(r => r.json());

    if (!res.success || !res.user?.id) {
      throw new Error(`Provisioning failed: ${res.message || JSON.stringify(res)}`);
    }
    provisionedStudent = res.user;
  });

  await runTest('U02: Duplicate student email provisioning is rejected with HTTP 409', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        name: 'Duplicate Student Attempt',
        email: synthEmail,
        password: 'Password@123',
        role: 'student',
        room_number: 'B-205'
      })
    });

    if (res.status !== 409) {
      throw new Error(`Expected HTTP 409, got ${res.status}`);
    }
  });

  await runTest('U03: Malformed or invalid setup token verification returns HTTP 400', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/auth/verify-setup-token?token=invalid_malformed_token_12345`);
    const data = await res.json();
    if (res.status !== 400 || data.valid !== false) {
      throw new Error(`Expected valid: false on malformed token, got: ${JSON.stringify(data)}`);
    }
  });

  await runTest('U04: Resend invitation generates fresh token and outbox row', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/admin/users/${provisionedStudent.id}/resend-invite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      }
    }).then(r => r.json());

    if (!res.success || !res.outbox_id) {
      throw new Error(`Resend invite failed: ${res.message || JSON.stringify(res)}`);
    }
  });

  // 4. Bulk Spreadsheet Import
  console.log('\n--- 4. Bulk Spreadsheet Import ---');
  await runTest('B01: Download student bulk import template produces valid non-empty buffer', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/admin/import/template?role=student`, {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    if (res.status !== 200) {
      throw new Error(`Failed to download template: HTTP ${res.status}`);
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 500) {
      throw new Error(`Template buffer too small: ${buf.byteLength} bytes`);
    }
  });

  // 5. Complaint Management Workflow
  console.log('\n--- 5. Complaint Management Workflow ---');
  let complaintId = null;

  await runTest('C01: Student files maintenance complaint with duplicate confirmation flag', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${studentToken}`
      },
      body: JSON.stringify({
        title: `Synthetic Staging Water Leak ${synthTs.toString().slice(-4)}`,
        description: 'Bathroom faucet dripping continuously in room B-204.',
        category_id: 1,
        location: 'Room B-204',
        confirm_duplicate: true
      })
    }).then(r => r.json());

    if (!res.success || !res.complaint?.id) {
      throw new Error(`Complaint submission failed: ${res.message || JSON.stringify(res)}`);
    }
    complaintId = res.complaint.id;
  });

  await runTest('C02: Staff views complaints queue', async () => {
    const listRes = await fetch(`${BASE_URL}/api/v1/staff/complaints`, {
      headers: { 'Authorization': `Bearer ${staffToken}` }
    }).then(r => r.json());

    if (!listRes.success || !Array.isArray(listRes.complaints)) {
      throw new Error(`Staff complaints fetch failed: ${JSON.stringify(listRes)}`);
    }
  });

  await runTest('C03: Staff updates complaint status to in_progress and resolved', async () => {
    // Update to in_progress
    const inProgRes = await fetch(`${BASE_URL}/api/v1/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${staffToken}`
      },
      body: JSON.stringify({ status: 'in_progress', comment: 'Assigned maintenance technician.' })
    }).then(r => r.json());

    if (!inProgRes.success) {
      throw new Error(`Status update to in_progress failed: ${inProgRes.message}`);
    }

    // Update to resolved
    const resRes = await fetch(`${BASE_URL}/api/v1/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${staffToken}`
      },
      body: JSON.stringify({ status: 'resolved', remarks: 'Replaced faulty rubber washer in bathroom basin.' })
    }).then(r => r.json());

    if (!resRes.success) {
      throw new Error(`Status update to resolved failed: ${resRes.message}`);
    }
  });

  // 6. Admin Dashboard Stats
  console.log('\n--- 6. Admin Analytics & Dashboard ---');
  await runTest('D01: Admin dashboard returns live system KPIs and stats', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/admin/stats`, {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    }).then(r => r.json());

    if (!res.stats?.complaints || !res.stats?.users) {
      throw new Error(`Invalid stats structure: ${JSON.stringify(res)}`);
    }
  });

  console.log('\n========================================================================');
  console.log(`STAGING REGRESSION RESULTS: ${passed} PASSED | ${failed} FAILED | TOTAL: ${passed + failed}`);
  console.log('========================================================================\n');

  if (failed > 0) process.exit(1);
}

main().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
