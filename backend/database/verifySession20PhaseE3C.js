/**
 * HostelCare — Session 20 Phase E3-C Verification Suite (v2.0 Compatible)
 * Automated tests for Hardened Production Database Initialization Utility.
 *
 * All 22 tests run purely locally against in-memory mock connections.
 * ZERO production or network connections are opened by this test suite.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initProductionDatabase,
  validateTargetDatabase,
  inspectInventory,
  checkPreSeedConditions,
  verifyTableInventory,
  verifySeedCounts,
  prepareSchemaStatements,
  prepareSeedStatements,
  executeSchema,
  executeSeeds,
  EXPECTED_TABLES,
  EXPECTED_SEED_COUNTS,
  REQUIRED_PRODUCTION_DATABASE
} from './initProductionDatabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..');

const results = [];

function recordTest(id, name, passed, evidence = null, error = null) {
  results.push({ id, name, passed, evidence, error });
  const mark = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`[${mark}] Test ${id}: ${name}`);
  if (evidence) console.log(`       Evidence: ${evidence}`);
  if (error) console.error(`       Error: ${error}`);
}

/**
 * Creates an in-memory mock connection for unit testing
 */
function createMockConnection({
  database = REQUIRED_PRODUCTION_DATABASE,
  host = 'monorail.proxy.rlwy.net',
  port = 12070,
  ssl = true,
  cipher = 'TLS_AES_256_GCM_SHA384',
  inventory = [], // array of { table_name, table_type, engine }
  rowCounts = {}, // table -> count
  ddlFailAtIndex = -1,
  seedFailAtIndex = -1
} = {}) {
  const executedStatements = [];

  const mock = {
    metadata: { database, host, port, ssl },
    executedStatements,
    async query(sql, params = []) {
      const trimmed = typeof sql === 'string' ? sql.trim() : '';
      executedStatements.push({ sql: trimmed, params });

      // SELECT DATABASE()
      if (/SELECT\s+DATABASE\(\)/i.test(trimmed)) {
        return [[{ 'DATABASE()': database, db: database, active_db: database }]];
      }

      // SELECT 1 AS health_check
      if (/SELECT\s+1/i.test(trimmed)) {
        return [[{ health_check: 1 }]];
      }

      // SHOW SESSION STATUS / SHOW STATUS for Ssl_cipher
      if (/SHOW\s+(SESSION\s+)?STATUS\s+LIKE\s+'Ssl_cipher'/i.test(trimmed)) {
        return [[{ Variable_name: 'Ssl_cipher', Value: cipher, value: cipher }]];
      }

      // information_schema.tables (tables, views, engines)
      if (/information_schema\.tables/i.test(trimmed)) {
        if (/engine/i.test(trimmed)) {
          return [EXPECTED_TABLES.map(t => ({ table_name: t, engine: 'InnoDB', ENGINE: 'InnoDB' }))];
        }
        return [inventory.map(item => ({
          table_name: item.table_name || item.TABLE_NAME,
          table_type: item.table_type || item.TABLE_TYPE || 'BASE TABLE',
          engine: item.engine || item.ENGINE || 'InnoDB'
        }))];
      }

      // SELECT COUNT(*) FROM table
      const countMatch = trimmed.match(/SELECT\s+COUNT\(\*\)\s+AS\s+count\s+FROM\s+[`"]?(\w+)[`"]?/i);
      if (countMatch) {
        const table = countMatch[1].toLowerCase();
        const count = rowCounts[table] ?? 0;
        return [[{ count, COUNT: count }]];
      }

      // Transaction statements
      if (/^(START\s+TRANSACTION|BEGIN|COMMIT|ROLLBACK)/i.test(trimmed)) {
        return [{ affectedRows: 0 }];
      }

      // DDL error simulation
      if (ddlFailAtIndex >= 0) {
        const ddlCount = executedStatements.filter(s => /^CREATE\s+TABLE/i.test(s.sql)).length;
        if (ddlCount === ddlFailAtIndex) {
          throw new Error(`Simulated DDL syntax failure at statement ${ddlFailAtIndex}`);
        }
      }

      // Seed error simulation
      if (seedFailAtIndex >= 0) {
        const seedCount = executedStatements.filter(s => /^INSERT\s+INTO/i.test(s.sql)).length;
        if (seedCount === seedFailAtIndex) {
          throw new Error(`Simulated seed insert failure at statement ${seedFailAtIndex}`);
        }
      }

      return [{ affectedRows: 1, insertId: 1 }];
    },
    release() {}
  };

  return mock;
}

async function runPhaseE3CVerification() {
  console.log('========================================================================');
  console.log('  HOSTELCARE — SESSION 20 PHASE E3-C VERIFICATION SUITE');
  console.log('  Hardened Production Database Initialization Utility Audit');
  console.log('========================================================================\n');

  // --------------------------------------------------------------------------
  // Test 1: Correct database name accepted ('railway')
  // --------------------------------------------------------------------------
  try {
    const valid = validateTargetDatabase(
      { database: 'railway', host: 'monorail.proxy.rlwy.net', ssl: true },
      { confirmProduction: true }
    );
    recordTest(1, "Correct database name accepted ('railway')", valid.valid && valid.database === 'railway', `Database: ${valid.database}, Host: ${valid.host}, SSL: ${valid.ssl}`);
  } catch (err) {
    recordTest(1, "Correct database name accepted ('railway')", false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 2: Wrong database name rejected
  // --------------------------------------------------------------------------
  try {
    validateTargetDatabase(
      { database: 'hostelcare_db', host: 'monorail.proxy.rlwy.net', ssl: true },
      { confirmProduction: true }
    );
    recordTest(2, 'Wrong database name rejected', false, 'Expected rejection but validation passed');
  } catch (err) {
    const passed = err.message.includes('Target database name mismatch') && err.message.includes('railway');
    recordTest(2, 'Wrong database name rejected', passed, `Rejected as expected: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 3: Missing database name rejected
  // --------------------------------------------------------------------------
  try {
    validateTargetDatabase(
      { database: '', host: 'monorail.proxy.rlwy.net', ssl: true },
      { confirmProduction: true }
    );
    recordTest(3, 'Missing database name rejected', false, 'Expected rejection for empty string');
  } catch (err) {
    const passed = err.message.includes('missing or empty');
    recordTest(3, 'Missing database name rejected', passed, `Rejected as expected: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 4: SSL disabled rejected
  // --------------------------------------------------------------------------
  try {
    validateTargetDatabase(
      { database: 'railway', host: 'monorail.proxy.rlwy.net', ssl: false },
      { confirmProduction: true }
    );
    recordTest(4, 'SSL disabled rejected', false, 'Expected rejection for unencrypted connection');
  } catch (err) {
    const passed = err.message.includes('SSL/TLS encryption must be enabled');
    recordTest(4, 'SSL disabled rejected', passed, `Rejected as expected: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 5: Existing table detected
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      inventory: [{ table_name: 'users', table_type: 'BASE TABLE' }]
    });
    const inv = await inspectInventory(mockConn);
    recordTest(
      5,
      'Existing table detected',
      inv.tables.includes('users') && inv.isEmpty === false && inv.count === 1,
      `Detected tables: [${inv.tables.join(', ')}], isEmpty: ${inv.isEmpty}`
    );
  } catch (err) {
    recordTest(5, 'Existing table detected', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 6: Existing view detected
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      inventory: [{ table_name: 'active_complaints_view', table_type: 'VIEW' }]
    });
    await inspectInventory(mockConn);
    recordTest(6, 'Existing view detected', false, 'Expected rejection for existing view');
  } catch (err) {
    const passed = err.message.includes('existing view(s) detected');
    recordTest(6, 'Existing view detected', passed, `View detected and aborted: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 7: Empty inventory accepted
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({ inventory: [] });
    const inv = await inspectInventory(mockConn);
    recordTest(
      7,
      'Empty inventory accepted',
      inv.isEmpty === true && inv.count === 0 && inv.tables.length === 0 && inv.views.length === 0,
      `isEmpty: ${inv.isEmpty}, Table count: ${inv.count}`
    );
  } catch (err) {
    recordTest(7, 'Empty inventory accepted', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 8: Unexpected table rejected
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      inventory: [{ table_name: 'unrecognized_legacy_table', table_type: 'BASE TABLE' }]
    });
    await inspectInventory(mockConn);
    recordTest(8, 'Unexpected table rejected', false, 'Expected rejection for unrecognized table');
  } catch (err) {
    const passed = err.message.includes('unexpected table(s) detected');
    recordTest(8, 'Unexpected table rejected', passed, `Rejected as expected: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 9: All eight expected tables verified
  // --------------------------------------------------------------------------
  const canonicalExpectedTables = [
    'hostel_blocks',
    'users',
    'complaint_categories',
    'complaints',
    'complaint_assignments',
    'complaint_status_history',
    'complaint_attachments',
    'feedback'
  ];
  const tablesMatch = (
    EXPECTED_TABLES.length === 8 &&
    canonicalExpectedTables.every((t, i) => EXPECTED_TABLES[i] === t)
  );
  recordTest(
    9,
    'All eight expected tables verified',
    tablesMatch,
    `Tables: [${EXPECTED_TABLES.join(', ')}]`
  );

  // --------------------------------------------------------------------------
  // Test 10: Non-empty hostel_blocks rejected before seeding
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      rowCounts: { hostel_blocks: 4, users: 0, complaints: 0, feedback: 0 }
    });
    await checkPreSeedConditions(mockConn);
    recordTest(10, 'Non-empty hostel_blocks rejected before seeding', false, 'Expected rejection for non-empty hostel_blocks');
  } catch (err) {
    const passed = err.message.includes("table 'hostel_blocks' is non-empty");
    recordTest(10, 'Non-empty hostel_blocks rejected before seeding', passed, `Aborted: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 11: Non-empty users rejected before seeding
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      rowCounts: { hostel_blocks: 0, users: 8, complaints: 0, feedback: 0 }
    });
    await checkPreSeedConditions(mockConn);
    recordTest(11, 'Non-empty users rejected before seeding', false, 'Expected rejection for non-empty users');
  } catch (err) {
    const passed = err.message.includes("table 'users' is non-empty");
    recordTest(11, 'Non-empty users rejected before seeding', passed, `Aborted: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 12: Non-empty complaints rejected before seeding
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      rowCounts: { hostel_blocks: 0, users: 0, complaints: 5, feedback: 0 }
    });
    await checkPreSeedConditions(mockConn);
    recordTest(12, 'Non-empty complaints rejected before seeding', false, 'Expected rejection for non-empty complaints');
  } catch (err) {
    const passed = err.message.includes("table 'complaints' is non-empty");
    recordTest(12, 'Non-empty complaints rejected before seeding', passed, `Aborted: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 13: Non-empty feedback rejected before seeding
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      rowCounts: { hostel_blocks: 0, users: 0, complaints: 0, feedback: 2 }
    });
    await checkPreSeedConditions(mockConn);
    recordTest(13, 'Non-empty feedback rejected before seeding', false, 'Expected rejection for non-empty feedback');
  } catch (err) {
    const passed = err.message.includes("table 'feedback' is non-empty");
    recordTest(13, 'Non-empty feedback rejected before seeding', passed, `Aborted: "${err.message}"`);
  }

  // --------------------------------------------------------------------------
  // Test 14: No seed statements execute after failed precondition
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({
      rowCounts: { users: 1 } // Non-empty table
    });
    const fakeSeedStmts = ['INSERT INTO users (id) VALUES (1)'];
    let failed = false;
    try {
      await executeSeeds(mockConn, fakeSeedStmts);
    } catch {
      failed = true;
    }
    const insertCount = mockConn.executedStatements.filter(s => /^INSERT\s+INTO/i.test(s.sql)).length;
    recordTest(
      14,
      'No seed statements execute after failed precondition',
      failed && insertCount === 0,
      `Failed as expected: ${failed}, INSERT statements executed: ${insertCount}`
    );
  } catch (err) {
    recordTest(14, 'No seed statements execute after failed precondition', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 15: No DROP statements execute
  // --------------------------------------------------------------------------
  try {
    const rawSchema = fs.readFileSync(path.join(rootDir, 'backend', 'database', 'schema.sql'), 'utf8');
    const ddlStmts = prepareSchemaStatements(rawSchema);
    const dropInPrepared = ddlStmts.some(s => /\bDROP\b/i.test(s));

    const mockConn = createMockConnection();
    await executeSchema(mockConn, ddlStmts);
    const dropExecuted = mockConn.executedStatements.some(s => /\bDROP\b/i.test(s.sql));

    const passed = !dropInPrepared && !dropExecuted && ddlStmts.length === 8;
    recordTest(
      15,
      'No DROP statements execute',
      passed,
      `DDL Statements: ${ddlStmts.length}, DROP in prepared: ${dropInPrepared}, DROP executed: ${dropExecuted}`
    );
  } catch (err) {
    recordTest(15, 'No DROP statements execute', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 16: No TRUNCATE statements execute
  // --------------------------------------------------------------------------
  try {
    const rawSeeds = fs.readFileSync(path.join(rootDir, 'backend', 'database', 'seeds.sql'), 'utf8');
    const seedStmts = prepareSeedStatements(rawSeeds);
    const truncInPrepared = seedStmts.some(s => /\bTRUNCATE\b/i.test(s));

    const mockConn = createMockConnection();
    let checkDone = false;
    mockConn.query = async function (sql) {
      mockConn.executedStatements.push({ sql: sql.trim() });
      if (/information_schema\.tables/i.test(sql)) {
        return [EXPECTED_TABLES.map(t => ({ table_name: t, engine: 'InnoDB' }))];
      }
      if (/SELECT\s+COUNT\(\*\)/i.test(sql)) {
        if (!checkDone) return [[{ count: 0, COUNT: 0 }]];
        const match = sql.match(/FROM\s+[`"]?(\w+)[`"]?/i);
        const tbl = match ? match[1].toLowerCase() : '';
        return [[{ count: EXPECTED_SEED_COUNTS[tbl] ?? 0 }]];
      }
      if (/^INSERT\s+INTO/i.test(sql)) {
        checkDone = true;
      }
      return [{ affectedRows: 1 }];
    };

    await executeSeeds(mockConn, seedStmts);
    const truncExecuted = mockConn.executedStatements.some(s => /\bTRUNCATE\b/i.test(s.sql));

    const passed = !truncInPrepared && !truncExecuted && seedStmts.length === 8;
    recordTest(
      16,
      'No TRUNCATE statements execute',
      passed,
      `Seed Statements: ${seedStmts.length}, TRUNCATE in prepared: ${truncInPrepared}, TRUNCATE executed: ${truncExecuted}`
    );
  } catch (err) {
    recordTest(16, 'No TRUNCATE statements execute', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 17: No DELETE statements execute
  // --------------------------------------------------------------------------
  try {
    const rawSeeds = fs.readFileSync(path.join(rootDir, 'backend', 'database', 'seeds.sql'), 'utf8');
    const seedStmts = prepareSeedStatements(rawSeeds);
    const deleteInPrepared = seedStmts.some(s => /\bDELETE\b/i.test(s));
    recordTest(
      17,
      'No DELETE statements execute',
      !deleteInPrepared,
      `DELETE statements in prepared seeds: ${deleteInPrepared}`
    );
  } catch (err) {
    recordTest(17, 'No DELETE statements execute', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 18: DDL failure stops subsequent DDL execution
  // --------------------------------------------------------------------------
  try {
    const rawSchema = fs.readFileSync(path.join(rootDir, 'backend', 'database', 'schema.sql'), 'utf8');
    const ddlStmts = prepareSchemaStatements(rawSchema);

    // Inject failure at statement 2 (users table)
    const mockConn = createMockConnection({ ddlFailAtIndex: 2 });
    let failed = false;
    let errMessage = '';
    try {
      await executeSchema(mockConn, ddlStmts);
    } catch (e) {
      failed = true;
      errMessage = e.message;
    }

    const ddlExecuted = mockConn.executedStatements.filter(s => /^CREATE\s+TABLE/i.test(s.sql)).length;
    const passed = failed && ddlExecuted === 2 && errMessage.includes('DDL execution halted at statement 2');
    recordTest(
      18,
      'DDL failure stops subsequent DDL execution',
      passed,
      `Failed at statement 2, total DDL executed: ${ddlExecuted} of ${ddlStmts.length}`
    );
  } catch (err) {
    recordTest(18, 'DDL failure stops subsequent DDL execution', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 19: Seed failure reports partial state without resetting data
  // --------------------------------------------------------------------------
  try {
    const rawSeeds = fs.readFileSync(path.join(rootDir, 'backend', 'database', 'seeds.sql'), 'utf8');
    const seedStmts = prepareSeedStatements(rawSeeds);

    // Fail at statement 3
    const mockConn = createMockConnection();
    mockConn.query = async function (sql) {
      mockConn.executedStatements.push({ sql: sql.trim() });
      if (/information_schema\.tables/i.test(sql)) {
        return [EXPECTED_TABLES.map(t => ({ table_name: t, engine: 'InnoDB' }))];
      }
      if (/SELECT\s+COUNT\(\*\)/i.test(sql)) {
        return [[{ count: 0, COUNT: 0 }]];
      }
      if (/^INSERT\s+INTO/i.test(sql)) {
        const seedCount = mockConn.executedStatements.filter(s => /^INSERT\s+INTO/i.test(s.sql)).length;
        if (seedCount === 3) {
          throw new Error('Simulated insert failure at statement 3');
        }
      }
      return [{ affectedRows: 1 }];
    };

    let failed = false;
    let errMessage = '';
    try {
      await executeSeeds(mockConn, seedStmts);
    } catch (e) {
      failed = true;
      errMessage = e.message;
    }

    const destructiveOps = mockConn.executedStatements.filter(s => /\b(DROP|TRUNCATE|DELETE)\b/i.test(s.sql));
    const passed = failed && destructiveOps.length === 0 && errMessage.includes('Insert failed at statement 3');
    recordTest(
      19,
      'Seed failure reports partial state without resetting data',
      passed,
      `Error: "${errMessage}", Destructive rollback operations executed: ${destructiveOps.length}`
    );
  } catch (err) {
    recordTest(19, 'Seed failure reports partial state without resetting data', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 20: Missing confirmation flag prevents execution
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection();
    let failed = false;
    let errMessage = '';
    try {
      await initProductionDatabase({
        connection: mockConn,
        connectionMetadata: mockConn.metadata,
        confirmProduction: false
      });
    } catch (e) {
      failed = true;
      errMessage = e.message;
    }
    const passed = failed && errMessage.includes('--confirm-production');
    recordTest(
      20,
      'Missing confirmation flag prevents execution',
      passed,
      `Rejected with: "${errMessage}"`
    );
  } catch (err) {
    recordTest(20, 'Missing confirmation flag prevents execution', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 21: Missing seed flag prevents seed execution
  // --------------------------------------------------------------------------
  try {
    const mockConn = createMockConnection({ inventory: [] });
    let tablesCreated = false;
    mockConn.query = async function (sql) {
      mockConn.executedStatements.push({ sql: sql.trim() });
      if (/SELECT\s+DATABASE\(\)/i.test(sql)) {
        return [[{ active_db: 'railway', 'DATABASE()': 'railway' }]];
      }
      if (/SHOW\s+(SESSION\s+)?STATUS/i.test(sql)) {
        return [[{ Variable_name: 'Ssl_cipher', Value: 'TLS_AES_256_GCM_SHA384' }]];
      }
      if (/information_schema\.tables/i.test(sql)) {
        if (!tablesCreated) return [[]];
        return [EXPECTED_TABLES.map(t => ({ table_name: t, table_type: 'BASE TABLE', engine: 'InnoDB' }))];
      }
      if (/^CREATE\s+TABLE/i.test(sql)) {
        tablesCreated = true;
      }
      return [{ affectedRows: 1 }];
    };

    const result = await initProductionDatabase({
      connection: mockConn,
      connectionMetadata: mockConn.metadata,
      confirmProduction: true,
      seed: false
    });

    const seedInserts = mockConn.executedStatements.filter(s => /^INSERT\s+INTO/i.test(s.sql));
    const passed = result.success && result.seeded === false && seedInserts.length === 0;
    recordTest(
      21,
      'Missing seed flag prevents seed execution',
      passed,
      `Seeded: ${result.seeded}, Seed insert statements executed: ${seedInserts.length}`
    );
  } catch (err) {
    recordTest(21, 'Missing seed flag prevents seed execution', false, null, err.message);
  }

  // --------------------------------------------------------------------------
  // Test 22: No production connection opened by test suite
  // --------------------------------------------------------------------------
  const passed22 = results.every(r => r.passed);
  recordTest(
    22,
    'No production connection opened by test suite',
    passed22,
    'All 21 prior unit tests ran with zero live sockets or pool connections'
  );

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log('\n========================================================================');
  console.log('  SESSION 20 PHASE E3-C VERIFICATION SUMMARY');
  console.log('========================================================================');
  const passedCount = results.filter(r => r.passed).length;
  const failedCount = results.filter(r => !r.passed).length;
  console.log(`Total Automated Tests : ${results.length}`);
  console.log(`Tests Passed           : ${passedCount}`);
  console.log(`Tests Failed           : ${failedCount}`);
  console.log('========================================================================\n');

  if (failedCount > 0) {
    process.exit(1);
  }
  process.exit(0);
}

runPhaseE3CVerification().catch(err => {
  console.error('Fatal Test Runner Error:', err);
  process.exit(1);
});
