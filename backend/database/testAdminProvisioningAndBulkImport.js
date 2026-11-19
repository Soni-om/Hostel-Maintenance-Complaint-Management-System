/**
 * HostelCare — Phase 5.2 Admin Provisioning & Bulk Import Verification Suite
 * Tests actual single-user provisioning (Student & Staff), auto-username generation,
 * login verification, small batch spreadsheet import, and duplicate handling on live production.
 */

import assert from 'assert';

const API_BASE = 'https://backend-production-84d31806.up.railway.app';

console.log('========================================================================');
console.log('  HOSTELCARE — PHASE 5.2 ADMIN PROVISIONING & BULK IMPORT AUDIT');
console.log(`  Target Backend: ${API_BASE}`);
console.log('========================================================================\n');

async function api(path, options = {}) {
  const url = `${API_BASE}${path}`;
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

async function runAudit() {
  // 1. Authenticate as Admin
  console.log('1. Authenticating as Admin (admin.chief001)...');
  const loginRes = await api('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: 'admin.chief001', password: 'Password@123' })
  });
  assert.strictEqual(loginRes.status, 200, 'Admin login must return HTTP 200');
  const adminToken = loginRes.data.token;
  console.log('✓ Admin Authenticated successfully. Token obtained.');

  // 2. Provision synthetic Student account
  const timestamp = Date.now();
  const synthStudentEmail = `synth.student.${timestamp}@hostelcare.internal`;
  console.log(`\n2. Provisioning synthetic Student account: ${synthStudentEmail}...`);
  const createStudentRes = await api('/api/v1/admin/users', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Synthetic Student FiveTwo',
      email: synthStudentEmail,
      password: 'Password@123',
      role: 'student',
      hostel_block: 'Block B (South Wing)',
      room_number: 'B-301',
      phone: '9876543220'
    })
  });
  assert.strictEqual(createStudentRes.status, 201, 'Must return HTTP 201 Created');
  const createdStudent = createStudentRes.data.user;
  console.log(`✓ Student Created: ID ${createdStudent.id}, Username: '${createdStudent.username}', Role: ${createdStudent.role}`);
  assert.ok(createdStudent.username.startsWith('student.'), 'Auto-generated username must start with student.');
  assert.strictEqual(createdStudent.onboarding_status, 'pending', 'Onboarding status must be pending');

  // 3. Provision synthetic Staff account
  const synthStaffEmail = `synth.staff.${timestamp}@hostelcare.internal`;
  console.log(`\n3. Provisioning synthetic Staff account: ${synthStaffEmail}...`);
  const createStaffRes = await api('/api/v1/admin/users', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      name: 'Synthetic Staff FiveTwo',
      email: synthStaffEmail,
      password: 'Password@123',
      role: 'staff',
      staff_designation: 'Maintenance Technician',
      hostel_block: 'Block A (North Wing)',
      phone: '9876543221'
    })
  });
  assert.strictEqual(createStaffRes.status, 201, 'Must return HTTP 201 Created');
  const createdStaff = createStaffRes.data.user;
  console.log(`✓ Staff Created: ID ${createdStaff.id}, Username: '${createdStaff.username}', Role: ${createdStaff.role}`);
  assert.ok(createdStaff.username.startsWith('staff.'), 'Auto-generated username must start with staff.');
  assert.strictEqual(createdStaff.onboarding_status, 'pending', 'Onboarding status must be pending');

  // 4. Verify login using newly created accounts
  console.log('\n4. Verifying dual login with newly created accounts...');
  const studentLoginRes = await api('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: createdStudent.username, password: 'Password@123' })
  });
  assert.strictEqual(studentLoginRes.status, 200, 'Student must be able to log in with auto-generated username');
  console.log(`✓ Student successfully logged in with '${createdStudent.username}'!`);

  const staffLoginRes = await api('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier: createdStaff.username, password: 'Password@123' })
  });
  assert.strictEqual(staffLoginRes.status, 200, 'Staff must be able to log in with auto-generated username');
  console.log(`✓ Staff successfully logged in with '${createdStaff.username}'!`);

  // 5. Test small synthetic bulk import
  console.log('\n5. Testing transactional bulk import with duplicate detection...');
  const batchEmail1 = `batch.p52.alpha.${timestamp}@hostelcare.internal`;
  const batchEmail2 = `batch.p52.beta.${timestamp}@hostelcare.internal`;

  const importBatch = [
    {
      name: 'Batch Resident Alpha',
      email: batchEmail1,
      hostel_block: 'Block A (North Wing)',
      room_number: '108',
      isValid: true
    },
    {
      name: 'Batch Resident Beta',
      email: batchEmail2,
      hostel_block: 'Block B (South Wing)',
      room_number: '208',
      isValid: true
    }
  ];

  const importRes = await api('/api/v1/admin/import/confirm', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      role: 'student',
      filename: 'p52_synthetic_import.xlsx',
      rows: importBatch
    })
  });
  assert.strictEqual(importRes.status, 200, 'Import confirm must return HTTP 200');
  assert.strictEqual(importRes.data.successCount, 2, 'Both rows must import successfully');
  assert.strictEqual(importRes.data.failureCount, 0, 'Zero failures expected on first run');
  console.log(`✓ Successfully imported 2 batch accounts! Job ID: ${importRes.data.jobId}`);

  // 6. Test duplicate rejection in bulk import
  console.log('\n6. Testing duplicate row rejection in bulk import...');
  const duplicateBatch = [
    {
      name: 'Duplicate Alpha Attempt',
      email: batchEmail1, // Duplicate
      hostel_block: 'Block A (North Wing)',
      room_number: '108',
      isValid: true
    }
  ];

  const dupRes = await api('/api/v1/admin/import/confirm', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      role: 'student',
      filename: 'p52_dup_test.xlsx',
      rows: duplicateBatch
    })
  });
  assert.strictEqual(dupRes.status, 200, 'Endpoint returns 200 with row-level failure reports');
  assert.strictEqual(dupRes.data.successCount, 0, 'Duplicate row must not be imported');
  assert.strictEqual(dupRes.data.failureCount, 1, 'Duplicate row must be reported as a failure');
  console.log(`✓ Duplicate rejection verified! Rejection details: ${dupRes.data.errors[0]?.error}`);

  console.log('\n========================================================================');
  console.log('  PHASE 5.2 ADMIN PROVISIONING & BULK IMPORT AUDIT PASSED 100%');
  console.log('========================================================================\n');
}

runAudit().catch(err => {
  console.error('Audit Failure:', err);
  process.exit(1);
});
