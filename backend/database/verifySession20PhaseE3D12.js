/**
 * HostelCare — Session 20: Phase E3-D.1.2 Unit Verification Suite
 * Tests inspectProductionDatabase.js using mocked connections.
 */

import {
  sanitizeHost,
  inspectEnvironmentAvailability,
  buildConnectionConfig,
  runReadOnlyInspection
} from './inspectProductionDatabase.js';

let passed = 0;
let failed = 0;

function assert(condition, description) {
  if (condition) {
    console.log(`  PASS: ${description}`);
    passed++;
  } else {
    console.error(`  FAIL: ${description}`);
    failed++;
  }
}

async function runTests() {
  console.log('='.repeat(65));
  console.log('TEST SUITE: inspectProductionDatabase.js Safety Verification');
  console.log('='.repeat(65));

  // Test 1: Host sanitization
  console.log('\n[Group 1: Sanitization & Metadata Handling]');
  assert(sanitizeHost('localhost') === 'localhost', 'Localhost is preserved');
  assert(sanitizeHost('roundhouse.proxy.rlwy.net') === '[railway-proxy-host]', 'Railway proxy host is sanitized');
  assert(sanitizeHost('mysql.railway.internal') === '[internal-railway-host]', 'Railway internal host is sanitized');
  assert(sanitizeHost('secret-db.amazonaws.com') === '[redacted-host]', 'External hosts are redacted');

  // Test 2: inspectEnvironmentAvailability
  console.log('\n[Group 2: Environment Availability Inspection]');
  const envResult = inspectEnvironmentAvailability();
  assert(typeof envResult.MYSQLHOST === 'boolean', 'MYSQLHOST returns boolean');
  assert(typeof envResult.MYSQLPORT === 'boolean', 'MYSQLPORT returns boolean');
  assert(typeof envResult.MYSQLUSER === 'boolean', 'MYSQLUSER returns boolean');
  assert(typeof envResult.MYSQLDATABASE === 'boolean', 'MYSQLDATABASE returns boolean');
  assert(typeof envResult.MYSQL_URL === 'boolean', 'MYSQL_URL returns boolean');
  assert(typeof envResult.DATABASE_URL === 'boolean', 'DATABASE_URL returns boolean');
  assert(typeof envResult.DB_SSL === 'boolean', 'DB_SSL returns boolean');

  // Test 3: buildConnectionConfig
  console.log('\n[Group 3: Connection Configuration Building]');
  const mockEnv = {
    DATABASE_URL: 'mysql://user:pass@roundhouse.proxy.rlwy.net:12345/railway',
    DB_SSL: 'true'
  };
  const config = buildConnectionConfig(mockEnv);
  assert(config.uri === mockEnv.DATABASE_URL, 'Config accepts URI connection');
  assert(config.connectionLimit === 1, 'Connection limit is restricted to 1');
  assert(config.waitForConnections === true, 'waitForConnections is enabled');

  // Test 4: runReadOnlyInspection with valid empty 'railway' DB
  console.log('\n[Group 4: Mocked Safe Database Inspection]');
  const mockQueries = [];
  const mockConnection = {
    query: async (sql) => {
      mockQueries.push(sql);
      if (sql.includes('SELECT DATABASE()')) {
        return [[{ active_db: 'railway' }]];
      }
      if (sql.includes('information_schema.tables')) {
        return [[]]; // 0 tables
      }
      if (sql.includes('Ssl_cipher')) {
        return [[{ Variable_name: 'Ssl_cipher', Value: 'TLS_AES_256_GCM_SHA384' }]];
      }
      throw new Error(`Unexpected query in read-only inspection: ${sql}`);
    }
  };

  const report = await runReadOnlyInspection(mockConnection);
  assert(report.databaseIdentity === 'railway', 'Reports database identity as railway');
  assert(report.inventory.totalTables === 0, 'Correctly reports 0 tables in empty DB');
  assert(report.inventory.totalViews === 0, 'Correctly reports 0 views in empty DB');
  assert(report.tls.negotiated === true, 'Correctly detects negotiated TLS');
  assert(report.tls.cipher === 'TLS_AES_256_GCM_SHA384', 'Correctly captures cipher suite');
  assert(report.writesExecuted === 0, 'Verifies strictly 0 writes executed');
  assert(report.status === 'INSPECTION_COMPLETE', 'Status marked as INSPECTION_COMPLETE');

  // Test 5: runReadOnlyInspection aborts if database is not 'railway'
  console.log('\n[Group 5: Database Identity Safeguard]');
  const wrongDbConnection = {
    query: async (sql) => {
      if (sql.includes('SELECT DATABASE()')) {
        return [[{ active_db: 'wrong_database' }]];
      }
      return [[]];
    }
  };

  let threwMismatch = false;
  try {
    await runReadOnlyInspection(wrongDbConnection);
  } catch (err) {
    if (err.message.includes('not the authorized target')) {
      threwMismatch = true;
    }
  }
  assert(threwMismatch, 'Rejects connection if active database is not railway');

  // Test 6: runReadOnlyInspection correctly handles tables and views
  console.log('\n[Group 6: Table and View Inventory Classification]');
  const populatedConnection = {
    query: async (sql) => {
      if (sql.includes('SELECT DATABASE()')) {
        return [[{ active_db: 'railway' }]];
      }
      if (sql.includes('information_schema.tables')) {
        return [[
          { TABLE_NAME: 'users', TABLE_TYPE: 'BASE TABLE', ENGINE: 'InnoDB' },
          { TABLE_NAME: 'rooms', TABLE_TYPE: 'BASE TABLE', ENGINE: 'InnoDB' },
          { TABLE_NAME: 'active_complaints_view', TABLE_TYPE: 'VIEW', ENGINE: null }
        ]];
      }
      if (sql.includes('Ssl_cipher')) {
        return [[{ Variable_name: 'Ssl_cipher', Value: '' }]];
      }
      return [[]];
    }
  };

  const popReport = await runReadOnlyInspection(populatedConnection);
  assert(popReport.inventory.totalTables === 2, 'Counts exactly 2 base tables');
  assert(popReport.inventory.totalViews === 1, 'Counts exactly 1 view');
  assert(popReport.inventory.baseTables[0].name === 'users', 'Recognizes users table');
  assert(popReport.inventory.views[0].name === 'active_complaints_view', 'Recognizes view');
  assert(popReport.tls.negotiated === false, 'Detects unencrypted connection when cipher is empty');
  assert(popReport.writesExecuted === 0, 'Writes remain 0');

  // Test 7: Verify no write statements were called
  console.log('\n[Group 7: Zero Write Query Verification]');
  const writePatterns = [/\bCREATE\b/i, /\bALTER\b/i, /\bDROP\b/i, /\bINSERT\b/i, /\bUPDATE\b/i, /\bDELETE\b/i, /\bTRUNCATE\b/i];
  let writeDetected = false;
  for (const q of mockQueries) {
    for (const pat of writePatterns) {
      if (pat.test(q)) {
        writeDetected = true;
      }
    }
  }
  assert(!writeDetected, 'No SQL queries matched write keywords');

  console.log('\n' + '='.repeat(65));
  console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('='.repeat(65));

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test runner failure:', err);
  process.exit(1);
});

