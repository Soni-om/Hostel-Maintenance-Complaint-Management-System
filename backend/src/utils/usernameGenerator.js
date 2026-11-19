/**
 * HostelCare — Username Generation & Validation Utility
 * Generates standardized, collision-free usernames for Students and Staff
 * and validates custom or provisioned usernames.
 */

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;

/**
 * Validates whether a username matches institutional formatting rules
 * @param {string} username 
 * @returns {boolean}
 */
export function isValidUsername(username) {
  if (!username || typeof username !== 'string') return false;
  const trimmed = username.trim();
  return USERNAME_REGEX.test(trimmed);
}

/**
 * Normalizes a username to lowercase trimmed string
 * @param {string} username 
 * @returns {string}
 */
export function normalizeUsername(username) {
  if (!username || typeof username !== 'string') return '';
  return username.trim().toLowerCase();
}

/**
 * Generates a clean base slug from a full name
 * @param {string} fullName 
 * @returns {string}
 */
export function generateBaseSlug(fullName) {
  if (!fullName || typeof fullName !== 'string') return 'user';
  
  // Extract first word, strip accents and non-alphanumeric chars
  const firstWord = fullName.trim().split(/\s+/)[0] || 'user';
  const clean = firstWord
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  return clean.length >= 2 ? clean : 'user';
}

/**
 * Generates a unique institutional username for a given role and name
 * Format examples:
 * - Student: student.rahul001
 * - Staff: staff.rajesh001
 * 
 * @param {object} options
 * @param {string} options.name Full name of the user
 * @param {string} options.role 'student', 'staff', or 'admin'
 * @param {function} [options.isTakenFn] Async function returning boolean: (candidate) => Promise<boolean>
 * @returns {Promise<string>} Unique normalized username
 */
export async function generateUniqueUsername({ name, role = 'student', isTakenFn = null }) {
  const normalizedRole = (role || 'student').toLowerCase().trim();
  const baseSlug = generateBaseSlug(name);
  const prefix = normalizedRole === 'admin' ? 'admin' : (normalizedRole === 'staff' ? 'staff' : 'student');

  let seq = 1;
  let candidate = `${prefix}.${baseSlug}${String(seq).padStart(3, '0')}`;

  if (!isTakenFn) {
    return candidate;
  }

  while (await isTakenFn(candidate)) {
    seq++;
    candidate = `${prefix}.${baseSlug}${String(seq).padStart(3, '0')}`;
    if (seq > 9999) {
      // Fallback with random hex suffix to prevent infinite loops
      const randomSuffix = Math.floor(Math.random() * 10000);
      candidate = `${prefix}.${baseSlug}${randomSuffix}`;
      break;
    }
  }

  return candidate;
}

export default {
  isValidUsername,
  normalizeUsername,
  generateBaseSlug,
  generateUniqueUsername
};
