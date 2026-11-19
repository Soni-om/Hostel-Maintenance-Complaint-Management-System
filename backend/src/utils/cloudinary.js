/**
 * HostelCare — Cloudinary Object Storage Integration Utility
 * Configures official Cloudinary Node.js SDK, handles buffered image stream uploads,
 * secure HTTPS URL generation, and durable asset lifecycle deletion.
 */

import { v2 as cloudinary } from 'cloudinary';
import { Readable } from 'node:stream';

/**
 * Checks whether Cloudinary environment credentials are fully configured.
 * @returns {boolean}
 */
export function isCloudinaryConfigured() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  return Boolean(
    cloudName && cloudName.trim() &&
    apiKey && apiKey.trim() &&
    apiSecret && apiSecret.trim() &&
    cloudName !== 'your_cloudinary_cloud_name' &&
    apiSecret !== 'your_cloudinary_api_secret'
  );
}

/**
 * Ensures Cloudinary SDK is initialized with current environment credentials
 */
export function initCloudinary() {
  if (isCloudinaryConfigured()) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
      api_key: process.env.CLOUDINARY_API_KEY.trim(),
      api_secret: process.env.CLOUDINARY_API_SECRET.trim(),
      secure: true
    });
  }
}

// Auto-initialize on module load
initCloudinary();

/**
 * Uploads a processed in-memory image buffer to Cloudinary
 * 
 * @param {Buffer} buffer Re-encoded image buffer (JPEG/PNG/WEBP)
 * @param {object} options Upload options
 * @param {string} [options.folder='hostelcare/profile-photos'] Target folder in Cloudinary
 * @param {string} [options.filename] Base filename for public_id derivation
 * @returns {Promise<{ public_id: string, secure_url: string, format: string, bytes: number, width: number, height: number, created_at: string }>}
 */
export async function uploadImageBufferToCloudinary(buffer, options = {}) {
  if (!isCloudinaryConfigured()) {
    const error = new Error('Cloudinary credentials are not configured in environment variables.');
    error.code = 'CLOUDINARY_NOT_CONFIGURED';
    throw error;
  }

  initCloudinary();

  const folder = options.folder || 'hostelcare/profile-photos';
  const uploadOptions = {
    folder,
    resource_type: 'image',
    tags: ['hostelcare', options.tag || 'profile-photo'],
    transformation: options.transformation || [
      { width: 400, height: 400, crop: 'fill', gravity: 'face' },
      { quality: 'auto', fetch_format: 'auto' }
    ],
    ...options
  };

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) {
        console.error('Cloudinary Upload Stream Error:', error);
        return reject(error);
      }
      resolve({
        public_id: result.public_id,
        secure_url: result.secure_url,
        format: result.format,
        bytes: result.bytes,
        width: result.width,
        height: result.height,
        created_at: result.created_at
      });
    });

    const readable = Readable.from(buffer);
    readable.on('error', (streamErr) => {
      console.error('Readable Stream Error during Cloudinary upload:', streamErr);
      reject(streamErr);
    });
    readable.pipe(uploadStream);
  });
}

/**
 * Directly deletes an asset from Cloudinary by its public ID
 * 
 * @param {string} publicId Cloudinary public_id
 * @returns {Promise<{ result: string }>}
 */
export async function deleteCloudinaryAsset(publicId) {
  if (!publicId || typeof publicId !== 'string') {
    return { result: 'invalid_public_id' };
  }

  if (!isCloudinaryConfigured()) {
    return { result: 'skipped_not_configured' };
  }

  initCloudinary();

  try {
    const response = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true
    });
    return response;
  } catch (error) {
    console.error('Cloudinary Asset Deletion Error for', publicId, error.message);
    return { result: 'error', error: error.message };
  }
}

export default {
  isCloudinaryConfigured,
  initCloudinary,
  uploadImageBufferToCloudinary,
  deleteCloudinaryAsset,
  cloudinary
};
