/**
 * HostelCare — Institutional Default Avatar Generator
 * Generates deterministic, lightweight, role-appropriate SVG avatars
 * based on user initials and institutional design palettes.
 * Provides 100% offline fallback without external CDN or Cloudinary dependencies.
 */

/**
 * Role-based institutional color palettes (Accessible WCAG AA compliant contrast)
 */
export const AVATAR_PALETTES = {
  student: {
    bgStart: '#1e40af', // Blue-800
    bgEnd: '#3b82f6',   // Blue-500
    textColor: '#ffffff',
    border: '#60a5fa'
  },
  staff: {
    bgStart: '#065f46', // Emerald-800
    bgEnd: '#10b981',   // Emerald-500
    textColor: '#ffffff',
    border: '#34d399'
  },
  admin: {
    bgStart: '#3730a3', // Indigo-800
    bgEnd: '#6366f1',   // Indigo-500
    textColor: '#ffffff',
    border: '#818cf8'
  },
  default: {
    bgStart: '#334155', // Slate-700
    bgEnd: '#64748b',   // Slate-500
    textColor: '#ffffff',
    border: '#94a3b8'
  }
};

/**
 * Extracts 1-2 clean uppercase initials from a user's full name
 * @param {string} name 
 * @returns {string} Initials (e.g. "RS", "OS", "U")
 */
export function generateInitials(name) {
  if (!name || typeof name !== 'string') return 'U';
  const clean = name.trim().replace(/[^a-zA-Z\s]/g, '');
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) {
    return parts[0].substring(0, Math.min(2, parts[0].length)).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Generates a clean, modern SVG avatar with gradient background and crisp typography
 * 
 * @param {object} options
 * @param {string} options.name User full name
 * @param {string} [options.role='student'] User role ('student', 'staff', 'admin')
 * @param {number} [options.size=128] Dimensions (width and height in px)
 * @returns {string} XML SVG string
 */
export function generateSvgAvatar({ name, role = 'student', size = 128 }) {
  const initials = generateInitials(name);
  const normalizedRole = (role || 'default').toLowerCase().trim();
  const palette = AVATAR_PALETTES[normalizedRole] || AVATAR_PALETTES.default;
  const fontSize = Math.round(size * 0.42);
  const gradientId = `hc-grad-${normalizedRole}-${size}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Avatar for ${name || 'User'}">
  <defs>
    <linearGradient id="${gradientId}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.bgStart}" />
      <stop offset="100%" stop-color="${palette.bgEnd}" />
    </linearGradient>
  </defs>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="url(#${gradientId})" stroke="${palette.border}" stroke-width="2" />
  <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="${palette.textColor}" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="${fontSize}px" letter-spacing="1px">${initials}</text>
</svg>`.trim();
}

/**
 * Generates an RFC 2397 compliant Data URI containing the SVG avatar
 * @param {object} options (name, role, size)
 * @returns {string} data:image/svg+xml;utf8,...
 */
export function getAvatarDataUri(options) {
  const svg = generateSvgAvatar(options);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Resolves the final avatar URL for a user profile
 * Uses custom profile_image_url if present; falls back to deterministic SVG data URI
 * 
 * @param {object} user User record from database or session
 * @param {number} [size=128]
 * @returns {string} URL or Data URI
 */
export function resolveUserAvatar(user, size = 128) {
  if (user && user.profile_image_url && typeof user.profile_image_url === 'string' && user.profile_image_url.trim()) {
    return user.profile_image_url.trim();
  }
  const name = user?.name || 'User';
  const role = user?.role || 'student';
  return getAvatarDataUri({ name, role, size });
}

export default {
  AVATAR_PALETTES,
  generateInitials,
  generateSvgAvatar,
  getAvatarDataUri,
  resolveUserAvatar
};
