/**
 * HostelCare — User Data Access Model
 * Database operations for User entities using mysql2/promise connection pool
 * Extended for Advanced User Management (username login, profile photo, onboarding status)
 */

import pool from '../config/db.js';
import { generateUniqueUsername, normalizeUsername } from '../utils/usernameGenerator.js';

const UserModel = {
  /**
   * Finds a user record by email address (case-insensitive)
   * @param {string} email
   * @returns {Promise<object|null>}
   */
  async findByEmail(email) {
    if (!email) return null;
    const [rows] = await pool.query(
      `SELECT id, name, username, email, password_hash, phone, role, account_status, onboarding_status,
              profile_image_url, profile_image_public_id, profile_image_format,
              block_id, hostel_block, room_number, staff_designation, created_at, updated_at
       FROM users
       WHERE LOWER(email) = LOWER(?)
       LIMIT 1`,
      [email.trim()]
    );
    return rows.length > 0 ? rows[0] : null;
  },

  /**
   * Finds a user record by username (case-insensitive)
   * @param {string} username
   * @returns {Promise<object|null>}
   */
  async findByUsername(username) {
    if (!username) return null;
    const [rows] = await pool.query(
      `SELECT id, name, username, email, password_hash, phone, role, account_status, onboarding_status,
              profile_image_url, profile_image_public_id, profile_image_format,
              block_id, hostel_block, room_number, staff_designation, created_at, updated_at
       FROM users
       WHERE LOWER(username) = LOWER(?)
       LIMIT 1`,
      [username.trim()]
    );
    return rows.length > 0 ? rows[0] : null;
  },

  /**
   * Unified credential resolver: finds a user by email OR username
   * @param {string} identifier (email address or username)
   * @returns {Promise<object|null>}
   */
  async findByIdentifier(identifier) {
    if (!identifier || typeof identifier !== 'string') return null;
    const trimmed = identifier.trim();
    if (trimmed.includes('@')) {
      return this.findByEmail(trimmed);
    }
    return this.findByUsername(trimmed);
  },

  /**
   * Checks whether a username is already taken by another account
   * @param {string} username
   * @param {number|null} [excludeUserId=null]
   * @returns {Promise<boolean>}
   */
  async isUsernameTaken(username, excludeUserId = null) {
    if (!username) return false;
    let sql = 'SELECT id FROM users WHERE LOWER(username) = LOWER(?)';
    const params = [username.trim()];
    if (excludeUserId) {
      sql += ' AND id != ?';
      params.push(excludeUserId);
    }
    sql += ' LIMIT 1';
    const [rows] = await pool.query(sql, params);
    return rows.length > 0;
  },

  /**
   * Finds a user by primary key ID (excluding sensitive password hash)
   * @param {number} id
   * @returns {Promise<object|null>}
   */
  async findById(id) {
    const [rows] = await pool.query(
      `SELECT id, name, username, email, phone, role, account_status, onboarding_status,
              profile_image_url, profile_image_public_id, profile_image_format,
              block_id, hostel_block, room_number, staff_designation, created_at, updated_at
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [id]
    );
    return rows.length > 0 ? rows[0] : null;
  },

  /**
   * Finds a hostel block by block_name (e.g. 'Block A') or block_code (e.g. 'BLK-A')
   * @param {string} blockIdentifier
   * @returns {Promise<object|null>}
   */
  async findBlock(blockIdentifier) {
    if (!blockIdentifier) return null;
    const trimmed = blockIdentifier.trim();
    const [rows] = await pool.query(
      `SELECT id, block_code, block_name
       FROM hostel_blocks
       WHERE block_name = ? 
          OR block_code = ?
          OR block_name LIKE CONCAT(?, '%')
       LIMIT 1`,
      [trimmed, trimmed, trimmed]
    );
    return rows.length > 0 ? rows[0] : null;
  },

  /**
   * Inserts a new student user record into MySQL
   * @param {object} userData
   * @returns {Promise<object>} Created user record without password_hash
   */
  async createStudent({
    name,
    email,
    passwordHash,
    username = null,
    phone = null,
    blockId = null,
    hostelBlock = null,
    roomNumber = null,
    profileImageUrl = null,
    profileImagePublicId = null,
    profileImageFormat = null,
    onboardingStatus = 'completed'
  }) {
    // Auto-generate username if not provided
    let finalUsername = username ? normalizeUsername(username) : null;
    if (!finalUsername) {
      finalUsername = await generateUniqueUsername({
        name,
        role: 'student',
        isTakenFn: (c) => this.isUsernameTaken(c)
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO users (
         name, username, email, password_hash, phone, role, account_status, onboarding_status,
         block_id, hostel_block, room_number,
         profile_image_url, profile_image_public_id, profile_image_format
       ) VALUES (?, ?, ?, ?, ?, 'student', 'active', ?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        finalUsername,
        email.trim().toLowerCase(),
        passwordHash,
        phone ? phone.trim() : null,
        onboardingStatus || 'completed',
        blockId || null,
        hostelBlock ? hostelBlock.trim() : null,
        roomNumber ? roomNumber.trim() : null,
        profileImageUrl || null,
        profileImagePublicId || null,
        profileImageFormat || null
      ]
    );

    return this.findById(result.insertId);
  },

  /**
   * Controlled Provisioning: Inserts a new staff or admin user record into MySQL
   * Accessible exclusively by authorized administrative processes
   * @param {object} userData
   * @returns {Promise<object>} Created user record without password_hash
   */
  async createUser({
    name,
    email,
    passwordHash,
    username = null,
    phone = null,
    role = 'staff',
    accountStatus = 'active',
    onboardingStatus = 'completed',
    blockId = null,
    hostelBlock = null,
    roomNumber = null,
    staffDesignation = null,
    profileImageUrl = null,
    profileImagePublicId = null,
    profileImageFormat = null
  }) {
    // Auto-generate username if not provided
    let finalUsername = username ? normalizeUsername(username) : null;
    if (!finalUsername) {
      finalUsername = await generateUniqueUsername({
        name,
        role,
        isTakenFn: (c) => this.isUsernameTaken(c)
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO users (
         name, username, email, password_hash, phone, role, account_status, onboarding_status,
         block_id, hostel_block, room_number, staff_designation,
         profile_image_url, profile_image_public_id, profile_image_format
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        finalUsername,
        email.trim().toLowerCase(),
        passwordHash,
        phone ? phone.trim() : null,
        role,
        accountStatus || 'active',
        onboardingStatus || 'completed',
        blockId || null,
        hostelBlock ? hostelBlock.trim() : null,
        roomNumber ? roomNumber.trim() : null,
        staffDesignation ? staffDesignation.trim() : null,
        profileImageUrl || null,
        profileImagePublicId || null,
        profileImageFormat || null
      ]
    );

    return this.findById(result.insertId);
  },

  /**
   * Retrieves paginated users list with optional role, status, and search filters
   * Strictly excludes password_hash from result sets
   */
  async findAll({ role = null, status = null, search = null, page = 1, limit = 20 } = {}) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const conditions = [];
    const params = [];

    if (role) {
      conditions.push('role = ?');
      params.push(role.toLowerCase().trim());
    }

    if (status) {
      conditions.push('account_status = ?');
      params.push(status.toLowerCase().trim());
    }

    if (search) {
      conditions.push('(name LIKE ? OR email LIKE ? OR username LIKE ?)');
      params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Count total matching records
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM users ${whereClause}`,
      params
    );
    const total = countRows[0].total;

    // Fetch paginated user records without sensitive credentials
    const [rows] = await pool.query(
      `SELECT id, name, username, email, phone, role, account_status, onboarding_status,
              profile_image_url, profile_image_public_id, profile_image_format,
              block_id, hostel_block, room_number, staff_designation, created_at, updated_at
       FROM users
       ${whereClause}
       ORDER BY id ASC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    return {
      users: rows,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      }
    };
  },

  /**
   * Updates account_status for a user
   * @param {number} id 
   * @param {string} status 'active' or 'inactive'
   * @returns {Promise<object|null>} Updated user record
   */
  async updateStatus(id, status) {
    await pool.query(
      `UPDATE users SET account_status = ? WHERE id = ?`,
      [status, id]
    );
    return this.findById(id);
  },

  /**
   * Counts currently active Administrator accounts
   * Used to enforce guard against disabling or demoting the last active admin
   * @returns {Promise<number>}
   */
  async countActiveAdmins() {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND account_status = 'active'`
    );
    return Number(rows[0]?.count || 0);
  },

  /**
   * Updates multiple user fields (Admin governance or profile self-management)
   * @param {number} id
   * @param {object} fields
   * @returns {Promise<object|null>}
   */
  async updateUser(id, fields = {}) {
    const updates = [];
    const params = [];

    if (fields.name !== undefined) {
      updates.push('name = ?');
      params.push(fields.name.trim());
    }

    if (fields.username !== undefined) {
      updates.push('username = ?');
      params.push(fields.username ? normalizeUsername(fields.username) : null);
    }

    if (fields.phone !== undefined) {
      updates.push('phone = ?');
      params.push(fields.phone ? fields.phone.trim() : null);
    }

    if (fields.role !== undefined) {
      updates.push('role = ?');
      params.push(fields.role.trim().toLowerCase());
    }

    if (fields.account_status !== undefined || fields.status !== undefined) {
      const statusVal = fields.account_status || fields.status;
      updates.push('account_status = ?');
      params.push(statusVal.trim().toLowerCase());
    }

    if (fields.onboarding_status !== undefined) {
      updates.push('onboarding_status = ?');
      params.push(fields.onboarding_status.trim().toLowerCase());
    }

    if (fields.staff_designation !== undefined) {
      updates.push('staff_designation = ?');
      params.push(fields.staff_designation ? fields.staff_designation.trim() : null);
    }

    if (fields.room_number !== undefined) {
      updates.push('room_number = ?');
      params.push(fields.room_number ? fields.room_number.trim() : null);
    }

    if (fields.profile_image_url !== undefined) {
      updates.push('profile_image_url = ?');
      params.push(fields.profile_image_url || null);
    }

    if (fields.profile_image_public_id !== undefined) {
      updates.push('profile_image_public_id = ?');
      params.push(fields.profile_image_public_id || null);
    }

    if (fields.profile_image_format !== undefined) {
      updates.push('profile_image_format = ?');
      params.push(fields.profile_image_format || null);
    }

    if (fields.password_hash !== undefined || fields.passwordHash !== undefined) {
      updates.push('password_hash = ?');
      params.push(fields.password_hash || fields.passwordHash);
    }

    if (fields.hostel_block !== undefined) {
      let blockId = null;
      if (fields.hostel_block) {
        const matched = await this.findBlock(fields.hostel_block);
        if (matched) blockId = matched.id;
      }
      updates.push('hostel_block = ?');
      params.push(fields.hostel_block ? fields.hostel_block.trim() : null);
      updates.push('block_id = ?');
      params.push(blockId);
    }

    if (updates.length > 0) {
      params.push(id);
      await pool.execute(
        `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
        params
      );
    }

    return this.findById(id);
  },

  /**
   * Retrieves all active maintenance staff accounts
   * @returns {Promise<Array<object>>}
   */
  async findActiveStaff() {
    const [rows] = await pool.query(
      `SELECT id, name, username, email, phone, role, staff_designation, hostel_block, profile_image_url
       FROM users
       WHERE role = 'staff' AND account_status = 'active'
       ORDER BY name ASC`
    );
    return rows;
  },

  /**
   * Permanently deletes a user by ID (Used primarily in automated test teardowns)
   * @param {number} id 
   * @returns {Promise<boolean>}
   */
  async deleteById(id) {
    const [result] = await pool.query(
      `DELETE FROM users WHERE id = ?`,
      [id]
    );
    return result.affectedRows > 0;
  }
};

export default UserModel;
