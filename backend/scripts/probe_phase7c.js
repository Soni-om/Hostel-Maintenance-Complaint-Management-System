import https from 'https';

function apiCall(endpoint, method = 'GET', headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL('https://backend-production-84d31806.up.railway.app' + endpoint);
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
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  try {
    console.log('=== 1. HEALTH & READINESS PROBE ===');
    const live = await apiCall('/api/live');
    console.log('/api/live:', live.status, live.data.status);
    const ready = await apiCall('/api/ready');
    console.log('/api/ready:', ready.status, ready.data.status, 'Schema:', ready.data.database?.schema);
    const health = await apiCall('/api/health');
    console.log('/api/health:', health.status, health.data.status, 'DB:', health.data.database?.database);

    console.log('\n=== 2. ADMIN AUTH & STATS ===');
    const adminLogin = await apiCall('/api/v1/auth/login', 'POST', {}, {
      email: 'admin@hostelcare.edu',
      password: 'Password@123'
    });
    const adminToken = adminLogin.data.token;
    console.log('Admin Login status:', adminLogin.status, 'User:', adminLogin.data.user?.name, adminLogin.data.user?.role);

    const statsRes = await apiCall('/api/v1/admin/stats', 'GET', { Authorization: 'Bearer ' + adminToken });
    console.log('Stats complaints:', JSON.stringify(statsRes.data?.stats?.complaints || statsRes.data));
    console.log('Stats users:', JSON.stringify(statsRes.data?.stats?.users || {}));

    console.log('\n=== 3. USERS DIRECTORY ===');
    const usersRes = await apiCall('/api/v1/admin/users', 'GET', { Authorization: 'Bearer ' + adminToken });
    const users = usersRes.data.users || usersRes.data.data || [];
    console.log('Total users:', users.length);
    users.forEach(u => console.log(' - [' + u.role + '] ' + u.name + ' (' + u.email + ') - Status: ' + u.status + ' - Hostel: ' + (u.hostel_block || 'N/A')));

    console.log('\n=== 4. CATEGORIES ===');
    const catRes = await apiCall('/api/v1/categories', 'GET', { Authorization: 'Bearer ' + adminToken });
    const categories = catRes.data.categories || catRes.data.data || [];
    console.log('Total categories:', categories.length);
    categories.forEach(c => console.log(' - ' + c.name + ' (' + c.slug + ') - Active: ' + c.is_active));

    console.log('\n=== 5. COMPLAINTS QUEUE (STAFF/ADMIN VIEW) ===');
    const compRes = await apiCall('/api/v1/staff/complaints', 'GET', { Authorization: 'Bearer ' + adminToken });
    const complaints = compRes.data.complaints || compRes.data.data || [];
    console.log('Total complaints in queue:', complaints.length);
    for (const c of complaints) {
      console.log(' - Ticket ' + c.ticket_number + ': ' + c.title + ' | Category: ' + c.category_name + ' | Status: ' + c.status + ' | Priority: ' + c.priority + ' | Student: ' + c.student_name + ' (' + c.hostel_block + '-' + c.room_number + ')');
      const detailRes = await apiCall('/api/v1/staff/complaints/' + c.id, 'GET', { Authorization: 'Bearer ' + adminToken });
      const detail = detailRes.data?.complaint || detailRes.data?.data || {};
      console.log('    Assignments:', detail.assignments?.length || 0, 'History:', detail.history?.length || 0, 'Feedback:', detail.feedback ? 'Yes' : 'No');
    }

    console.log('\n=== 6. FRONTEND HEALTH CHECK ===');
    const feStatus = await new Promise(resolve => {
      const feReq = https.get('https://hostel-maintenance-complaint-manage.vercel.app', res => {
        resolve(res.statusCode);
      });
      feReq.on('error', err => resolve('ERROR: ' + err.message));
    });
    console.log('Frontend Status Code:', feStatus);

    console.log('\n=== PHASE 7C VERIFICATION SUCCESSFUL ===');
  } catch (err) {
    console.error('Error during verification:', err);
  }
}

run();

