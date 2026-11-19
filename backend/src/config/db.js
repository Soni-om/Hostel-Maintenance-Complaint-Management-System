/**
 * HostelCare — MySQL Database Connection Pooling Module
 * Uses mysql2/promise for connection pooling and parameterized query execution
 * Supports local development, cloud managed MySQL, connection URIs, and TLS/SSL encryption
 */

import mysql from 'mysql2/promise';

let databaseUri = process.env.DATABASE_URL || process.env.MYSQL_URL || null;
if (databaseUri && process.env.RAILWAY_TCP_PROXY_DOMAIN && process.env.RAILWAY_TCP_PROXY_PORT) {
  if (process.env.USE_RAILWAY_PROXY === 'true' || process.env.RAILWAY_RUN === 'true') {
    databaseUri = databaseUri.replace('mysql.railway.internal:3306', `${process.env.RAILWAY_TCP_PROXY_DOMAIN}:${process.env.RAILWAY_TCP_PROXY_PORT}`);
  }
}

// SSL configuration for Cloud MySQL (e.g. Railway public proxy, Aiven, TiDB Cloud, AWS RDS)
const enableSsl = process.env.DB_SSL === 'true' ||
  process.env.MYSQL_SSL === 'true' ||
  Boolean(process.env.DB_SSL_CA);

let sslOptions = undefined;
if (enableSsl) {
  sslOptions = {
    rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true'
  };
  if (process.env.DB_SSL_CA) {
    sslOptions.ca = process.env.DB_SSL_CA;
  }
}

// Pool configuration
let poolConfig;
let connectionMetadata = {
  host: 'localhost',
  port: 3306,
  database: 'hostelcare_db',
  ssl: Boolean(sslOptions)
};

if (databaseUri) {
  try {
    const parsed = new URL(databaseUri);
    connectionMetadata = {
      host: parsed.hostname || 'cloud-host',
      port: parsed.port ? parseInt(parsed.port, 10) : 3306,
      database: parsed.pathname ? parsed.pathname.replace(/^\//, '') : 'hostelcare_db',
      ssl: Boolean(sslOptions) || parsed.searchParams.has('ssl')
    };
  } catch (e) {
    // URL parsing fallback
  }

  poolConfig = {
    uri: databaseUri,
    waitForConnections: true,
    connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT, 10) || 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    ...(sslOptions && { ssl: sslOptions })
  };
} else {
  connectionMetadata = {
    host: process.env.MYSQLHOST || process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.MYSQLPORT || process.env.DB_PORT, 10) || 3306,
    database: process.env.MYSQLDATABASE || process.env.DB_NAME || 'hostelcare_db',
    ssl: Boolean(sslOptions)
  };

  poolConfig = {
    host: connectionMetadata.host,
    user: process.env.MYSQLUSER || process.env.DB_USER || 'root',
    password: process.env.MYSQLPASSWORD || process.env.DB_PASSWORD || '',
    database: connectionMetadata.database,
    port: connectionMetadata.port,
    waitForConnections: true,
    connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT, 10) || 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    ...(sslOptions && { ssl: sslOptions })
  };
}

// Create the connection pool
const pool = mysql.createPool(poolConfig);

export const REQUIRED_TABLES = [
  'hostel_blocks',
  'users',
  'complaint_categories',
  'complaints',
  'complaint_assignments',
  'complaint_status_history',
  'complaint_attachments',
  'feedback'
];

export const SUCCESS_CACHE_TTL_MS = 3000;
export const ERROR_CACHE_TTL_MS = 1000;

const poolCaches = new WeakMap();
const inFlightPromises = new WeakMap();

/**
 * Resets the in-memory readiness cache (useful for testing and deterministic state resets)
 * @param {object} [targetPool] Optional pool to clear cache for; if omitted, clears default pool cache
 */
export function clearReadinessCache(targetPool = null) {
  const p = targetPool || pool;
  if (p && typeof p === 'object') {
    poolCaches.delete(p);
    inFlightPromises.delete(p);
  }
}

