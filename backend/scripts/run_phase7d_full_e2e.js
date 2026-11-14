import https from 'https';

const BASE_URL = 'https://backend-production-84d31806.up.railway.app';
const FRONTEND_URL = 'https://hostel-maintenance-complaint-manage.vercel.app';

function request(endpoint, method = 'GET', headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + endpoint);
    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + (url.search || ''),
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers
      }
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(data);
        } catch {
          parsed = data;
        }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          data: parsed
        });
      });
    });
    req.on('error', reject);
    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

function probeUrl(urlStr, extraHeaders = {}) {
  return new Promise((resolve) => {
    const url = new URL(urlStr);
    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + (url.search || ''),
      method: 'GET',
      headers: extraHeaders
    };
    const req = https.request(options, res => {
      resolve({
        status: res.statusCode,
        headers: res.headers
      });
    });
    req.on('error', err => resolve({ status: 0, error: err.message }));
    req.end();
  });
}

const results = [];
function recordTest(testName, passed, details = '') {
  results.push({ testName, passed, details });
  const mark = passed ? 'PASS' : 'FAIL';
  console.log(`[${mark}] ${testName} ${details ? '(' + details + ')' : ''}`);
}

async function runLiveSuite() {
  console.log('================================================================');
  console.log('HOSTELCARE LIVE PRODUCTION END-TO-END VALIDATION SUITE');
  console.log('Target Backend:', BASE_URL);
  console.log('Target Frontend:', FRONTEND_URL);
  console.log('================================================================\n');

  try {
    // -------------------------------------------------------------
    // SUITE 1: HEALTH, LIVENESS & READINESS
    // -------------------------------------------------------------
    console.log('--- SUITE 1: Health, Liveness & Readiness ---');
    const liveRes = await request('/api/live');
    recordTest('GET /api/live returns HTTP 200', liveRes.status === 200, `status: ${liveRes.data?.status}`);

    const readyRes = await request('/api/ready');
    recordTest('GET /api/ready returns HTTP 200', readyRes.status === 200, `schema: ${readyRes.data?.database?.schema}`);

    const healthRes = await request('/api/health');
    recordTest('GET /api/health returns HTTP 200', healthRes.status === 200, `db: ${healthRes.data?.database?.database}`);

    const dbHealthRes = await request('/api/health/db');
    recordTest('GET /api/health/db returns HTTP 200', dbHealthRes.status === 200, `target: ${dbHealthRes.data?.targetDatabase}`);

    // -------------------------------------------------------------
    // SUITE 2: AUTHENTICATION ACROSS ROLES
    // -------------------------------------------------------------
    console.log('\n--- SUITE 2: Role Authentication ---');
    // Student Login
    const studentLogin = await request('/api/v1/auth/login', 'POST', {}, {
      email: 'rahul.cs23@hostelcare.edu',
      password: 'Password@123'
    });
    const studentToken = studentLogin.data?.token;
    recordTest('Student Login (Rahul Sharma)', studentLogin.status === 200 && Boolean(studentToken), `role: ${studentLogin.data?.user?.role}`);

    // Student Me
    const studentMe = await request('/api/v1/auth/me', 'GET', { Authorization: `Bearer ${studentToken}` });
    recordTest('Student Profile (/api/v1/auth/me)', studentMe.status === 200, `name: ${studentMe.data?.user?.name}, room: ${studentMe.data?.user?.room_number}`);

    // Staff Login (Rajesh Kumar - Electrician)
    const staffLogin = await request('/api/v1/auth/login', 'POST', {}, {
      email: 'rajesh.electrician@hostelcare.edu',
      password: 'Password@123'
    });
    const staffToken = staffLogin.data?.token;
    recordTest('Staff Login (Rajesh Kumar)', staffLogin.status === 200 && Boolean(staffToken), `role: ${staffLogin.data?.user?.role}, block: ${staffLogin.data?.user?.hostel_block}`);

    // Staff Supervisor Login (Sunita Sharma)
    const supervisorLogin = await request('/api/v1/auth/login', 'POST', {}, {
      email: 'sunita.supervisor@hostelcare.edu',
      password: 'Password@123'
    });
    const supervisorToken = supervisorLogin.data?.token;
    recordTest('Staff Supervisor Login (Sunita Sharma)', supervisorLogin.status === 200 && Boolean(supervisorToken), `role: ${supervisorLogin.data?.user?.role}`);

    // Admin Login (Chief Warden Sharma)
    const adminLogin = await request('/api/v1/auth/login', 'POST', {}, {
      email: 'admin@hostelcare.edu',
      password: 'Password@123'
    });
    const adminToken = adminLogin.data?.token;
    recordTest('Admin Login (Chief Warden Sharma)', adminLogin.status === 200 && Boolean(adminToken), `role: ${adminLogin.data?.user?.role}`);

    // Admin Me
    const adminMe = await request('/api/v1/auth/me', 'GET', { Authorization: `Bearer ${adminToken}` });
    recordTest('Admin Profile (/api/v1/auth/me)', adminMe.status === 200, `name: ${adminMe.data?.user?.name}`);

    // -------------------------------------------------------------
    // SUITE 3: STUDENT WORKFLOW & IDOR DEFENSE
    // -------------------------------------------------------------
    console.log('\n--- SUITE 3: Student Workflow & IDOR Defense ---');
    // List my complaints
    const myComplaintsRes = await request('/api/v1/complaints/mine', 'GET', { Authorization: `Bearer ${studentToken}` });
    const studentComplaints = myComplaintsRes.data?.complaints || myComplaintsRes.data?.data || [];
    recordTest('Student GET /api/v1/complaints/mine', myComplaintsRes.status === 200, `count: ${studentComplaints.length}`);

    // Read student own complaint (#1)
    const ownCompRes = await request('/api/v1/complaints/1', 'GET', { Authorization: `Bearer ${studentToken}` });
    recordTest('Student GET own complaint #1', ownCompRes.status === 200, `ticket: ${ownCompRes.data?.complaint?.ticket_number}`);

    // IDOR Protection: Attempt to access complaint #4 (belonging to Sneha Rao)
    const idorRes = await request('/api/v1/complaints/4', 'GET', { Authorization: `Bearer ${studentToken}` });
    recordTest('IDOR Protection: Student cannot read other student complaint #4', (idorRes.status === 404 || idorRes.status === 403), `status: ${idorRes.status}`);

    // Create New Complaint
    const newComplaintPayload = {
      title: 'Study Table Light Socket Sparking',
      description: 'The electric switch for the study table light emits sparks when turned on. Urgent check needed.',
      category_id: 1 // Electrical
    };
    const createCompRes = await request('/api/v1/complaints', 'POST', { Authorization: `Bearer ${studentToken}` }, newComplaintPayload);
    const createdComplaint = createCompRes.data?.complaint || createCompRes.data?.data;
    const newComplaintId = createdComplaint?.id;
    recordTest('Student Lodge Complaint (POST /api/v1/complaints)', createCompRes.status === 201, `ID: ${newComplaintId}, Ticket: ${createdComplaint?.ticket_number}, Status: ${createdComplaint?.status}`);

    // Verify newly lodged complaint appears in student's list
    const myUpdatedComplaints = await request('/api/v1/complaints/mine', 'GET', { Authorization: `Bearer ${studentToken}` });
    const foundNew = (myUpdatedComplaints.data?.complaints || []).some(c => c.id === newComplaintId);
    recordTest('New Complaint appears in student list', foundNew, `ID: ${newComplaintId}`);

    // -------------------------------------------------------------
    // SUITE 4: STAFF & ASSIGNMENT WORKFLOW (LIFECYCLE)
    // -------------------------------------------------------------
    console.log('\n--- SUITE 4: Staff Operations & Lifecycle Progression ---');
    // Staff Overview
    const staffOverviewRes = await request('/api/v1/staff/overview', 'GET', { Authorization: `Bearer ${staffToken}` });
    recordTest('Staff GET /api/v1/staff/overview', staffOverviewRes.status === 200, `activeQueue: ${staffOverviewRes.data?.data?.activeQueueCount}`);

    // Staff Complaint Queue (Block A filtering)
    const staffQueueRes = await request('/api/v1/staff/complaints', 'GET', { Authorization: `Bearer ${staffToken}` });
    const staffComplaints = staffQueueRes.data?.complaints || [];
    const isNewInStaffQueue = staffComplaints.some(c => c.id === newComplaintId);
    recordTest('New Complaint visible in Staff Queue (Block A)', isNewInStaffQueue, `queue size: ${staffComplaints.length}`);

    // Supervisor assigns complaint to Rajesh Kumar (Staff ID 3)
    let assignRes = await request(`/api/v1/staff/complaints/${newComplaintId}/assign`, 'POST', { Authorization: `Bearer ${supervisorToken}` }, {
      staff_id: 3, // Rajesh Kumar
      notes: 'Assigned to duty electrician for urgent inspection.'
    });
    recordTest('Supervisor assigns complaint to Electrician', assignRes.status === 200 || assignRes.status === 201, `status: ${assignRes.status}`);

    // Electrician updates status to in_progress
    const inProgressRes = await request(`/api/v1/staff/complaints/${newComplaintId}/status`, 'PATCH', { Authorization: `Bearer ${staffToken}` }, {
      status: 'in_progress',
      remarks: 'Inspecting socket wiring and circuit breaker.'
    });
    recordTest('Staff updates status to in_progress', inProgressRes.status === 200, `status: ${inProgressRes.status}`);

    // Electrician updates status to resolved
    const resolveRes = await request(`/api/v1/staff/complaints/${newComplaintId}/status`, 'PATCH', { Authorization: `Bearer ${staffToken}` }, {
      status: 'resolved',
      remarks: 'Socket switch replaced and safety checked.'
    });
    recordTest('Staff updates status to resolved', resolveRes.status === 200, `status: ${resolveRes.status}`);

    // Inspect assignment history
    const historyRes = await request(`/api/v1/complaints/${newComplaintId}/history`, 'GET', { Authorization: `Bearer ${staffToken}` });
    const historyEntries = historyRes.data?.history || historyRes.data?.data || [];
    recordTest('Complaint Status History recorded', historyRes.status === 200 && historyEntries.length >= 3, `history entries: ${historyEntries.length}`);

    // -------------------------------------------------------------
    // SUITE 5: STUDENT SATISFACTION FEEDBACK & CLOSING
    // -------------------------------------------------------------
    console.log('\n--- SUITE 5: Student Feedback & Ticket Closure ---');
    // Student submits feedback
    const feedbackRes = await request(`/api/v1/complaints/${newComplaintId}/feedback`, 'POST', { Authorization: `Bearer ${studentToken}` }, {
      rating: 5,
      comment: 'Excellent and quick resolution by technician Rajesh!'
    });
    recordTest('Student submits 5-star Feedback', feedbackRes.status === 200 || feedbackRes.status === 201, `status: ${feedbackRes.status}`);

    // Student closes complaint
    const closeRes = await request(`/api/v1/complaints/${newComplaintId}/close`, 'PATCH', { Authorization: `Bearer ${studentToken}` }, {
      remarks: 'Verified socket is working properly. Closing ticket.'
    });
    recordTest('Student closes resolved complaint', closeRes.status === 200, `status: ${closeRes.status}`);

    // Verify final state
    const finalDetailRes = await request(`/api/v1/complaints/${newComplaintId}`, 'GET', { Authorization: `Bearer ${studentToken}` });
    recordTest('Final complaint status is closed', finalDetailRes.data?.complaint?.status === 'closed', `status: ${finalDetailRes.data?.complaint?.status}`);

    // -------------------------------------------------------------
    // SUITE 6: ADMIN GOVERNANCE & ANALYTICS
    // -------------------------------------------------------------
    console.log('\n--- SUITE 6: Admin Governance & Analytics ---');
    const adminStatsRes = await request('/api/v1/admin/stats', 'GET', { Authorization: `Bearer ${adminToken}` });
    recordTest('Admin GET /api/v1/admin/stats', adminStatsRes.status === 200, `total: ${adminStatsRes.data?.stats?.complaints?.total}`);

    const adminUsersRes = await request('/api/v1/admin/users', 'GET', { Authorization: `Bearer ${adminToken}` });
    const usersList = adminUsersRes.data?.users || adminUsersRes.data?.data || [];
    recordTest('Admin GET /api/v1/admin/users', adminUsersRes.status === 200 && usersList.length >= 8, `user count: ${usersList.length}`);

    const techRes = await request('/api/v1/staff/technicians', 'GET', { Authorization: `Bearer ${adminToken}` });
    const techList = techRes.data?.technicians || techRes.data?.data || [];
    recordTest('Admin GET /api/v1/staff/technicians', techRes.status === 200 && techList.length >= 3, `technicians count: ${techList.length}`);

    const catRes = await request('/api/v1/categories', 'GET', { Authorization: `Bearer ${adminToken}` });
    const catList = catRes.data?.categories || catRes.data?.data || [];
    recordTest('Categories List (GET /api/v1/categories)', catRes.status === 200 && catList.length === 6, `categories count: ${catList.length}`);

    // -------------------------------------------------------------
    // SUITE 7: SECURITY CONTROLS & RBAC BOUNDARIES
    // -------------------------------------------------------------
    console.log('\n--- SUITE 7: Security Controls & RBAC Boundaries ---');
    // Unauthorized access (No token)
    const unauthRes = await request('/api/v1/complaints/mine', 'GET');
    recordTest('Missing token returns HTTP 401', unauthRes.status === 401, `status: ${unauthRes.status}`);

    // Invalid / tampered token
    const tamperedRes = await request('/api/v1/complaints/mine', 'GET', { Authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered.token' });
    recordTest('Tampered token returns HTTP 401', tamperedRes.status === 401, `status: ${tamperedRes.status}`);

    // Student attempting admin endpoint
    const studentToAdminRes = await request('/api/v1/admin/users', 'GET', { Authorization: `Bearer ${studentToken}` });
    recordTest('RBAC: Student forbidden from Admin API (/admin/users)', studentToAdminRes.status === 403, `status: ${studentToAdminRes.status}`);

    // Student attempting staff endpoint
    const studentToStaffRes = await request('/api/v1/staff/complaints', 'GET', { Authorization: `Bearer ${studentToken}` });
    recordTest('RBAC: Student forbidden from Staff Queue (/staff/complaints)', studentToStaffRes.status === 403, `status: ${studentToStaffRes.status}`);

    // Student injecting forbidden fields during creation
    const injectRes = await request('/api/v1/complaints', 'POST', { Authorization: `Bearer ${studentToken}` }, {
      title: 'Malicious Attempt with Injected Priority',
      description: 'Attempting to inject priority and status fields illegally.',
      category_id: 1,
      priority: 'urgent',
      status: 'resolved'
    });
    recordTest('Security: Injected privileged fields blocked with HTTP 400', injectRes.status === 400, `status: ${injectRes.status}`);

    // Student attempting wrong room number
    const wrongRoomRes = await request('/api/v1/complaints', 'POST', { Authorization: `Bearer ${studentToken}` }, {
      title: 'Wrong Room Number Complaint Submission',
      description: 'Attempting to submit complaint for another room.',
      category_id: 1,
      room_number: 'B-999'
    });
    recordTest('Validation: Room mismatch blocked with HTTP 400', wrongRoomRes.status === 400, `status: ${wrongRoomRes.status}`);

    // Path traversal on attachment download
    const traversalRes = await request('/api/v1/complaints/1/attachments/..%2F..%2Fpackage.json', 'GET', { Authorization: `Bearer ${studentToken}` });
    recordTest('Security: Path traversal on attachments blocked', (traversalRes.status === 400 || traversalRes.status === 404), `status: ${traversalRes.status}`);

    // -------------------------------------------------------------
    // SUITE 8: CORS & FRONTEND VERIFICATION
    // -------------------------------------------------------------
    console.log('\n--- SUITE 8: CORS & Vercel Frontend ---');
    // CORS Origin Header
    const corsCheck = await probeUrl(`${BASE_URL}/api/live`, { Origin: FRONTEND_URL });
    const allowOrigin = corsCheck.headers?.['access-control-allow-origin'];
    recordTest('CORS: Access-Control-Allow-Origin header permits Vercel frontend', allowOrigin === FRONTEND_URL || allowOrigin === '*', `header: ${allowOrigin}`);

    // Frontend Root HTML
    const feRes = await probeUrl(FRONTEND_URL);
    recordTest('Frontend root returns HTTP 200', feRes.status === 200, `status: ${feRes.status}`);

    // -------------------------------------------------------------
    // SUMMARY
    // -------------------------------------------------------------
    console.log('\n================================================================');
    console.log('TEST SUMMARY');
    console.log('================================================================');
    const passedCount = results.filter(r => r.passed).length;
    const failedCount = results.filter(r => !r.passed).length;
    console.log(`TOTAL TESTS: ${results.length}`);
    console.log(`PASSED:      ${passedCount}`);
    console.log(`FAILED:      ${failedCount}`);
    console.log(`SUCCESS RATE: ${((passedCount / results.length) * 100).toFixed(1)}%`);
    console.log('================================================================');

    process.exit(failedCount === 0 ? 0 : 1);
  } catch (err) {
    console.error('CRITICAL UNEXPECTED ERROR IN TEST RUNNER:', err);
    process.exit(1);
  }
}

runLiveSuite();

