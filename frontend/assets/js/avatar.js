/**
 * HostelCare — Frontend Institutional Avatar Utility
 * Deterministic client-side SVG avatar generator and image fallback handler
 */

(function () {
  const PALETTES = {
    student: { bgStart: '#1e40af', bgEnd: '#3b82f6', border: '#60a5fa', textColor: '#ffffff' },
    staff:   { bgStart: '#065f46', bgEnd: '#10b981', border: '#34d399', textColor: '#ffffff' },
    admin:   { bgStart: '#3730a3', bgEnd: '#6366f1', border: '#818cf8', textColor: '#ffffff' },
    default: { bgStart: '#334155', bgEnd: '#64748b', border: '#94a3b8', textColor: '#ffffff' }
  };

  const AvatarHelper = {
    getInitials(name) {
      if (!name || typeof name !== 'string') return 'U';
      const clean = name.trim().replace(/[^a-zA-Z\s]/g, '');
      const parts = clean.split(/\s+/).filter(Boolean);
      if (parts.length === 0) return 'U';
      if (parts.length === 1) {
        return parts[0].substring(0, Math.min(2, parts[0].length)).toUpperCase();
      }
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    },

    getSvgDataUri({ name, role = 'student', size = 64 }) {
      const initials = this.getInitials(name);
      const normalizedRole = (role || 'default').toLowerCase().trim();
      const palette = PALETTES[normalizedRole] || PALETTES.default;
      const fontSize = Math.round(size * 0.42);
      const gradId = 'hc-av-' + normalizedRole + '-' + size;

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
        <defs>
          <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${palette.bgStart}" />
            <stop offset="100%" stop-color="${palette.bgEnd}" />
          </linearGradient>
        </defs>
        <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="url(#${gradId})" stroke="${palette.border}" stroke-width="2" />
        <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="${palette.textColor}" font-family="system-ui, -apple-system, sans-serif" font-weight="700" font-size="${fontSize}px">${initials}</text>
      </svg>`;

      return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    },

    resolveAvatarUrl(user, size = 64) {
      if (user && user.profile_image_url && typeof user.profile_image_url === 'string' && user.profile_image_url.trim()) {
        return user.profile_image_url.trim();
      }
      return this.getSvgDataUri({
        name: user?.name || 'User',
        role: user?.role || 'student',
        size
      });
    },

    attachFallback(imgElement, user, size = 64) {
      if (!imgElement) return;
      imgElement.onerror = () => {
        imgElement.onerror = null;
        imgElement.src = this.getSvgDataUri({
          name: user?.name || 'User',
          role: user?.role || 'student',
          size
        });
      };
    }
  };

  window.AvatarHelper = AvatarHelper;
})();
