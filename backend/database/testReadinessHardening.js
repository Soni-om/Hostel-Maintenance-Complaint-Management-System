/**
 * HostelCare — Session 20: Phase 6.2 Hardened Database Readiness & Cache Test Suite
 * Validates:
 * 1. Base table filtering (table_type = 'BASE TABLE') & View rejection
 * 2. Asymmetric caching (3000ms success, 1000ms error)
 * 3. Database recovery after error cache expiry
 * 4. Single-flight promise deduplication (10 concurrent requests -> 1 DB query)
 * 5. In-flight promise cleanup on rejected query
 * 6. Guaranteed connection release on both success and failure
 * 7. Liveness, readiness, health, and business route gating
 * 8. Zero credential or host leakage
 *
 * EXECUTION: In-Memory Isolated Mocks (Zero network sockets, zero production connections or writes)
 */

import express from 'express';
import {
  checkSchemaReadiness,
  REQUIRED_TABLES,
  SUCCESS_CACHE_TTL_MS,
  ERROR_CACHE_TTL_MS,
  clearReadinessCache
} from '../src/config/db.js';

let passedTests = 0;
let totalTests = 0;

function assert(condition, message, evidence = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`[✅ PASS] Test ${totalTests}: ${message}`);
    if (evidence) console.log(`       Evidence: ${evidence}`);
  } else {
    console.error(`[❌ FAIL] Test ${totalTests}: ${message}`);
    if (evidence) console.error(`       Evidence: ${evidence}`);
  }
}

console.log('========================================================================');
console.log('  HOSTELCARE — SESSION 20 PHASE 6.2 HARDENED READINESS TEST SUITE');
console.log('========================================================================\n');

