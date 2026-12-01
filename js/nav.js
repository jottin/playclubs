// Page navigation: the menu button, links to the sections below the game, and the Back to the game button.
// The sections (About, Rules, FAQs, Support, Privacy) are on this same page, so going to one never restarts the game.
(function (root) {
  'use strict';

  const doc = root.document;
  const $ = (sel) => doc.querySelector(sel);
  const menuBtn = $('#menu-btn');
  const menu = $('#site-menu');
  const toTop = $('#to-top');
  const app = $('#app');
  if (!menuBtn || !menu || !toTop || !app) return;

  const reduced = () => root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function setMenu(open, refocus) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      const first = menu.querySelector('a');
      if (first) first.focus({ preventScroll: true });
    } else if (refocus) {
      menuBtn.focus({ preventScroll: true });
    }
  }

  // Scroll to a section (or to an element inside one) and put its id in the address, without adding history entries.
  function go(id, instant) {
    const el = id === 'top' ? app : doc.getElementById(id);
    if (!el) return false;
    el.scrollIntoView({ behavior: instant || reduced() ? 'auto' : 'smooth', block: 'start' });
    try {
      root.history.replaceState(null, '', id === 'top' ? root.location.pathname + root.location.search : '#' + id);
    } catch (e) { /* the address stays as it is */ }
    return true;
  }

  menuBtn.addEventListener('click', (e) => { e.stopPropagation(); setMenu(menu.hidden); });
  doc.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) setMenu(false); });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) setMenu(false, true); });

  // Any link to a place on this page scrolls there (the menu, "rules" in the FAQs, ...). A link that another script has
  // already handled (for example in the "Enjoying the game?" dialog) is left alone.
  doc.addEventListener('click', (e) => {
    if (e.defaultPrevented) return;
    const a = e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    const id = a.getAttribute('href').slice(1);
    if (!id || (id !== 'top' && !doc.getElementById(id))) return;
    e.preventDefault();
    setMenu(false);
    go(id);
  });

  toTop.addEventListener('click', () => go('top'));

  // The Back button shows once the game has scrolled out of view.
  if ('IntersectionObserver' in root) {
    new root.IntersectionObserver((entries) => { toTop.hidden = entries[0].isIntersecting; }, { threshold: 0.02 }).observe(app);
  }

  // Called when the preloader is gone: switch scrolling on and honour a link such as playclubs.net/#rules.
  function ready() {
    doc.documentElement.classList.remove('loading');
    const id = root.location.hash.slice(1);
    if (id) go(id, true);
  }

  root.addEventListener('hashchange', () => {
    const id = root.location.hash.slice(1);
    if (id && !doc.documentElement.classList.contains('loading')) go(id);
  });

  // FAQs: the email address is only put together when asked for, so it is not sitting in the page for bots to harvest.
  const reveal = $('#reveal-email');
  if (reveal) {
    reveal.addEventListener('click', () => {
      const addr = ['support', 'playclubs.net'].join('@');
      const a = doc.createElement('a');
      a.href = 'mailto:' + addr + '?subject=' + encodeURIComponent('Clubs');
      a.textContent = addr;
      const slot = $('#email-slot');
      slot.textContent = '';
      slot.appendChild(a);
      reveal.hidden = true;
    });
  }

  root.ClubsNav = { go: go, ready: ready };
})(window);
