/**
 * HostelCare — Responsive Mobile Navigation Controller
 * Handles Hamburger Toggle, Drawer Animation, Outside Click Dismissal, and ARIA State
 */

(function () {
  function initMobileNav() {
    const toggleBtn = document.querySelector('.navbar-mobile-toggle');
    const navMenu = document.querySelector('.navbar-nav-collapsible');

    if (!toggleBtn || !navMenu) return;

    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-controls', 'mobile-navbar-nav');
    navMenu.id = 'mobile-navbar-nav';

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = navMenu.classList.toggle('open');
      toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      toggleBtn.classList.toggle('active', isOpen);
    });

    // Close when clicking anywhere outside
    document.addEventListener('click', (e) => {
      if (navMenu.classList.contains('open') && !navMenu.contains(e.target) && !toggleBtn.contains(e.target)) {
        navMenu.classList.remove('open');
        toggleBtn.setAttribute('aria-expanded', 'false');
        toggleBtn.classList.remove('active');
      }
    });

    // Close when pressing Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navMenu.classList.contains('open')) {
        navMenu.classList.remove('open');
        toggleBtn.setAttribute('aria-expanded', 'false');
        toggleBtn.classList.remove('active');
        toggleBtn.focus();
      }
    });

    // Close menu when clicking any nav-link inside
    navMenu.querySelectorAll('.nav-link, .btn').forEach((item) => {
      item.addEventListener('click', () => {
        navMenu.classList.remove('open');
        toggleBtn.setAttribute('aria-expanded', 'false');
        toggleBtn.classList.remove('active');
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileNav);
  } else {
    initMobileNav();
  }
})();
