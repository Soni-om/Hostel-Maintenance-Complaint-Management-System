/**
 * HostelCare — Enterprise Bulk User Import & Verification Service
 * Handles Excel (.xlsx) and CSV template generation, secure spreadsheet parsing,
 * strict row validation, collision avoidance, and transactional batch provisioning.
 */

import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import pool from '../config/db.js';
import UserModel from '../models/userModel.js';
import { generateUniqueUsername, isValidUsername, normalizeUsername } from '../utils/usernameGenerator.js';
import { createPasswordSetupToken, enqueueWelcomeEmail, processEmailOutbox } from './emailService.js';

const BCRYPT_SALT_ROUNDS = 10;
const NAME_REGEX = /^[a-zA-Z\s\.\-']{2,100}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

export const DEFAULT_MAX_IMPORT_ROWS = 1000;

/**
 * Returns configurable maximum allowed rows per bulk import batch
 * @returns {number}
 */
export function getMaxImportRows() {
  const envVal = parseInt(process.env.BULK_IMPORT_MAX_ROWS, 10);
  return !isNaN(envVal) && envVal > 0 ? envVal : DEFAULT_MAX_IMPORT_ROWS;
}

/**
 * Escapes values against CSV / Excel Formula Injection (DDE injection)
 * Any value starting with =, +, -, @, \t, or \r is prefixed with a single quote.
 */
export function sanitizeCellFormula(value) {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Generates official Excel (.xlsx) workbook import template for specified role
 * @param {'student'|'staff'} role
 * @returns {Promise<Buffer>}
 */
export async function generateTemplate(role) {
  const isStudent = role === 'student';
  const roleTitle = isStudent ? 'Student Resident' : 'Hostel Staff';

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HostelCare Institutional Administration';
  workbook.lastModifiedBy = 'HostelCare System';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet(`Import ${isStudent ? 'Students' : 'Staff'}`);

  if (isStudent) {
    worksheet.columns = [
      { header: 'Full Name *', key: 'name', width: 26 },
      { header: 'Official Email *', key: 'email', width: 34 },
      { header: 'Username (Optional)', key: 'username', width: 22 },
      { header: 'Contact Phone', key: 'phone', width: 18 },
      { header: 'Hostel Block *', key: 'hostel_block', width: 26 },
      { header: 'Room Number *', key: 'room_number', width: 16 }
    ];

    // Sample data rows
    worksheet.addRow({
      name: 'Rahul Sharma',
      email: 'rahul.cs23@hostelcare.edu',
      username: 'student.rahul001',
      phone: '9876543210',
      hostel_block: 'Block A (North Wing)',
      room_number: '101'
    });
    worksheet.addRow({
      name: 'Priya Patel',
      email: 'priya.ec24@hostelcare.edu',
      username: '',
      phone: '9876543211',
      hostel_block: 'Block B (South Wing)',
      room_number: '204'
    });
  } else {
    worksheet.columns = [
      { header: 'Full Name *', key: 'name', width: 26 },
      { header: 'Official Email *', key: 'email', width: 34 },
      { header: 'Username (Optional)', key: 'username', width: 22 },
      { header: 'Contact Phone', key: 'phone', width: 18 },
      { header: 'Staff Designation *', key: 'staff_designation', width: 26 },
      { header: 'Assigned Block (Optional)', key: 'hostel_block', width: 26 }
    ];

    // Sample data rows
    worksheet.addRow({
      name: 'Rajesh Kumar',
      email: 'rajesh.electrician@hostelcare.edu',
      username: 'staff.rajesh001',
      phone: '9876501234',
      staff_designation: 'Electrician',
      hostel_block: 'Block A (North Wing)'
    });
    worksheet.addRow({
      name: 'Suresh Verma',
      email: 'suresh.plumber@hostelcare.edu',
      username: '',
      phone: '9876505678',
      staff_designation: 'Plumber',
      hostel_block: ''
    });
  }

  // Header Styling (Institutional Navy)
  const headerRow = worksheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF163B70' }
    };
    cell.font = {
      name: 'Segoe UI',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  // Instructions Sheet
  const readmeSheet = workbook.addWorksheet('Instructions');
  readmeSheet.columns = [{ header: 'HostelCare Bulk User Onboarding Instructions', key: 'info', width: 90 }];
  readmeSheet.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF163B70' } };

  const guidelines = [
    '',
    `1. Columns marked with asterisk (*) are mandatory for ${roleTitle} creation.`,
    '2. Email addresses must be unique across the entire institution.',
    '3. Username is optional: if left blank, a unique sequential username will be automatically assigned.',
    '4. Do not include passwords in this file. The system automatically creates secure single-use activation links.',
    '5. Each imported user will receive an official welcome invitation email with a 48-hour password setup link.',
    '6. Avoid modifying the column header titles in Row 1 of the template sheet.',
    '7. Upload either this .xlsx file or export it as standard CSV (.csv) format.'
  ];

  guidelines.forEach((g) => readmeSheet.addRow([g]));

  return await workbook.xlsx.writeBuffer();
}

/**
 * Parses raw spreadsheet buffer (XLSX or CSV) and validates all rows against business rules
 * @param {Buffer} buffer
 * @param {string} filename
 * @param {'student'|'staff'} role
 * @returns {Promise<{ summary: { totalRows: number, validRows: number, invalidRows: number }, rows: Array<object> }>}
 */
export async function parseAndValidateImportFile(buffer, filename, role) {
  const isStudent = role === 'student';
  const ext = (filename || '').toLowerCase();
  const workbook = new ExcelJS.Workbook();
  workbook.calcProperties.fullCalcOnLoad = false;

  const rawRows = [];

  if (ext.endsWith('.csv')) {
    // Parse CSV line by line with robust field splitting
    const content = buffer.toString('utf-8').replace(/^\uFEFF/, '');
    const lines = content.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    if (lines.length > 0) {
      const splitCsvLine = (line) => {
        const result = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const char = line[i];
          if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
              cur += '"';
              i++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (char === ',' && !inQuotes) {
            result.push(cur.trim());
            cur = '';
          } else {
            cur += char;
          }
        }
        result.push(cur.trim());
        return result;
      };

      for (const line of lines) {
        rawRows.push(splitCsvLine(line));
      }
    }
  } else {
    // Parse XLSX
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (worksheet) {
      worksheet.eachRow({ includeEmpty: false }, (row) => {
        const values = [];
        row.eachCell({ includeEmpty: true }, (cell) => {
          let text = cell.text !== undefined ? cell.text : cell.value;
          if (typeof text === 'object' && text !== null && text.result !== undefined) {
            text = text.result;
          }
          values.push(text !== null && text !== undefined ? String(text).trim() : '');
        });
        rawRows.push(values);
      });
    }
  }

  if (rawRows.length < 2) {
    const error = new Error('Spreadsheet must contain at least a header row and at least one data row.');
    error.statusCode = 400;
    error.code = 'EMPTY_IMPORT_SPREADSHEET';
    throw error;
  }

  const maxRows = getMaxImportRows();
  const dataRowCount = rawRows.length - 1;
  if (dataRowCount > maxRows) {
    const error = new Error(`Import exceeds maximum allowed limit of ${maxRows.toLocaleString()} data rows. Found ${dataRowCount.toLocaleString()} rows. Please divide your file into smaller batches.`);
    error.statusCode = 400;
    error.code = 'BULK_IMPORT_LIMIT_EXCEEDED';
    throw error;
  }

  // 1. Map Header Indices
  const headerRow = rawRows[0].map(h => (h || '').toLowerCase().trim());

  const findColIndex = (...candidates) => {
    return headerRow.findIndex(h => candidates.some(c => h.includes(c)));
  };

  const nameIdx = findColIndex('full name', 'name', 'student name', 'staff name');
  const emailIdx = findColIndex('email', 'official email', 'mail');
  const usernameIdx = findColIndex('username', 'user name');
  const phoneIdx = findColIndex('phone', 'contact', 'mobile');
  const blockIdx = findColIndex('block', 'hostel block', 'assigned block');
  const roomIdx = findColIndex('room', 'room number');
  const designationIdx = findColIndex('designation', 'staff designation', 'role/trade');

  if (nameIdx === -1 || emailIdx === -1) {
    throw new Error('Spreadsheet must include columns for Full Name and Official Email.');
  }

  if (isStudent && (roomIdx === -1 || blockIdx === -1)) {
    throw new Error('Student import spreadsheet must include Hostel Block and Room Number columns.');
  }

  if (!isStudent && designationIdx === -1) {
    throw new Error('Staff import spreadsheet must include Staff Designation column.');
  }

  // Tracking sets for intra-file duplicate detection
  const seenEmails = new Set();
  const seenUsernames = new Set();
  const processedRows = [];

  // 2. Iterate data rows (starting at row index 1)
  for (let i = 1; i < rawRows.length; i++) {
    const row = rawRows[i];
    const rowNumber = i + 1; // 1-based spreadsheet row number

    const rawName = (nameIdx !== -1 ? row[nameIdx] : '') || '';
    const rawEmail = (emailIdx !== -1 ? row[emailIdx] : '') || '';
    const rawUsername = (usernameIdx !== -1 ? row[usernameIdx] : '') || '';
    const rawPhone = (phoneIdx !== -1 ? row[phoneIdx] : '') || '';
    const rawBlock = (blockIdx !== -1 ? row[blockIdx] : '') || '';
    const rawRoom = (roomIdx !== -1 ? row[roomIdx] : '') || '';
    const rawDesignation = (designationIdx !== -1 ? row[designationIdx] : '') || '';

    // Ignore completely empty rows
    if (!rawName && !rawEmail && !rawRoom && !rawDesignation) {
      continue;
    }

    const rowErrors = [];

    // Validation: Name
    const name = sanitizeCellFormula(rawName);
    if (!name) {
      rowErrors.push('Full Name is required.');
    } else if (!NAME_REGEX.test(name)) {
      rowErrors.push('Full Name must be 2-100 characters and contain only letters, spaces, hyphens, and periods.');
    }

    // Validation: Email
    const email = sanitizeCellFormula(rawEmail).toLowerCase();
    if (!email) {
      rowErrors.push('Official Email is required.');
    } else if (!EMAIL_REGEX.test(email)) {
      rowErrors.push('Invalid email address format.');
    } else if (seenEmails.has(email)) {
      rowErrors.push(`Duplicate email '${email}' found in spreadsheet.`);
    } else {
      seenEmails.add(email);
    }

    // Validation: Custom Username
    let username = sanitizeCellFormula(rawUsername);
    if (username) {
      username = normalizeUsername(username);
      if (!isValidUsername(username)) {
        rowErrors.push('Invalid username format. Must be 3-50 chars (letters, numbers, dots, hyphens, underscores).');
      } else if (seenUsernames.has(username)) {
        rowErrors.push(`Duplicate username '${username}' found in spreadsheet.`);
      } else {
        seenUsernames.add(username);
      }
    }

    // Validation: Phone
    const phone = sanitizeCellFormula(rawPhone);
    if (phone && !PHONE_REGEX.test(phone)) {
      rowErrors.push('Invalid contact phone format.');
    }

    // Validation: Role-specific fields
    let hostelBlock = sanitizeCellFormula(rawBlock);
    let roomNumber = sanitizeCellFormula(rawRoom);
    let staffDesignation = sanitizeCellFormula(rawDesignation);

    if (isStudent) {
      if (!hostelBlock) {
        rowErrors.push('Hostel Block is required for student accounts.');
      }
      if (!roomNumber) {
        rowErrors.push('Room Number is required for student accounts.');
      }
    } else {
      if (!staffDesignation) {
        rowErrors.push('Staff Designation is required for staff accounts.');
      }
    }

    processedRows.push({
      rowNumber,
      name,
      email,
      username: username || null,
      phone: phone || null,
      hostel_block: hostelBlock || null,
      room_number: roomNumber || null,
      staff_designation: staffDesignation || null,
      isValid: rowErrors.length === 0,
      errors: rowErrors
    });
  }

  // 3. Database Collisions Check (batch query existing emails and usernames)
  if (processedRows.length > 0) {
    const candidateEmails = processedRows.filter(r => r.email && r.isValid).map(r => r.email);
    const candidateUsernames = processedRows.filter(r => r.username && r.isValid).map(r => r.username);

    let existingEmailsSet = new Set();
    let existingUsernamesSet = new Set();

    try {
      if (candidateEmails.length > 0) {
        const [emailMatches] = await pool.query(
          `SELECT LOWER(email) AS email FROM users WHERE LOWER(email) IN (?)`,
          [candidateEmails]
        );
        existingEmailsSet = new Set(emailMatches.map(m => m.email.toLowerCase()));
      }

      if (candidateUsernames.length > 0) {
        const [userMatches] = await pool.query(
          `SELECT LOWER(username) AS username FROM users WHERE LOWER(username) IN (?)`,
          [candidateUsernames]
        );
        existingUsernamesSet = new Set(userMatches.map(m => m.username.toLowerCase()));
      }
    } catch (dbErr) {
      // In offline/test environments where MySQL connection is unreachable, proceed without blocking file validation
      console.warn('[BULK_IMPORT] DB collision lookup notice (offline mode):', dbErr.message);
    }

    for (const r of processedRows) {
      if (r.isValid) {
        if (existingEmailsSet.has(r.email.toLowerCase())) {
          r.isValid = false;
          r.errors.push(`An account with email '${r.email}' already exists in the system.`);
        }
        if (r.username && existingUsernamesSet.has(r.username.toLowerCase())) {
          r.isValid = false;
          r.errors.push(`Username '${r.username}' is already taken by another account.`);
        }
      }
    }
  }

  const validRows = processedRows.filter(r => r.isValid).length;
  const invalidRows = processedRows.filter(r => !r.isValid).length;

  return {
    summary: {
      totalRows: processedRows.length,
      validRows,
      invalidRows
    },
    rows: processedRows
  };
}

/**
 * Executes batch creation of validated rows within database transaction
 * @param {object} params
 * @param {number} params.adminId
 * @param {'student'|'staff'} params.role
 * @param {string} params.filename
 * @param {Array<object>} params.rows
 * @returns {Promise<{ jobId: number, totalProcessed: number, successCount: number, failureCount: number, errors: Array<object> }>}
 */
export async function executeBulkImport({ adminId, role, filename, rows }) {
  const isStudent = role === 'student';
  const validRows = (rows || []).filter(r => r.isValid);

  const maxRows = getMaxImportRows();
  if (validRows.length > maxRows) {
    const error = new Error(`Import exceeds maximum allowed limit of ${maxRows.toLocaleString()} data rows. Attempted to import ${validRows.length.toLocaleString()} valid rows. Please divide into smaller batches.`);
    error.statusCode = 400;
    error.code = 'BULK_IMPORT_LIMIT_EXCEEDED';
    throw error;
  }

  let successCount = 0;
  let failureCount = 0;
  const executionErrors = [];

  // 1. Create bulk import job record
  const [jobResult] = await pool.query(
    `INSERT INTO bulk_import_jobs (admin_id, target_role, filename, total_rows, status)
     VALUES (?, ?, ?, ?, 'processing')`,
    [adminId || null, role, filename || 'bulk_import.xlsx', validRows.length]
  );
  const jobId = jobResult.insertId;

  // 2. Process each valid row
  for (const row of validRows) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // Resolve or auto-generate username if blank
      let finalUsername = row.username;
      if (!finalUsername) {
        finalUsername = await generateUniqueUsername({
          name: row.name,
          role,
          isTakenFn: async (candidate) => {
            const [existing] = await connection.query(
              'SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
              [candidate]
            );
            return existing.length > 0;
          }
        });
      }

      // Generate secure initial password hash (account requires setup activation)
      const tempPassword = crypto.randomBytes(16).toString('hex') + 'A1!';
      const passwordHash = await bcrypt.hash(tempPassword, BCRYPT_SALT_ROUNDS);

      // Resolve blockId if hostel_block name is provided
      let blockId = null;
      if (row.hostel_block) {
        const [blockRows] = await connection.query(
          `SELECT id FROM hostel_blocks WHERE block_name = ? LIMIT 1`,
          [row.hostel_block.trim()]
        );
        if (blockRows.length > 0) {
          blockId = blockRows[0].id;
        }
      }

      // Insert User Record
      const [insertResult] = await connection.query(
        `INSERT INTO users (
           name, email, password_hash, username, role, phone,
           account_status, onboarding_status, block_id, hostel_block,
           room_number, staff_designation
         ) VALUES (?, ?, ?, ?, ?, ?, 'active', 'pending', ?, ?, ?, ?)`,
        [
          row.name,
          row.email.trim().toLowerCase(),
          passwordHash,
          finalUsername,
          role,
          row.phone || null,
          blockId,
          row.hostel_block ? row.hostel_block.trim() : null,
          isStudent ? (row.room_number ? row.room_number.trim() : null) : null,
          !isStudent ? (row.staff_designation ? row.staff_designation.trim() : null) : null
        ]
      );

      const userId = insertResult.insertId;

      // Generate single-use password setup token (48h expiry, SHA-256 hash stored)
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 48);

      await connection.query(
        `INSERT INTO password_setup_tokens (user_id, token_hash, expires_at)
         VALUES (?, ?, ?)`,
        [userId, tokenHash, expiresAt]
      );

      // Enqueue welcome onboarding email within the same transaction
      await enqueueWelcomeEmail({
        userId,
        name: row.name,
        email: row.email,
        username: finalUsername,
        role,
        rawToken,
        connection
      });

      await connection.commit();
      successCount++;
    } catch (err) {
      await connection.rollback();
      failureCount++;
      executionErrors.push({
        rowNumber: row.rowNumber,
        email: row.email,
        name: row.name,
        error: err.message
      });
    } finally {
      connection.release();
    }
  }

  // 3. Update job record with results
  await pool.query(
    `UPDATE bulk_import_jobs
     SET successful_rows = ?, failed_rows = ?, error_summary = ?, status = 'completed', completed_at = NOW()
     WHERE id = ?`,
    [successCount, failureCount, JSON.stringify(executionErrors), jobId]
  );

  // Trigger background outbox dispatch asynchronously
  processEmailOutbox().catch(err => console.error('Bulk Import outbox dispatch notice:', err.message));

  return {
    jobId,
    totalProcessed: validRows.length,
    successCount,
    failureCount,
    errors: executionErrors
  };
}

/**
 * Generates downloadable CSV failure error report for admin inspection
 * @param {Array<object>} failedRows
 * @returns {Buffer}
 */
export function generateErrorReportCsv(failedRows) {
  const header = 'Row Number,Full Name,Email Address,Errors\r\n';
  const lines = (failedRows || []).map((row) => {
    const rowNum = row.rowNumber || '-';
    const name = `"${sanitizeCellFormula(row.name).replace(/"/g, '""')}"`;
    const email = `"${sanitizeCellFormula(row.email).replace(/"/g, '""')}"`;
    const errorMsg = Array.isArray(row.errors) ? row.errors.join('; ') : (row.error || 'Validation error');
    const escapedErrors = `"${sanitizeCellFormula(errorMsg).replace(/"/g, '""')}"`;
    return `${rowNum},${name},${email},${escapedErrors}`;
  });

  // Include UTF-8 BOM so Microsoft Excel correctly displays characters
  const csvContent = '\uFEFF' + header + lines.join('\r\n');
  return Buffer.from(csvContent, 'utf-8');
}

export default {
  sanitizeCellFormula,
  generateTemplate,
  parseAndValidateImportFile,
  executeBulkImport,
  generateErrorReportCsv
};