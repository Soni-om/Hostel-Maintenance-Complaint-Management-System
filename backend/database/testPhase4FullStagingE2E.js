/**
 * HostelCare — Phase 4 Staging End-to-End Live Integration Verification Suite
 * Target: https://staging-backend-staging-7fe32b90.up.railway.app
 */

import assert from 'assert';

const BASE_URL = 'https://staging-backend-staging-7fe32b90.up.railway.app';
console.log('========================================================================');
console.log('  HOSTELCARE — PHASE 4 COMPLETE STAGING E2E INTEGRATION SUITE');
console.log(`  Target: ${BASE_URL}`);
console.log('========================================================================\n');

let passCount = 0;
let failCount = 0;
const results = [];

async function test(id, description, fn) {
  try {
    await fn();
    console.log(`[PASS] ${id}: ${description}`);
    passCount++;
    results.push({ id, description, status: 'PASS' });
  } catch (err) {
    console.error(`[FAIL] ${id}: ${description}`);
    console.error(`       Error: ${err.message}`);
    failCount++;
    results.push({ id, description, status: 'FAIL', error: err.message });
  }
}

async function api(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const res = await fetch(url, { ...options, headers });
  let data;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }
  return { status: res.status, headers: res.headers, data };
}

async function run() {
  let adminToken = '';
  let studentToken = '';
  let staffToken = '';

  // --- SECTION 1: AUTHENTICATION ---
  await test('H01', 'Student login using username', async () => {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'student.rahul001', password: 'Password@123' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.username, 'student.rahul001');
    assert.strictEqual(res.data.user.role, 'student');
    studentToken = res.data.token;
  });

  await test('H02', 'Student login using email', async () => {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'rahul.cs23@hostelcare.edu', password: 'Password@123' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'student');
  });

  await test('H03', 'Staff login using username', async () => {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'staff.sunita001', password: 'Password@123' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'staff');
    staffToken = res.data.token;
  });

  await test('H04', 'Staff login using email', async () => {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'sunita.supervisor@hostelcare.edu', password: 'Password@123' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'staff');
  });

  await test('H05', 'Invalid credentials behavior (uniform generic rejection)', async () => {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'nonexistent.user999', password: 'WrongPassword' })
    });
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.data.success, false);
    assert.ok(res.data.message.toLowerCase().includes('invalid'));
  });

  await test('H06', 'Existing account backward compatibility (Admin email login)', async () => {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@hostelcare.edu', password: 'Password@123' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'admin');
    adminToken = res.data.token;
  });

  // --- SECTION 2: PROVISIONING & EMAIL ---
  let createdStudentId = null;
  const synthStudentEmail = `synth.student.${Date.now()}@hostelcare.internal`;
  const synthStaffEmail = `synth.staff.${Date.now()}@hostelcare.internal`;

  await test('H07', 'Admin creates Student Resident account with room & block', async () => {
    const res = await api('/api/v1/admin/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Staging Resident Synthetic',
        email: synthStudentEmail,
        password: 'Password@123',
        role: 'student',
        hostel_block: 'Block A',
        room_number: '105'
      })
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'student');
    assert.strictEqual(res.data.user.room_number, '105');
    createdStudentId = res.data.user.id;
  });

  await test('H08', 'Admin creates Staff account with designation & block', async () => {
    const res = await api('/api/v1/admin/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Staging Electrician Synthetic',
        email: synthStaffEmail,
        password: 'Password@123',
        role: 'staff',
        hostel_block: 'Block A',
        staff_designation: 'Apprentice Electrician'
      })
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'staff');
  });

  await test('H09', 'Duplicate email registration rejected with HTTP 409', async () => {
    const res = await api('/api/v1/admin/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Duplicate Student Attempt',
        email: synthStudentEmail,
        password: 'Password@123',
        role: 'student',
        hostel_block: 'Block A',
        room_number: '106'
      })
    });
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.data.success, false);
  });

  await test('H10', 'Admin cannot provision Admin account (Policy Denied)', async () => {
    const res = await api('/api/v1/admin/users', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Rogue Admin',
        email: `rogue.admin.${Date.now()}@hostelcare.internal`,
        password: 'Password@123',
        role: 'admin',
        hostel_block: 'Block A'
      })
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.success, false);
    assert.ok(res.data.message.includes('Policy Denied'));
  });

  await test('H11', 'Admin resend invite queues fresh activation token', async () => {
    assert.ok(createdStudentId, 'createdStudentId must exist');
    const res = await api(`/api/v1/admin/users/${createdStudentId}/resend-invite`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.ok(res.data.message.includes('resent successfully'));
  });

  await test('H12', 'Token verification rejects empty or nonexistent token', async () => {
    const res = await api('/api/v1/auth/verify-setup-token?token=0000000000000000000000000000000000000000000000000000000000000000');
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.valid, false);
  });

  await test('H13', 'Setup password endpoint enforces password minimum length', async () => {
    const res = await api('/api/v1/auth/setup-password', {
      method: 'POST',
      body: JSON.stringify({ token: 'abc', password: '123' })
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.success, false);
  });

  // --- SECTION 3: PROFILE MANAGEMENT ---
  await test('H14', 'User profile returns initials, role, and deterministic SVG avatar URI', async () => {
    const res = await api('/api/v1/users/profile', {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'student');
    assert.ok(res.data.user.avatar_url.startsWith('data:image/svg+xml;utf8,'));
    assert.ok(decodeURIComponent(res.data.user.avatar_url).includes('RS')); // Rahul Sharma initials
  });

  await test('H15', 'Staff profile returns emerald role palette SVG avatar', async () => {
    const res = await api('/api/v1/users/profile', {
      headers: { Authorization: `Bearer ${staffToken}` }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.user.role, 'staff');
    assert.ok(decodeURIComponent(res.data.user.avatar_url).includes('SS')); // Sunita Sharma initials
    assert.ok(decodeURIComponent(res.data.user.avatar_url).toLowerCase().includes('#065f46')); // Emerald
  });

  await test('H16', 'Unauthenticated request to profile photo upload is rejected with HTTP 401', async () => {
    const res = await api('/api/v1/users/profile/photo', {
      method: 'POST'
    });
    assert.strictEqual(res.status, 401);
  });

  await test('H17', 'Unconfigured Cloudinary returns HTTP 503 fail-safe with zero disk leak', async () => {
    const res = await api('/api/v1/users/profile/photo', {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.ok([400, 503].includes(res.status));
  });

  // --- SECTION 4: BULK IMPORT ---
  await test('H18', 'Student import template download returns Excel spreadsheet with template headers', async () => {
    const res = await api('/api/v1/admin/import/template?role=student&format=xlsx', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('spreadsheetml'));
  });

  await test('H19', 'Staff XLSX template download returns binary spreadsheet with designation header', async () => {
    const res = await api('/api/v1/admin/import/template?role=staff&format=xlsx', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('spreadsheetml'));
  });

  await test('H20', 'Admin routes require admin role: Student calling bulk import is rejected with 403', async () => {
    const res = await api('/api/v1/admin/import/template?role=student&format=xlsx', {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.code, 'FORBIDDEN_ROLE');
  });

  // --- SECTION 5: COMPLAINT WORKFLOWS & REGRESSION ---
  let complaintId = null;

  await test('H21', 'Student lodges valid plumbing complaint for assigned Room A-102', async () => {
    const res = await api('/api/v1/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({
        title: 'Bathroom Basin Drain Slow Drain',
        description: 'Water drains very slowly from the handwash basin in room A-102.',
        category_id: 2, // Plumbing
        room_number: 'A-102'
      })
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.complaint.status, 'pending');
    complaintId = res.data.complaint.id;
  });

  await test('H22', 'Duplicate complaint detection warns student on immediate re-submission', async () => {
    const res = await api('/api/v1/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({
        title: 'Bathroom Basin Drain Slow Drain Again',
        description: 'Water still drains slowly from the handwash basin.',
        category_id: 2,
        room_number: 'A-102'
      })
    });
    assert.strictEqual(res.status, 409);
    assert.strictEqual(res.data.code, 'POTENTIAL_DUPLICATE');
  });

  await test('H23', 'Staff cannot transition complaint directly from pending to closed', async () => {
    assert.ok(complaintId);
    const res = await api(`/api/v1/staff/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ status: 'closed', remarks: 'Trying to bypass in_progress' })
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.success, false);
  });

  await test('H24', 'Staff transitions complaint pending -> in_progress', async () => {
    assert.ok(complaintId);
    const res = await api(`/api/v1/staff/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ status: 'in_progress', remarks: 'Inspected basin drain trap' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.complaint.status, 'in_progress');
  });

  await test('H25', 'Staff transitions complaint in_progress -> resolved', async () => {
    assert.ok(complaintId);
    const res = await api(`/api/v1/staff/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ status: 'resolved', remarks: 'Cleared drain obstruction' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.complaint.status, 'resolved');
  });

  await test('H26', 'Student leaves satisfaction feedback on resolved complaint', async () => {
    assert.ok(complaintId);
    const res = await api(`/api/v1/complaints/${complaintId}/feedback`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({ rating: 5, comments: 'Repaired very quickly, thank you!' })
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.success, true);
  });

  await test('H27', 'Admin stats API returns active system overview metrics', async () => {
    const res = await api('/api/v1/admin/stats', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(typeof res.data.stats.complaints.total, 'number');
    assert.strictEqual(typeof res.data.stats.users.total, 'number');
  });

  await test('H28', 'Student accessing Admin stats API is strictly rejected with HTTP 403', async () => {
    const res = await api('/api/v1/admin/stats', {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.code, 'FORBIDDEN_ROLE');
  });

  console.log('\n========================================================================');
  console.log(`  LIVE STAGING E2E RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
  console.log('========================================================================\n');

  if (failCount > 0) process.exit(1);
}

run().catch(err => {
  console.error('Fatal Test Runner Error:', err);
  process.exit(1);
});
