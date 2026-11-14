/**
 * HostelCare — Live Production End-to-End Verification Suite
 * Tests actual live Railway backend and Vercel frontend.
 */

const BACKEND_URL = 'https://backend-production-84d31806.up.railway.app';
const FRONTEND_URL = 'https://hostel-maintenance-complaint-manage.vercel.app';

let passed = 0;
let failed = 0;

function assert(condition, description, detail = '') {
  if (condition) {
    console.log(`  [✅ PASS] ${description}${detail ? ' — ' + detail : ''}`);
    passed++;
  } else {
    console.error(`  [❌ FAIL] ${description}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

async function request(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${BACKEND_URL}${endpoint}`;
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      'Origin': FRONTEND_URL,
      ...(options.token && { 'Authorization': `Bearer ${options.token}` }),
      ...options.headers
    },
    ...options
  });
  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    data = raw;
  }
  return { status: response.status, headers: response.headers, data };
}

async function runLiveVerification() {
  console.log('='.repeat(70));
  console.log('  HOSTELCARE — LIVE PRODUCTION VERIFICATION SUITE');
  console.log('  Backend : ' + BACKEND_URL);
  console.log('  Frontend: ' + FRONTEND_URL);
  console.log('='.repeat(70));

  // Group 1: Health Probes
  console.log('\n[Group 1: Live Infrastructure Health]');
  const healthRes = await request('/api/health');
  assert(healthRes.status === 200 && healthRes.data.status === 'healthy', 'Backend health check returns HTTP 200 healthy', `Environment: ${healthRes.data.environment}, DB Status: ${healthRes.data.database?.status}`);

  const dbHealthRes = await request('/api/health/db');
  assert(dbHealthRes.status === 200 && dbHealthRes.data.database?.status === 'connected', 'Database health check returns HTTP 200 connected', `Database: ${dbHealthRes.data.database?.targetDatabase}, Latency: ${dbHealthRes.data.database?.latencyMs}ms`);

  // Group 3: Student Authentication & Functionality
  console.log('\n[Group 2: Student Authentication & Profile]');
  const studentLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'rahul.cs23@hostelcare.edu', password: 'Password@123' })
  });
  assert(studentLogin.status === 200 && studentLogin.data.success, 'Student login successful', `User: ${studentLogin.data.user?.name}, Role: ${studentLogin.data.user?.role}`);
  const studentToken = studentLogin.data.token;

  const studentMe = await request('/api/v1/auth/me', { token: studentToken });
  assert(studentMe.status === 200 && studentMe.data.user?.role === 'student', 'Student /auth/me returns authenticated student profile', `Block: ${studentMe.data.user?.hostel_block}, Room: ${studentMe.data.user?.room_number}`);

  // Categories (Authenticated)
  const catRes = await request('/api/v1/categories', { token: studentToken });
  assert(catRes.status === 200 && Array.isArray(catRes.data.categories), 'Categories endpoint returns HTTP 200 with category list', `Count: ${catRes.data.categories?.length}`);

  const studentComplaints = await request('/api/v1/complaints/mine', { token: studentToken });
  assert(studentComplaints.status === 200 && Array.isArray(studentComplaints.data.complaints), 'Student can view own complaints list', `Complaints count: ${studentComplaints.data.complaints?.length}`);

  // Group 4: Staff Authentication & Functionality
  console.log('\n[Group 4: Staff Role Verification]');
  const staffLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'rajesh.electrician@hostelcare.edu', password: 'Password@123' })
  });
  assert(staffLogin.status === 200 && staffLogin.data.success, 'Staff login successful', `User: ${staffLogin.data.user?.name}, Role: ${staffLogin.data.user?.role}`);
  const staffToken = staffLogin.data.token;

  const staffOverview = await request('/api/v1/staff/overview', { token: staffToken });
  assert(staffOverview.status === 200 && staffOverview.data.success, 'Staff overview dashboard metrics accessible', `Assigned: ${staffOverview.data.data?.activeQueueCount}`);

  // Group 5: Admin Authentication & Functionality
  console.log('\n[Group 5: Admin Role Verification]');
  const adminLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@hostelcare.edu', password: 'Password@123' })
  });
  assert(adminLogin.status === 200 && adminLogin.data.success, 'Admin login successful', `User: ${adminLogin.data.user?.name}, Role: ${adminLogin.data.user?.role}`);
  const adminToken = adminLogin.data.token;

  const adminStats = await request('/api/v1/admin/stats', { token: adminToken });
  assert(adminStats.status === 200 && adminStats.data.success, 'Admin dashboard statistics accessible', `Total Complaints: ${adminStats.data.stats?.complaints?.total}`);

  const adminUsers = await request('/api/v1/admin/users', { token: adminToken });
  assert(adminUsers.status === 200 && Array.isArray(adminUsers.data.users), 'Admin user management list accessible', `Users count: ${adminUsers.data.users?.length}`);

  // Group 6: Role-Based Access Control (RBAC)
  console.log('\n[Group 6: Role-Based Access Control Enforcement]');
  const studentAdminAccess = await request('/api/v1/admin/stats', { token: studentToken });
  assert(studentAdminAccess.status === 403, 'Student cannot access admin statistics (HTTP 403 Forbidden)', `Received status: ${studentAdminAccess.status}`);

  const staffAdminAccess = await request('/api/v1/admin/users', { token: staffToken });
  assert(staffAdminAccess.status === 403, 'Staff cannot access admin users list (HTTP 403 Forbidden)', `Received status: ${staffAdminAccess.status}`);

  // Group 7: Frontend Vercel Accessibility
  console.log('\n[Group 7: Live Vercel Frontend]');
  const frontendHome = await request(FRONTEND_URL, { headers: { 'Accept': 'text/html' } });
  assert(frontendHome.status === 200, 'Vercel frontend homepage responds with HTTP 200 OK');

  const frontendLogin = await request(`${FRONTEND_URL}/login`, { headers: { 'Accept': 'text/html' } });
  assert(frontendLogin.status === 200, 'Vercel frontend /login page responds with HTTP 200 OK');

  console.log('\n' + '='.repeat(70));
  console.log(`  LIVE PRODUCTION VERIFICATION SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('='.repeat(70));

  if (failed > 0) {
    process.exit(1);
  }
}

runLiveVerification().catch(err => {
  console.error('Live verification error:', err);
  process.exit(1);
});
