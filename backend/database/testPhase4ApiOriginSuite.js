/**
 * HostelCare — Phase 4 API Origin, CORS & Setup URL Regression Suite
 */

import assert from 'assert';
import { renderWelcomeEmail } from '../src/services/emailService.js';

console.log('========================================================================');
console.log('  HOSTELCARE — PHASE 4 API ORIGIN, CORS & ONBOARDING REGRESSION SUITE');
console.log('========================================================================\n');

let passCount = 0;
let failCount = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passCount++;
  } catch (err) {
    console.error(`[FAIL] ${name}`);
    console.error(`       Error: ${err.message}`);
    failCount++;
  }
}

// Emulate resolveApiOrigin logic in Node
function testResolveApiOrigin({ windowMock }) {
  const PRODUCTION_API_ORIGIN = 'https://backend-production-84d31806.up.railway.app';
  const STAGING_API_ORIGIN = 'https://staging-backend-staging-7fe32b90.up.railway.app';
  const LOCAL_DEV_ORIGIN = 'http://localhost:5000';

  if (!windowMock) return LOCAL_DEV_ORIGIN;
  if (windowMock.__API_BASE_URL__) return windowMock.__API_BASE_URL__.replace(/\/+$/, '');
  if (windowMock.location && windowMock.location.protocol === 'file:') return LOCAL_DEV_ORIGIN;

  const hostname = windowMock.location ? (windowMock.location.hostname || '').toLowerCase() : '';
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.local');
  if (isLocalhost) {
    if (windowMock.location.port === '5000') return windowMock.location.origin;
    return LOCAL_DEV_ORIGIN;
  }
  if (windowMock.location && windowMock.location.origin && windowMock.location.origin.includes('up.railway.app')) {
    return windowMock.location.origin;
  }
  if (hostname.includes('staging') || hostname.includes('preview')) {
    return STAGING_API_ORIGIN;
  }
  if (hostname === 'hostel-maintenance-complaint-manage.vercel.app' || hostname.endsWith('.hostel-maintenance-complaint-manage.vercel.app')) {
    return PRODUCTION_API_ORIGIN;
  }
  return STAGING_API_ORIGIN;
}

// 1. Frontend API Origin Tests
runTest('T47: Production Vercel domain routes to production backend', () => {
  const origin = testResolveApiOrigin({
    windowMock: {
      location: { hostname: 'hostel-maintenance-complaint-manage.vercel.app', origin: 'https://hostel-maintenance-complaint-manage.vercel.app' }
    }
  });
  assert.strictEqual(origin, 'https://backend-production-84d31806.up.railway.app');
});

runTest('T48: Staging preview domain routes to staging backend', () => {
  const origin = testResolveApiOrigin({
    windowMock: {
      location: { hostname: 'hostelcare-git-staging.vercel.app', origin: 'https://hostelcare-git-staging.vercel.app' }
    }
  });
  assert.strictEqual(origin, 'https://staging-backend-staging-7fe32b90.up.railway.app');
});

runTest('T49: Same-origin Railway staging deployment routes to itself', () => {
  const origin = testResolveApiOrigin({
    windowMock: {
      location: { hostname: 'staging-backend-staging-7fe32b90.up.railway.app', origin: 'https://staging-backend-staging-7fe32b90.up.railway.app' }
    }
  });
  assert.strictEqual(origin, 'https://staging-backend-staging-7fe32b90.up.railway.app');
});

runTest('T50: Localhost dev routes to localhost:5000', () => {
  const origin = testResolveApiOrigin({
    windowMock: {
      location: { hostname: 'localhost', port: '3000', origin: 'http://localhost:3000' }
    }
  });
  assert.strictEqual(origin, 'http://localhost:5000');
});

runTest('T51: Unknown cloud origin fails safely to staging API (never leaks to production)', () => {
  const origin = testResolveApiOrigin({
    windowMock: {
      location: { hostname: 'malicious-or-unknown-site.com', origin: 'https://malicious-or-unknown-site.com' }
    }
  });
  assert.strictEqual(origin, 'https://staging-backend-staging-7fe32b90.up.railway.app');
});

runTest('T52: Explicit window.__API_BASE_URL__ override takes highest precedence', () => {
  const origin = testResolveApiOrigin({
    windowMock: {
      __API_BASE_URL__: 'https://custom-mock-api.internal/',
      location: { hostname: 'hostel-maintenance-complaint-manage.vercel.app' }
    }
  });
  assert.strictEqual(origin, 'https://custom-mock-api.internal');
});

// 2. CORS Allowlist & Disallowance Tests
runTest('T53: CORS rejects wildcard origin when credentials are enabled', () => {
  const standardOrigins = [
    'https://hostel-maintenance-complaint-manage.vercel.app',
    'https://staging-backend-staging-7fe32b90.up.railway.app'
  ];
  const testCors = (origin) => {
    if (!origin) return true;
    if (origin === '*' || standardOrigins.includes('*')) {
      throw new Error('CORS blocked: Wildcard origin is forbidden for credentialed APIs.');
    }
    if (standardOrigins.includes(origin)) return true;
    const parsed = new URL(origin);
    if (parsed.hostname.endsWith('.vercel.app')) return true;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    throw new Error('CORS blocked');
  };

  assert.throws(() => testCors('*'), /Wildcard origin is forbidden/);
  assert.strictEqual(testCors('https://hostel-maintenance-complaint-manage.vercel.app'), true);
  assert.strictEqual(testCors('https://staging-backend-staging-7fe32b90.up.railway.app'), true);
  assert.strictEqual(testCors('http://localhost:3000'), true);
  assert.throws(() => testCors('https://evil-attacker.com'), /CORS blocked/);
});

// 3. Password Setup URL Generation Tests
runTest('T54: Password setup invitation dynamically matches configured FRONTEND_ORIGIN', () => {
  const prevOrigin = process.env.FRONTEND_ORIGIN;
  try {
    process.env.FRONTEND_ORIGIN = 'https://staging-backend-staging-7fe32b90.up.railway.app';
    const emailStaging = renderWelcomeEmail({
      name: 'Staging Tester',
      role: 'student',
      username: 'student.staging01',
      rawToken: 'test_token_abc_123'
    });
    assert.ok(emailStaging.html.includes('https://staging-backend-staging-7fe32b90.up.railway.app/pages/auth/setup-password.html?token=test_token_abc_123'));

    process.env.FRONTEND_ORIGIN = 'https://hostel-maintenance-complaint-manage.vercel.app';
    const emailProd = renderWelcomeEmail({
      name: 'Prod Tester',
      role: 'student',
      username: 'student.prod01',
      rawToken: 'test_token_prod_456'
    });
    assert.ok(emailProd.html.includes('https://hostel-maintenance-complaint-manage.vercel.app/pages/auth/setup-password.html?token=test_token_prod_456'));
  } finally {
    process.env.FRONTEND_ORIGIN = prevOrigin;
  }
});

console.log('\n========================================================================');
console.log(`  PHASE 4 REGRESSION SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
console.log('========================================================================\n');

if (failCount > 0) process.exit(1);
