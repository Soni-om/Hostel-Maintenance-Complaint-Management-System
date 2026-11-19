/**
 * HostelCare — Express Application Initialization & Middleware Stack
 * Architecture: REST API Layer, Static Frontend Serving, Health Probes, and Centralized Error Handling
 */

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pool, { testConnection, checkSchemaReadiness, REQUIRED_TABLES } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import staffRoutes from './routes/staffRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import complaintRoutes from './routes/complaintRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import statsRoutes from './routes/statsRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// ==========================================
// 1. Core Global Middleware
// ==========================================

// Trust reverse proxy headers in cloud environments (Railway, Render, AWS, Nginx)
app.set('trust proxy', 1);

// Cross-Origin Resource Sharing (CORS) allowlist
const rawFrontendOrigin = process.env.FRONTEND_ORIGIN || process.env.CLIENT_URL || '';
const configuredOrigins = rawFrontendOrigin
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

// Explicit production and staging frontend origins
const standardOrigins = [
  'https://hostel-maintenance-complaint-manage.vercel.app',
  'https://staging-backend-staging-7fe32b90.up.railway.app'
];
const allowedOrigins = Array.from(new Set([...standardOrigins, ...configuredOrigins]));

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (e.g. mobile apps, curl, server-to-server)
    if (!origin) {
      return callback(null, true);
    }
    // Strict security: Reject wildcard with credentials
    if (origin === '*' || allowedOrigins.includes('*')) {
      const error = new Error('CORS blocked: Wildcard origin is forbidden for credentialed APIs.');
      error.statusCode = 403;
      return callback(error);
    }
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    // Allow verified Vercel preview/production domains and Railway deployment domains
    try {
      const parsed = new URL(origin);
      if (parsed.hostname.endsWith('.vercel.app')) {
        return callback(null, true);
      }
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]') {
        return callback(null, true);
      }
      if (parsed.hostname.endsWith('.up.railway.app')) {
        return callback(null, true);
      }
    } catch {}
    const error = new Error(`CORS blocked: Origin '${origin}' is not in the allowed list.`);
    error.statusCode = 403;
    return callback(error);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['Content-Disposition']
};
app.use(cors(corsOptions));

