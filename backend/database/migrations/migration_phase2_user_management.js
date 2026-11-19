/**
 * HostelCare — Database Migration: Advanced User Management
 * Idempotent, additive, non-destructive schema migration.
 * Adds username, profile photo fields, onboarding status, and durable outbox tables.
 * Safely backfills usernames for any legacy accounts without usernames.
 */

import pool from '../../src/config/db.js';
import { generateUniqueUsername } from '../../src/utils/usernameGenerator.js';

export async function runUserManagementMigration() {
  console.log('[MIGRATION] Starting Advanced User Management schema verification...');
  const connection = await pool.getConnection();

  try {
    // 1. Check existing columns in `users` table
    const [columns] = await connection.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
    `);
    const columnSet = new Set(columns.map(c => c.COLUMN_NAME.toLowerCase()));

    // Add username
    if (!columnSet.has('username')) {
      console.log('[MIGRATION] Adding column: users.username');
      await connection.query(`
        ALTER TABLE users
        ADD COLUMN username VARCHAR(60) NULL AFTER email
      `);
    }

    // Add profile_image_url
    if (!columnSet.has('profile_image_url')) {
      console.log('[MIGRATION] Adding column: users.profile_image_url');
      await connection.query(`
        ALTER TABLE users
        ADD COLUMN profile_image_url VARCHAR(500) NULL AFTER staff_designation
      `);
    }

    // Add profile_image_public_id
    if (!columnSet.has('profile_image_public_id')) {
      console.log('[MIGRATION] Adding column: users.profile_image_public_id');
      await connection.query(`
        ALTER TABLE users
        ADD COLUMN profile_image_public_id VARCHAR(255) NULL AFTER profile_image_url
      `);
    }

    // Add profile_image_format
    if (!columnSet.has('profile_image_format')) {
      console.log('[MIGRATION] Adding column: users.profile_image_format');
      await connection.query(`
        ALTER TABLE users
        ADD COLUMN profile_image_format VARCHAR(20) NULL AFTER profile_image_public_id
      `);
    }

    // Add onboarding_status
    if (!columnSet.has('onboarding_status')) {
      console.log('[MIGRATION] Adding column: users.onboarding_status');
      await connection.query(`
        ALTER TABLE users
        ADD COLUMN onboarding_status ENUM('pending', 'completed') NOT NULL DEFAULT 'completed' AFTER account_status
      `);
    }

    // Add unique index on username if not present
    const [indexes] = await connection.query(`
      SELECT INDEX_NAME
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
    `);
    const indexSet = new Set(indexes.map(i => i.INDEX_NAME.toLowerCase()));

    if (!indexSet.has('uq_users_username') && !indexSet.has('idx_users_username')) {
      console.log('[MIGRATION] Creating unique index on users(username)');
      try {
        await connection.query(`
          ALTER TABLE users
          ADD UNIQUE INDEX uq_users_username (username)
        `);
      } catch (idxErr) {
        console.warn('[MIGRATION] Index creation notice:', idxErr.message);
      }
    }

    // 2. Create durable outbox table: password_setup_tokens
    await connection.query(`
      CREATE TABLE IF NOT EXISTS password_setup_tokens (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        token_hash VARCHAR(64) NOT NULL UNIQUE COMMENT 'SHA-256 hash of single-use setup token',
        expires_at DATETIME NOT NULL,
        used_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_setup_token_user
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE CASCADE ON UPDATE CASCADE,
        INDEX idx_setup_tokens_hash (token_hash),
        INDEX idx_setup_tokens_user (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 3. Create durable outbox table: email_outbox
    await connection.query(`
      CREATE TABLE IF NOT EXISTS email_outbox (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NULL,
        recipient_email VARCHAR(150) NOT NULL,
        recipient_name VARCHAR(100) NOT NULL,
        email_type VARCHAR(50) NOT NULL COMMENT 'student_welcome, staff_welcome, invitation_resend',
        subject VARCHAR(255) NOT NULL,
        body_html TEXT NOT NULL,
        body_text TEXT NULL,
        status ENUM('queued', 'sending', 'sent', 'failed') NOT NULL DEFAULT 'queued',
        attempts INT NOT NULL DEFAULT 0,
        max_attempts INT NOT NULL DEFAULT 5,
        last_error TEXT NULL,
        sent_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_email_user
          FOREIGN KEY (user_id) REFERENCES users(id)
          ON DELETE SET NULL ON UPDATE CASCADE,
        INDEX idx_outbox_status (status),
        INDEX idx_outbox_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 4. Create durable queue table: cloudinary_cleanup_jobs
    await connection.query(`
      CREATE TABLE IF NOT EXISTS cloudinary_cleanup_jobs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        public_id VARCHAR(255) NOT NULL,
        resource_type VARCHAR(50) NOT NULL DEFAULT 'image',
        reason VARCHAR(100) NOT NULL COMMENT 'profile_photo_replacement, profile_photo_removal',
        status ENUM('pending', 'processing', 'completed', 'failed') NOT NULL DEFAULT 'pending',
        attempts INT NOT NULL DEFAULT 0,
        max_attempts INT NOT NULL DEFAULT 5,
        last_error TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME NULL,
        INDEX idx_cleanup_status (status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 5. Create audit table: bulk_import_jobs
    await connection.query(`
      CREATE TABLE IF NOT EXISTS bulk_import_jobs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admin_id INT NOT NULL,
        target_role ENUM('student', 'staff') NOT NULL,
        filename VARCHAR(255) NOT NULL,
        total_rows INT NOT NULL DEFAULT 0,
        successful_rows INT NOT NULL DEFAULT 0,
        failed_rows INT NOT NULL DEFAULT 0,
        error_summary JSON NULL,
        status ENUM('preview', 'processing', 'completed', 'failed') NOT NULL DEFAULT 'preview',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME NULL,
        CONSTRAINT fk_import_admin
          FOREIGN KEY (admin_id) REFERENCES users(id)
          ON DELETE CASCADE ON UPDATE CASCADE,
        INDEX idx_import_admin (admin_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 6. Backfill legacy users with unique usernames if null
    const [legacyUsers] = await connection.query(`
      SELECT id, name, role FROM users WHERE username IS NULL OR username = ''
    `);

    if (legacyUsers.length > 0) {
      console.log(`[MIGRATION] Backfilling usernames for ${legacyUsers.length} legacy account(s)...`);
      for (const u of legacyUsers) {
        const username = await generateUniqueUsername({
          name: u.name,
          role: u.role,
          isTakenFn: async (candidate) => {
            const [existing] = await connection.query(
              'SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1',
              [candidate]
            );
            return existing.length > 0;
          }
        });

        await connection.query(
          'UPDATE users SET username = ? WHERE id = ?',
          [username, u.id]
        );
        console.log(`[MIGRATION] Assigned username '${username}' to user ID ${u.id} (${u.name})`);
      }
    }

    console.log('[MIGRATION] Advanced User Management migration completed successfully.');
    return { success: true };
  } catch (error) {
    console.error('[MIGRATION] Error during migration:', error);
    throw error;
  } finally {
    connection.release();
  }
}

// Allow direct CLI invocation
if (process.argv[1] && process.argv[1].endsWith('migration_phase2_user_management.js')) {
  runUserManagementMigration()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

export default runUserManagementMigration;
