/**
 * HostelCare — Cloudinary Durable Asset Lifecycle Service
 * Manages database-backed outbox queue for asynchronous asset cleanup.
 * Guarantees that replaced or deleted profile photos are safely removed from Cloudinary
 * without blocking API requests or losing queue state across redeployments.
 */

import pool from '../config/db.js';
import { isCloudinaryConfigured, deleteCloudinaryAsset } from './cloudinary.js';

/**
 * Enqueues an asset public ID for asynchronous background deletion
 * @param {string} publicId Cloudinary public_id
 * @param {string} reason 'profile_photo_replacement' | 'profile_photo_removal'
 * @returns {Promise<number|null>} Inserted job ID or null
 */
export async function enqueueCleanupJob(publicId, reason = 'profile_photo_replacement') {
  if (!publicId || typeof publicId !== 'string') return null;

  try {
    const [result] = await pool.query(
      `INSERT INTO cloudinary_cleanup_jobs (public_id, resource_type, reason, status)
       VALUES (?, 'image', ?, 'pending')`,
      [publicId.trim(), reason]
    );
    return result.insertId;
  } catch (err) {
    console.error('[CLOUDINARY_LIFECYCLE] Failed to enqueue cleanup job:', err.message);
    return null;
  }
}

/**
 * Processes pending cleanup jobs in batches
 * @param {number} batchSize Maximum jobs to process per run
 * @returns {Promise<{ processed: number, succeeded: number, failed: number }>}
 */
export async function processPendingCleanupJobs(batchSize = 10) {
  if (!isCloudinaryConfigured()) {
    return { processed: 0, succeeded: 0, failed: 0, status: 'skipped_not_configured' };
  }

  const [jobs] = await pool.query(
    `SELECT id, public_id, attempts, max_attempts
     FROM cloudinary_cleanup_jobs
     WHERE status = 'pending' AND attempts < max_attempts
     ORDER BY id ASC
     LIMIT ?`,
    [batchSize]
  );

  let succeeded = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      // Mark as processing
      await pool.query(
        `UPDATE cloudinary_cleanup_jobs SET status = 'processing', attempts = attempts + 1 WHERE id = ?`,
        [job.id]
      );

      const res = await deleteCloudinaryAsset(job.public_id);
      if (res && (res.result === 'ok' || res.result === 'not found' || res.result === 'skipped_not_configured')) {
        await pool.query(
          `UPDATE cloudinary_cleanup_jobs SET status = 'completed', completed_at = NOW() WHERE id = ?`,
          [job.id]
        );
        succeeded++;
      } else {
        await pool.query(
          `UPDATE cloudinary_cleanup_jobs SET status = 'pending', last_error = ? WHERE id = ?`,
          [JSON.stringify(res), job.id]
        );
        failed++;
      }
    } catch (err) {
      console.error(`[CLOUDINARY_LIFECYCLE] Job ${job.id} execution failed:`, err.message);
      await pool.query(
        `UPDATE cloudinary_cleanup_jobs SET status = 'pending', last_error = ? WHERE id = ?`,
        [err.message, job.id]
      );
      failed++;
    }
  }

  return { processed: jobs.length, succeeded, failed };
}

export default {
  enqueueCleanupJob,
  processPendingCleanupJobs
};