// Body Parsing Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Diagnostic Request Logger (Development Mode)
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.originalUrl}`);
  next();
});

// ==========================================
// 2. Static File Serving & Uploads Guard
// ==========================================

// Serve frontend static assets (HTML, CSS, JS, images)
const frontendPath = path.join(__dirname, '..', '..', 'frontend');
app.use(express.static(frontendPath));

// Uploads Access Guard: Direct public access to student photographs is forbidden
app.use('/uploads', (req, res) => {
  return res.status(403).json({
    success: false,
    message: 'Access Denied: Direct public access to complaint attachments is forbidden. Authentication and authorization required.'
  });
});

// ==========================================
// 3. Health, Liveness & Schema Readiness Routes
// ==========================================
const apiPrefix = process.env.API_PREFIX || '/api/v1';

/**
 * Lightweight liveness probe: verifies Express process is running and unblocked.
 * Returns HTTP 200 immediately without executing database queries.
 */
function handleLivenessCheck(req, res) {
  return res.status(200).json({
    status: 'alive',
    application: 'HostelCare',
    version: '1.0.0',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  });
}

/**
 * Dedicated schema readiness probe: verifies MySQL connectivity AND presence of all 8 required tables.
 * Returns HTTP 200 if schema is complete, HTTP 503 if disconnected or tables are missing.
 * Never executes DDL, migrations, or database writes.
 */
async function handleReadinessCheck(req, res) {
  const readiness = await checkSchemaReadiness();
  const statusCode = readiness.ready ? 200 : 503;

  return res.status(statusCode).json({
    status: readiness.ready ? 'ready' : 'not_ready',
    application: 'HostelCare',
    version: '1.0.0',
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
}

/**
 * Backward-compatible general health check handler.
 * Evaluates both MySQL connection and schema completeness.
 * Returns HTTP 200 only when healthy and schema is complete; HTTP 503 otherwise.
 */
async function handleHealthCheck(req, res) {
  const readiness = await checkSchemaReadiness();
  const isHealthy = readiness.ready;
  const statusCode = isHealthy ? 200 : 503;

  return res.status(statusCode).json({
    status: isHealthy ? 'healthy' : 'degraded',
    application: 'HostelCare',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    database: {
      status: readiness.connected ? 'connected' : 'disconnected',
      schema: readiness.ready ? 'complete' : (readiness.connected ? 'incomplete' : 'unreachable'),
      latencyMs: readiness.latencyMs,
      database: readiness.connected ? (readiness.database || 'hostelcare_db') : undefined,
      ...(!isHealthy && {
        message: readiness.connected
          ? 'Database schema is incomplete'
          : 'Database service is temporarily unavailable'
      })
    }
  });
}

/**
 * Dedicated database health check handler
 */
async function handleDbHealthCheck(req, res) {
  const dbHealth = await testConnection();
  const statusCode = dbHealth.success ? 200 : 503;

  return res.status(statusCode).json({
    success: dbHealth.success,
    database: {
      status: dbHealth.success ? 'connected' : 'disconnected',
      latencyMs: dbHealth.latencyMs,
      targetDatabase: dbHealth.success ? (dbHealth.database || 'hostelcare_db') : undefined,
      ...(!dbHealth.success && { message: 'Database service is temporarily unreachable' })
    },
    timestamp: new Date().toISOString()
  });
}

// Liveness Probes (Process Health)
app.get('/api/live', handleLivenessCheck);
app.get('/api/health/live', handleLivenessCheck);
app.get(`${apiPrefix}/live`, handleLivenessCheck);

// Readiness Probes (Database & Schema Health)
app.get('/api/ready', handleReadinessCheck);
app.get('/api/health/ready', handleReadinessCheck);
app.get(`${apiPrefix}/ready`, handleReadinessCheck);

// General Health Check Endpoints (Backward Compatible)
app.get('/api/health', handleHealthCheck);
app.get('/api/health/db', handleDbHealthCheck);
app.get(`${apiPrefix}/health`, handleHealthCheck);
app.get(`${apiPrefix}/health/db`, handleDbHealthCheck);

// Middleware Echo Diagnostic Endpoint (Verifies express.json and express.urlencoded)
app.post('/api/test-echo', (req, res) => {
  return res.status(200).json({
    success: true,
    contentType: req.headers['content-type'],
    body: req.body
  });
});

// Root route handler: serve landing page
app.get('/', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// ==========================================
// 4. Feature Routes (Authentication & Identity)
// Guarded by Schema Readiness Gate
// ==========================================

/**
 * Schema Readiness Gate Middleware.
 * Prevents business endpoints from executing queries when schema is uninitialized or DB is down.
 */
async function requireSchemaReadiness(req, res, next) {
  const readiness = await checkSchemaReadiness();
  if (!readiness.ready) {
    return res.status(503).json({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Application database is currently initializing or unavailable. Please retry shortly.'
    });
  }
  next();
}

app.use('/api/auth', requireSchemaReadiness, authRoutes);
app.use(`${apiPrefix}/auth`, requireSchemaReadiness, authRoutes);

// User Administration & Account Provisioning (Admin only)
app.use('/api/users', requireSchemaReadiness, userRoutes);
app.use(`${apiPrefix}/users`, requireSchemaReadiness, userRoutes);

// Staff Operations & Maintenance Queue (Staff & Admin only)
app.use('/api/staff', requireSchemaReadiness, staffRoutes);
app.use(`${apiPrefix}/staff`, requireSchemaReadiness, staffRoutes);

// Complaint Categories Master (Student, Staff, Admin)
app.use('/api/categories', requireSchemaReadiness, categoryRoutes);
app.use(`${apiPrefix}/categories`, requireSchemaReadiness, categoryRoutes);

// Maintenance Complaints (Student submission)
app.use('/api/complaints', requireSchemaReadiness, complaintRoutes);
app.use(`${apiPrefix}/complaints`, requireSchemaReadiness, complaintRoutes);

// Administrator Operations & System Governance (Admin only)
app.use('/api/admin', requireSchemaReadiness, adminRoutes);
app.use(`${apiPrefix}/admin`, requireSchemaReadiness, adminRoutes);

// Dashboard Statistics (Role-scoped for Student, Staff, Admin)
app.use('/api/stats', requireSchemaReadiness, statsRoutes);
app.use(`${apiPrefix}/stats`, requireSchemaReadiness, statsRoutes);

// ==========================================
// 5. Centralized 404 Route Handler
// ==========================================
app.use('/api/*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint '${req.originalUrl}' not found on HostelCare server.`
  });
});

// ==========================================
// 6. Centralized Error Handling Middleware
// ==========================================
app.use((err, req, res, next) => {
  // Handle invalid/malformed JSON syntax from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON payload received. Request body syntax is malformed.'
    });
  }

  // Handle Multer upload errors
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        success: false,
        code: 'FILE_TOO_LARGE',
        message: 'File size exceeds maximum permitted limit of 5MB.'
      });
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        code: 'UNEXPECTED_FILE',
        message: 'Unexpected file field or too many files. Only a single photo is permitted.'
      });
    }
    if (err.code === 'LIMIT_PART_COUNT') {
      return res.status(400).json({
        success: false,
        code: 'LIMIT_PART_COUNT',
        message: 'Too many parts in multipart request. Maximum 25 parts permitted.'
      });
    }
    if (err.code === 'LIMIT_FIELD_COUNT') {
      return res.status(400).json({
        success: false,
        code: 'LIMIT_FIELD_COUNT',
        message: 'Too many form fields in multipart request. Maximum 20 fields permitted.'
      });
    }
    return res.status(400).json({
      success: false,
      code: err.code,
      message: err.message || 'File upload error.'
    });
  }

  // Handle image validation and format errors (HTTP 415)
  if (
    err.statusCode === 415 ||
    err.code === 'UNSUPPORTED_MEDIA_TYPE' ||
    err.code === 'INVALID_IMAGE_SIGNATURE' ||
    err.code === 'CORRUPTED_IMAGE'
  ) {
    return res.status(415).json({
      success: false,
      code: err.code || 'UNSUPPORTED_MEDIA_TYPE',
      message: err.message || 'Unsupported or invalid image format. Only JPEG, PNG, and WEBP images are permitted.'
    });
  }

  console.error('Unhandled Server Error:', err);
  const statusCode = err.status || err.statusCode || 500;

  res.status(statusCode).json({
    success: false,
    message: err.message || 'An unexpected internal server error occurred.',
    // Never expose stack trace in production environments
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

export default app;