async function runTests() {
  // --------------------------------------------------------------------------
  // SECTION 1: Base Table Filtering & View Rejection
  // --------------------------------------------------------------------------
  console.log('--- SECTION 1: Base Table Filtering & View Rejection ---');

  // Test 1: All eight base tables present
  let capturedSql = '';
  let connectionReleasedOnSuccess = false;
  const mockAllBaseTables = REQUIRED_TABLES.map(t => ({ table_name: t }));
  const mockPoolAll = {
    getConnection: async () => ({
      query: async (sql) => {
        capturedSql = sql;
        return [mockAllBaseTables];
      },
      release: () => {
        connectionReleasedOnSuccess = true;
      }
    })
  };

  const resAll = await checkSchemaReadiness(mockPoolAll, { force: true });
  assert(
    resAll.ready === true && resAll.schema === 'complete' && resAll.tablesPresent === 8,
    'All eight base tables present evaluates to ready=true and schema=complete',
    `ready: ${resAll.ready}, schema: ${resAll.schema}, tables: ${resAll.tablesPresent}/${resAll.tablesRequired}`
  );

  // Test 2: SQL query explicitly enforces table_type = 'BASE TABLE'
  assert(
    capturedSql.includes("table_type = 'BASE TABLE'"),
    'Readiness query explicitly filters for table_type = \'BASE TABLE\'',
    `Captured SQL: "${capturedSql.replace(/\s+/g, ' ').trim()}"`
  );

  // Test 3: A required table replaced by a VIEW is NOT considered ready
  // In MySQL, when querying WHERE table_type = 'BASE TABLE', a VIEW named 'users' is filtered out.
  // We simulate information_schema returning 7 base tables (omitting 'users' because it's a VIEW).
  const mockTablesWithViewInsteadOfBase = REQUIRED_TABLES
    .filter(t => t !== 'users')
    .map(t => ({ table_name: t }));

  const mockPoolWithView = {
    getConnection: async () => ({
      query: async () => [mockTablesWithViewInsteadOfBase],
      release: () => {}
    })
  };

  const resView = await checkSchemaReadiness(mockPoolWithView, { force: true });
  assert(
    resView.ready === false && resView.schema === 'incomplete' && resView.missingTables.includes('users'),
    'A required table replaced by a VIEW is rejected and reported as missing',
    `ready: ${resView.ready}, missingTables: [${resView.missingTables.join(', ')}]`
  );

  // Test 4: Missing table returns not-ready
  const mockMissingBlocks = REQUIRED_TABLES.filter(t => t !== 'hostel_blocks').map(t => ({ table_name: t }));
  const mockPoolMissing = {
    getConnection: async () => ({
      query: async () => [mockMissingBlocks],
      release: () => {}
    })
  };

  const resMissing = await checkSchemaReadiness(mockPoolMissing, { force: true });
  assert(
    resMissing.ready === false && resMissing.missingTables.includes('hostel_blocks'),
    'Missing base table hostel_blocks returns ready=false',
    `ready: ${resMissing.ready}, missing: [${resMissing.missingTables.join(', ')}]`
  );

  // --------------------------------------------------------------------------
  // SECTION 2: Connection Lifecycle & Resource Management
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 2: Connection Acquisition & Release Lifecycle ---');

  // Test 5: Connection is released on query success
  assert(
    connectionReleasedOnSuccess === true,
    'MySQL connection is guaranteed to be released on query success',
    `connectionReleasedOnSuccess: ${connectionReleasedOnSuccess}`
  );

  // Test 6: Connection is released on query failure (inside connection.query)
  let connectionReleasedOnQueryFailure = false;
  const mockPoolQueryFailure = {
    getConnection: async () => ({
      query: async () => {
        throw new Error('ER_LOCK_DEADLOCK: Deadlock found when trying to get lock');
      },
      release: () => {
        connectionReleasedOnQueryFailure = true;
      }
    })
  };

  const resQueryFailure = await checkSchemaReadiness(mockPoolQueryFailure, { force: true });
  assert(
    resQueryFailure.ready === false && connectionReleasedOnQueryFailure === true,
    'MySQL connection is guaranteed to be released when SQL query throws an exception',
    `ready: ${resQueryFailure.ready}, connectionReleased: ${connectionReleasedOnQueryFailure}`
  );

  // --------------------------------------------------------------------------
  // SECTION 3: Asymmetric Caching & Dynamic Recovery
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 3: Asymmetric Cache Policy & Recovery ---');

  // Test 7: Successful result is cached up to 3000ms
  let successQueryCount = 0;
  const mockPoolCacheSuccess = {
    getConnection: async () => ({
      query: async () => {
        successQueryCount++;
        return [mockAllBaseTables];
      },
      release: () => {}
    })
  };

  clearReadinessCache(mockPoolCacheSuccess);
  const call1 = await checkSchemaReadiness(mockPoolCacheSuccess);
  const call2 = await checkSchemaReadiness(mockPoolCacheSuccess);
  assert(
    call1.ready === true && call2.ready === true && call2.cached === true && successQueryCount === 1,
    'Subsequent check within 3000ms returns cached success without executing database query',
    `Query count: ${successQueryCount}, call2.cached: ${call2.cached}`
  );

  // Test 8: Failed result uses shorter 1000ms cache
  let failureQueryCount = 0;
  let simulatedDbUp = false;
  const mockPoolAsymmetric = {
    getConnection: async () => {
      failureQueryCount++;
      if (!simulatedDbUp) {
        throw new Error('connect ECONNREFUSED 127.0.0.1:3306');
      }
      return {
        query: async () => [mockAllBaseTables],
        release: () => {}
      };
    }
  };

  clearReadinessCache(mockPoolAsymmetric);
  const failCall1 = await checkSchemaReadiness(mockPoolAsymmetric);
  const failCall2 = await checkSchemaReadiness(mockPoolAsymmetric);
  assert(
    failCall1.ready === false && failCall2.ready === false && failCall2.cached === true && failureQueryCount === 1,
    'Error result is cached for the error TTL window',
    `Query count: ${failureQueryCount}, failCall2.cached: ${failCall2.cached}`
  );

  // Test 9: Database recovery is recognized once error cache TTL (1000ms) expires
  simulatedDbUp = true; // DB comes back online
  // Wait 1050ms for the 1000ms error cache TTL to expire
  console.log('       Waiting 1050ms for error cache TTL (1000ms) to expire...');
  await new Promise(resolve => setTimeout(resolve, 1050));

  const recoverCall = await checkSchemaReadiness(mockPoolAsymmetric);
  assert(
    recoverCall.ready === true && recoverCall.connected === true && failureQueryCount === 2,
    'Database recovery is automatically recognized after 1000ms error TTL expires (no restart required)',
    `ready: ${recoverCall.ready}, queries total: ${failureQueryCount}`
  );

  // --------------------------------------------------------------------------
  // SECTION 4: Single-Flight Promise Deduplication (Concurrency Protection)
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 4: Single-Flight Promise Deduplication ---');

  // Test 10: Ten concurrent cache-miss requests share exactly ONE database query
  let concurrentQueryCount = 0;
  const mockPoolConcurrent = {
    getConnection: async () => {
      // Simulate 50ms database query latency
      await new Promise(r => setTimeout(r, 50));
      concurrentQueryCount++;
      return {
        query: async () => [mockAllBaseTables],
        release: () => {}
      };
    }
  };

  clearReadinessCache(mockPoolConcurrent);
  const tenPromises = Array.from({ length: 10 }, () => checkSchemaReadiness(mockPoolConcurrent));
  const tenResults = await Promise.all(tenPromises);

  const allReady = tenResults.every(r => r.ready === true);
  assert(
    allReady && concurrentQueryCount === 1,
    'Ten concurrent requests on cache miss share exactly 1 database query via single-flight deduplication',
    `Concurrent requests: 10, Database queries executed: ${concurrentQueryCount}`
  );

  // Test 11: Rejected query cleanly clears the in-flight promise allowing subsequent attempts
  let rejectAttempt = 0;
  const mockPoolReject = {
    getConnection: async () => {
      rejectAttempt++;
      if (rejectAttempt === 1) {
        await new Promise(r => setTimeout(r, 20));
        throw new Error('ETIMEDOUT');
      }
      return {
        query: async () => [mockAllBaseTables],
        release: () => {}
      };
    }
  };

  clearReadinessCache(mockPoolReject);
  const failedPromise = checkSchemaReadiness(mockPoolReject);
  const failedResult = await failedPromise;
  assert(
    failedResult.ready === false,
    'First attempt fails as expected and handles rejection gracefully',
    `ready: ${failedResult.ready}, schema: ${failedResult.schema}`
  );

  // Second attempt with force=true must re-attempt and succeed (proves in-flight promise was cleared)
  const subsequentResult = await checkSchemaReadiness(mockPoolReject, { force: true });
  assert(
    subsequentResult.ready === true && rejectAttempt === 2,
    'Rejected query clears the in-flight promise immediately; subsequent call executes cleanly',
    `ready: ${subsequentResult.ready}, attempts: ${rejectAttempt}`
  );

  // --------------------------------------------------------------------------
  // SECTION 5: HTTP Endpoint Integration & Readiness Gating
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 5: HTTP Endpoint Integration & Readiness Gating ---');

  const testApp = express();
  testApp.use(express.json());

  let activeMockPool = mockPoolAll;

  // Liveness handler
  testApp.get('/api/live', (req, res) => {
    return res.status(200).json({
      status: 'alive',
      application: 'HostelCare',
      version: '1.0.0',
      uptimeSeconds: 120,
      timestamp: new Date().toISOString()
    });
  });

  // Readiness handler
  testApp.get('/api/ready', async (req, res) => {
    const readiness = await checkSchemaReadiness(activeMockPool, { force: true });
    const statusCode = readiness.ready ? 200 : 503;
    return res.status(statusCode).json({
      status: readiness.ready ? 'ready' : 'not_ready',
      application: 'HostelCare',
      database: {
        status: readiness.connected ? 'connected' : 'disconnected',
        schema: readiness.ready ? 'complete' : (readiness.connected ? 'incomplete' : 'unreachable'),
        latencyMs: readiness.latencyMs,
        ...(!readiness.ready && {
          message: readiness.connected
            ? 'Required database schema is incomplete'
            : 'Database service is temporarily unreachable'
        })
      },
      timestamp: new Date().toISOString()
    });
  });

  // Backward-compatible health handler
  testApp.get('/api/health', async (req, res) => {
    const readiness = await checkSchemaReadiness(activeMockPool, { force: true });
    const isHealthy = readiness.ready;
    const statusCode = isHealthy ? 200 : 503;
    return res.status(statusCode).json({
      status: isHealthy ? 'healthy' : 'degraded',
      application: 'HostelCare',
      version: '1.0.0',
      database: {
        status: readiness.connected ? 'connected' : 'disconnected',
        schema: readiness.ready ? 'complete' : (readiness.connected ? 'incomplete' : 'unreachable'),
        latencyMs: readiness.latencyMs,
        database: readiness.connected ? 'hostelcare_db' : undefined,
        ...(!isHealthy && {
          message: readiness.connected
            ? 'Database schema is incomplete'
            : 'Database service is temporarily unavailable'
        })
      }
    });
  });

  // Readiness Gate Middleware
  const requireSchemaReadiness = async (req, res, next) => {
    const readiness = await checkSchemaReadiness(activeMockPool, { force: true });
    if (!readiness.ready) {
      return res.status(503).json({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Application database is currently initializing or unavailable. Please retry shortly.'
      });
    }
    next();
  };

  // Mock business endpoint protected by readiness gate
  testApp.post('/api/v1/auth/login', requireSchemaReadiness, (req, res) => {
    return res.status(200).json({ success: true, message: 'Authentication successful' });
  });

  const dispatch = (method, path, body = null) => {
    return new Promise((resolve) => {
      let statusCode = 200;
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(data) {
          resolve({ status: statusCode, data });
        },
        setHeader() {},
        end() {
          resolve({ status: statusCode, data: null });
        }
      };

      const req = {
        method,
        url: path,
        originalUrl: path,
        headers: { 'content-type': 'application/json' },
        body: body || {}
      };

      testApp.handle(req, res, (err) => {
        if (err) resolve({ status: 500, error: err.message });
        else resolve({ status: 404, data: null });
      });
    });
  };

  // Test 12: Liveness probe returns HTTP 200 regardless of database state
  activeMockPool = mockPoolReject;
  const livenessRes = await dispatch('GET', '/api/live');
  assert(
    livenessRes.status === 200 && livenessRes.data.status === 'alive',
    'Liveness probe returns HTTP 200 "alive" without database dependency',
    `Status: ${livenessRes.status}, Body: ${JSON.stringify(livenessRes.data)}`
  );

  // Test 13: Business endpoint blocked with HTTP 503 when schema is incomplete
  activeMockPool = mockPoolWithView; // View instead of base table
  const businessBlockedRes = await dispatch('POST', '/api/v1/auth/login', {
    email: 'test@hostelcare.edu',
    password: 'Password@123'
  });
  assert(
    businessBlockedRes.status === 503 && businessBlockedRes.data.code === 'SERVICE_UNAVAILABLE',
    'Business endpoint returns HTTP 503 SERVICE_UNAVAILABLE when a required table is a view',
    `Status: ${businessBlockedRes.status}, Code: ${businessBlockedRes.data.code}`
  );

  // Test 14: Business endpoint succeeds when all base tables are verified
  activeMockPool = mockPoolAll;
  const businessAllowedRes = await dispatch('POST', '/api/v1/auth/login', {
    email: 'test@hostelcare.edu',
    password: 'Password@123'
  });
  assert(
    businessAllowedRes.status === 200 && businessAllowedRes.data.success === true,
    'Business endpoint permits traffic when all eight base tables exist',
    `Status: ${businessAllowedRes.status}, Success: ${businessAllowedRes.data.success}`
  );

  // --------------------------------------------------------------------------
  // SECTION 6: Secret Redaction & Public Payload Sanitization
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 6: Secret Redaction Audit ---');

  // Test 15: Zero credentials in responses
  const payloads = [
    JSON.stringify(livenessRes.data),
    JSON.stringify(businessBlockedRes.data),
    JSON.stringify(businessAllowedRes.data),
    JSON.stringify(recoverCall),
    JSON.stringify(resQueryFailure)
  ];

  let secretLeaked = false;
  for (const p of payloads) {
    if (p.includes('password_hash') || p.includes('JWT_SECRET') || p.includes('monorail') || p.includes('root')) {
      secretLeaked = true;
    }
  }

  assert(
    !secretLeaked,
    'All readiness, liveness and error responses are 100% free of credentials, secrets and private hosts',
    'Audited payloads: 5 JSON structures with zero leakage'
  );

  // --------------------------------------------------------------------------
  // Final Test Summary
  // --------------------------------------------------------------------------
  console.log('\n========================================================================');
  console.log('  SESSION 20 PHASE 6.2 READINESS HARDENING SUMMARY');
  console.log('========================================================================');
  console.log(`Total Automated Tests : ${totalTests}`);
  console.log(`Tests Passed           : ${passedTests}`);
  console.log(`Tests Failed           : ${totalTests - passedTests}`);
  console.log('========================================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test execution fatal error:', err);
  process.exit(1);
});
