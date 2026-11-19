/**
 * HostelCare — Multer Upload Middleware
 * Enforces in-memory staging, 5MB size limit, single photo restriction,
 * and MIME type filtering before controller processing.
 */

import multer from 'multer';

// 5 MB maximum file size cap (5 * 1024 * 1024 bytes)
const MAX_FILE_SIZE = 5 * 1024 * 1024;

// Allowed image MIME types (supporting JPEG variants and WebP)
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/pjpeg'];

// Storage Engine: Memory storage (buffers file in memory for signature verification & EXIF stripping)
const memoryStorage = multer.memoryStorage();

// File filter for preliminary MIME-type inspection
const fileFilter = (req, file, cb) => {
  const mime = (file.mimetype || '').toLowerCase().trim();
  if (!ALLOWED_MIME_TYPES.includes(mime)) {
    const error = new Error('Unsupported image format. Only JPEG, PNG, and WEBP images are permitted.');
    error.statusCode = 415;
    error.code = 'UNSUPPORTED_MEDIA_TYPE';
    return cb(error, false);
  }
  cb(null, true);
};

// Multer instance with conservative multipart limits
const upload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1, // Only one photo accepted per request
    fields: 20,
    fieldSize: 1024 * 1024,
    parts: 25 // Explicit multipart parts limit (SEC-11-LOW-01)
  },
  fileFilter
});

/**
 * Middleware: uploadSinglePhoto
 * Handles optional single file upload on field 'photo'.
 * Passes through non-multipart requests cleanly without error.
 */
export const uploadSinglePhoto = (req, res, next) => {
  const uploadHandler = upload.single('photo');

  uploadHandler(req, res, (err) => {
    if (err) {
      // Delegate to centralized error handler for consistent status codes
      return next(err);
    }
    next();
  });
};

const PROFILE_MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB cap for profile avatars

const profileUpload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: PROFILE_MAX_FILE_SIZE,
    files: 1,
    fields: 10,
    fieldSize: 512 * 1024,
    parts: 15
  },
  fileFilter
});

/**
 * Middleware: uploadSingleProfilePhoto
 * Handles profile photo upload on field 'photo' or 'avatar' (max 2MB)
 */
export const uploadSingleProfilePhoto = (req, res, next) => {
  const handler = profileUpload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'avatar', maxCount: 1 }
  ]);

  handler(req, res, (err) => {
    if (err) {
      return next(err);
    }
    // Normalize req.file from either 'photo' or 'avatar' field
    if (req.files) {
      if (req.files.photo && req.files.photo[0]) {
        req.file = req.files.photo[0];
      } else if (req.files.avatar && req.files.avatar[0]) {
        req.file = req.files.avatar[0];
      }
    }
    next();
  });
};

const SPREADSHEET_MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB cap for bulk import files
const ALLOWED_SPREADSHEET_EXTENSIONS = ['.xlsx', '.csv'];

const spreadsheetFileFilter = (req, file, cb) => {
  const originalName = (file.originalname || '').toLowerCase();
  const hasValidExt = ALLOWED_SPREADSHEET_EXTENSIONS.some(ext => originalName.endsWith(ext));

  if (!hasValidExt) {
    const error = new Error('Invalid file format. Only Excel (.xlsx) and CSV (.csv) files are supported for bulk user import.');
    error.statusCode = 415;
    error.code = 'UNSUPPORTED_MEDIA_TYPE';
    return cb(error, false);
  }
  cb(null, true);
};

const spreadsheetUpload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: SPREADSHEET_MAX_FILE_SIZE,
    files: 1,
    fields: 10,
    fieldSize: 512 * 1024,
    parts: 15
  },
  fileFilter: spreadsheetFileFilter
});

/**
 * Middleware: uploadSingleImportFile
 * Handles bulk import file upload on field 'file' or 'spreadsheet' (max 5MB)
 */
export const uploadSingleImportFile = (req, res, next) => {
  const handler = spreadsheetUpload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'spreadsheet', maxCount: 1 }
  ]);

  handler(req, res, (err) => {
    if (err) {
      return next(err);
    }
    if (req.files) {
      if (req.files.file && req.files.file[0]) {
        req.file = req.files.file[0];
      } else if (req.files.spreadsheet && req.files.spreadsheet[0]) {
        req.file = req.files.spreadsheet[0];
      }
    }
    next();
  });
};

export default {
  uploadSinglePhoto,
  uploadSingleProfilePhoto,
  uploadSingleImportFile,
  MAX_FILE_SIZE,
  PROFILE_MAX_FILE_SIZE,
  SPREADSHEET_MAX_FILE_SIZE,
  ALLOWED_MIME_TYPES
};
