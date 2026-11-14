/**
 * HostelCare — Secure In-Environment Read-Only Production Database Inspection
 * Session 20: Phase E3-D.1.2
 *
 * STRICT EXECUTION RULES:
 * 1. Strictly READ-ONLY. Zero DDL/DML write statements (no CREATE, ALTER, DROP, INSERT, UPDATE, DELETE, TRUNCATE).
 * 2. Connects ONLY to target database 'railway'.
 * 3. Inspects active database identity, table/view inventory, and SSL cipher.
 * 4. Sanitizes all output (never reveals passwords, tokens, or raw connection strings).
 */

import mysql from 'mysql2/promise';

/**
 * Sanitizes connection info for logging
 */
export function sanitizeHost(host) {
  if (!host) return 'unknown';
  if (host === 'localhost' || host === '127.0.0.1') return host;
  if (host.includes('railway.internal')) return '[internal-railway-host]';
  if (host.includes('rlwy.net')) return '[railway-proxy-host]';
  return '[redacted-host]';
}

/**
 * Inspects environment variable presence (boolean only, zero values)
 */
export function inspectEnvironmentAvailability() {
  return {
    MYSQLHOST: Boolean(process.env.MYSQLHOST),
    MYSQLPORT: Boolean(process.env.MYSQLPORT),
    MYSQLUSER: Boolean(process.env.MYSQLUSER),
    MYSQLDATABASE: Boolean(process.env.MYSQLDATABASE),
    MYSQL_URL: Boolean(process.env.MYSQL_URL),
    DATABASE_URL: Boolean(process.env.DATABASE_URL),
    DB_SSL: Boolean(process.env.DB_SSL)
  };
}

/**
 * Builds sanitized connection configuration
 */
export function buildConnectionConfig(customEnv = process.env) {
  const uri = customEnv.DATABASE_URL || customEnv.MYSQL_URL || null;
  const enableSsl = customEnv.DB_SSL === 'true' ||
    customEnv.MYSQL_SSL === 'true' ||
    Boolean(customEnv.DB_SSL_CA);

  let sslOptions = undefined;
  if (enableSsl) {
    sslOptions = {
      rejectUnauthorized: customEnv.DB_SSL_REJECT_UNAUTHORIZED === 'true'
    };
    if (customEnv.DB_SSL_CA) {
      sslOptions.ca = customEnv.DB_SSL_CA;
    }
  }

  if (uri) {
    return {
      uri,
      waitForConnections: true,
      connectionLimit: 1,
      ...(sslOptions && { ssl: sslOptions })
    };
  }

  return {
    host: customEnv.MYSQLHOST || customEnv.DB_HOST || 'localhost',
    port: parseInt(customEnv.MYSQLPORT || customEnv.DB_PORT, 10) || 3306,
    user: customEnv.MYSQLUSER || customEnv.DB_USER || 'root',
    password: customEnv.MYSQLPASSWORD || customEnv.DB_PASSWORD || '',
    database: customEnv.MYSQLDATABASE || customEnv.DB_NAME || 'railway',
    waitForConnections: true,
    connectionLimit: 1,
    ...(sslOptions && { ssl: sslOptions })
  };
}

/**
 * Executes read-only inspection against an active database connection or mock
 * @param {object} connection - mysql2 connection instance or mock
 * @returns {Promise<object>} Inspection report
 */
export async function runReadOnlyInspection(connection) {
  const result = {
    inspectionTimestamp: new Date().toISOString(),
    databaseIdentity: null,
    inventory: {
      totalTables: 0,
      totalViews: 0,
      baseTables: [],
      views: []
    },
    tls: {
      negotiated: false,
      cipher: null,
      certificateValidationEnabled: false
    },
    writesExecuted: 0,
    status: 'UNKNOWN'
  };

  // 1. Verify Database Identity
  const [dbRows] = await connection.query('SELECT DATABASE() AS active_db');
  const activeDb = dbRows && dbRows[0] ? dbRows[0].active_db : null;
  result.databaseIdentity = activeDb;

  if (activeDb !== 'railway') {
    result.status = 'TARGET_DATABASE_MISMATCH';
    throw new Error(`CRITICAL: Active database '${activeDb}' is not the authorized target 'railway'`);
  }

  // 2. Query Table & View Inventory
  const [tableRows] = await connection.query(
    `SELECT TABLE_NAME, TABLE_TYPE, ENGINE 
     FROM information_schema.tables 
     WHERE TABLE_SCHEMA = DATABASE() 
     ORDER BY TABLE_NAME ASC`
  );

  if (Array.isArray(tableRows)) {
    for (const row of tableRows) {
      const name = row.TABLE_NAME || row.table_name;
      const type = row.TABLE_TYPE || row.table_type;
      const engine = row.ENGINE || row.engine || 'N/A';

      if (type === 'BASE TABLE') {
        result.inventory.totalTables++;
        result.inventory.baseTables.push({ name, engine });
      } else if (type === 'VIEW') {
        result.inventory.totalViews++;
        result.inventory.views.push({ name });
      }
    }
  }

  // 3. Query TLS Status
  const [sslRows] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  if (Array.isArray(sslRows) && sslRows.length > 0) {
    const cipherVal = sslRows[0].Value || sslRows[0].value || '';
    result.tls.cipher = cipherVal || 'NONE';
    result.tls.negotiated = Boolean(cipherVal && cipherVal.trim() !== '');
  }

  // Check if certificate verification is requested
  result.tls.certificateValidationEnabled = process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true';

  // 4. Confirm zero writes
  result.writesExecuted = 0;
  result.status = 'INSPECTION_COMPLETE';

  return result;
}

/**
 * Entry point when executed directly
 */
async function main() {
  console.log('='.repeat(65));
  console.log('HOSTELCARE — READ-ONLY PRODUCTION DATABASE INSPECTOR');
  console.log('Session 20: Phase E3-D.1.2');
  console.log('='.repeat(65));

  // 1. Environment variable inspection (boolean availability only)
  console.log('\n[1/3] Environment Variable Availability Check:');
  const envCheck = inspectEnvironmentAvailability();
  for (const [key, isPresent] of Object.entries(envCheck)) {
    console.log(`  - ${key}: ${isPresent ? 'PRESENT (true)' : 'NOT PRESENT (false)'}`);
  }

  // Check if connection parameters are available
  const hasUri = Boolean(process.env.DATABASE_URL || process.env.MYSQL_URL);
  const hasHost = Boolean(process.env.MYSQLHOST || process.env.DB_HOST);

  if (!hasUri && !hasHost) {
    console.log('\n[!] LIMITATION: No MySQL connection parameters available in the current execution environment.');
    console.log('    External execution cannot proceed without connection variables.');
    return;
  }

  console.log('\n[2/3] Establishing Read-Only MySQL Connection...');
  const config = buildConnectionConfig();

  let connection;
  try {
    connection = await mysql.createConnection(config);
    console.log('  Connection established.');

    console.log('\n[3/3] Executing Safe Read-Only Queries...');
    const report = await runReadOnlyInspection(connection);

    console.log('\nInspection Report:');
    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error('\n[!] Connection / Inspection failed:', err.message);
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

if (process.argv[1] && process.argv[1].endsWith('inspectProductionDatabase.js')) {
  main().catch(err => {
    console.error('Fatal error:', err.message);
    process.exit(1);
  });
}