/**
 * Validates pool connectivity AND presence of all 8 required application base tables.
 * Safe read-only inspection. Never executes DDL or schema alterations.
 * Safely masks all credentials, hostnames, and internal errors.
 *
 * Implements:
 * 1. Base table filtering (table_type = 'BASE TABLE')
 * 2. Asymmetric caching (3000ms for success, 1000ms for error/incomplete)
 * 3. In-flight promise deduplication (single-flight pattern) for concurrent cache misses
 *
 * @param {object} [customPool] Optional connection pool (for isolated testing)
 * @param {{ force?: boolean }} [options] Options, e.g. force to bypass cache
 * @returns {Promise<{
 *   ready: boolean,
 *   connected: boolean,
 *   latencyMs: number,
 *   database: string,
 *   schema: 'complete'|'incomplete'|'unreachable',
 *   tablesPresent: number,
 *   tablesRequired: number,
 *   missingTables?: string[],
 *   error?: string,
 *   cached?: boolean
 * }>}
 */
export async function checkSchemaReadiness(customPool = null, options = {}) {
  const targetPool = customPool || pool;

  const now = Date.now();

  // 1. Asymmetric Cache Evaluation (3000ms success, 1000ms error/incomplete)
  if (!options.force && poolCaches.has(targetPool)) {
    const cached = poolCaches.get(targetPool);
    const ttl = cached.result.ready ? SUCCESS_CACHE_TTL_MS : ERROR_CACHE_TTL_MS;
    if (now - cached.time < ttl) {
      return { ...cached.result, cached: true };
    }
  }

  // 2. Single-Flight Promise Deduplication for concurrent cache misses
  if (!options.force && inFlightPromises.has(targetPool)) {
    return inFlightPromises.get(targetPool);
  }

  // 3. Query Execution with Guaranteed Resource Release and In-Flight Cleanup
  const executePromise = (async () => {
    const start = Date.now();
    try {
      const connection = await targetPool.getConnection();
      try {
        const [rows] = await connection.query(
          `SELECT LOWER(table_name) AS table_name 
           FROM information_schema.tables 
           WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'`
        );

        const latencyMs = Date.now() - start;
        const existingTables = new Set(
          (Array.isArray(rows) ? rows : []).map(r => (r.table_name || r.TABLE_NAME || '').toLowerCase())
        );

        const missingTables = REQUIRED_TABLES.filter(t => !existingTables.has(t));
        const isComplete = missingTables.length === 0;

        const result = {
          ready: isComplete,
          connected: true,
          latencyMs,
          database: connectionMetadata.database,
          schema: isComplete ? 'complete' : 'incomplete',
          tablesPresent: REQUIRED_TABLES.length - missingTables.length,
          tablesRequired: REQUIRED_TABLES.length,
          ...(missingTables.length > 0 && { missingTables })
        };

        poolCaches.set(targetPool, { result, time: Date.now() });
        return result;
      } finally {
        connection.release();
      }
    } catch (error) {
      const latencyMs = Date.now() - start;
      const result = {
        ready: false,
        connected: false,
        latencyMs,
        database: connectionMetadata.database,
        schema: 'unreachable',
        tablesPresent: 0,
        tablesRequired: REQUIRED_TABLES.length,
        error: 'Database service is temporarily unreachable'
      };

      poolCaches.set(targetPool, { result, time: Date.now() });
      return result;
    }
  })();

  inFlightPromises.set(targetPool, executePromise);

  try {
    return await executePromise;
  } finally {
    inFlightPromises.delete(targetPool);
  }
}

/**
 * Validates pool connectivity using a lightweight query (SELECT 1)
 * Safely masks all credentials and secrets
 * @returns {Promise<{ success: boolean, latencyMs: number, database: string, host: string, port: number, ssl: boolean }>}
 */
export async function testConnection() {
  const start = Date.now();
  try {
    const connection = await pool.getConnection();
    try {
      await connection.query('SELECT 1 AS health_check');
      const latencyMs = Date.now() - start;
      return {
        success: true,
        latencyMs,
        database: connectionMetadata.database,
        host: connectionMetadata.host,
        port: connectionMetadata.port,
        ssl: connectionMetadata.ssl
      };
    } finally {
      connection.release();
    }
  } catch (error) {
    const latencyMs = Date.now() - start;
    console.error('MySQL Pool Connection Error:', error.message);
    return {
      success: false,
      latencyMs,
      error: error.message,
      code: error.code,
      database: connectionMetadata.database,
      host: connectionMetadata.host
    };
  }
}

export default pool;

