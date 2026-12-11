/* =========================================
   AI MONBAN — Landing Page Scripts
   ========================================= */

'use strict';

// ---------- Header scroll ----------
const header = document.getElementById('header');
window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 20);
}, { passive: true });

// ---------- Hamburger menu ----------
const hamburger = document.getElementById('hamburger');
const nav = document.getElementById('nav');

hamburger.addEventListener('click', () => {
  const isOpen = nav.classList.toggle('open');
  hamburger.setAttribute('aria-expanded', isOpen);
});

// Close nav on link click (mobile)
nav.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => nav.classList.remove('open'));
});

// ---------- FAQ accordion ----------
document.querySelectorAll('.faq__question').forEach(btn => {
  btn.addEventListener('click', () => {
    const isExpanded = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!isExpanded));
    btn.nextElementSibling.classList.toggle('open', !isExpanded);
  });
});

// ---------- Scroll-reveal animation ----------
const revealEls = document.querySelectorAll(
  '.issues__card, .features__card, .cap__card, .cap__tile, .usecase, .pricing__card, .faq__item'
);

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
  );

  revealEls.forEach((el, i) => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(24px)';
    el.style.transition = `opacity .5s ease ${(i % 4) * 80}ms, transform .5s ease ${(i % 4) * 80}ms`;
    observer.observe(el);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  // Trigger already-visible elements
  revealEls.forEach(el => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight) el.classList.add('revealed');
  });
});

// Add revealed class styles via JS to avoid FOUC
const style = document.createElement('style');
style.textContent = '.revealed { opacity: 1 !important; transform: none !important; }';
document.head.appendChild(style);

// ---------- Smooth anchor scroll with offset ----------
const HEADER_OFFSET = 80;

function scrollToHash(hash, behavior) {
  if (!hash || hash === '#') return false;
  const target = document.querySelector(hash);
  if (!target) return false;
  const top = target.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
  window.scrollTo({ top, behavior: behavior || 'smooth' });
  return true;
}

document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', (e) => {
    const hash = anchor.getAttribute('href');
    if (!document.querySelector(hash)) return;
    e.preventDefault();
    scrollToHash(hash, 'smooth');
    if (history.pushState) history.pushState(null, '', hash);
  });
});

// ---------- Seminar popup (slide-in) ----------
const seminarPopup = document.getElementById('seminarPopup');
const seminarPopupClose = document.getElementById('seminarPopupClose');

if (seminarPopup && seminarPopupClose) {
  // Show after a short delay so it slides in after page load
  window.addEventListener('load', () => {
    setTimeout(() => {
      seminarPopup.hidden = false;
      // Next frame to allow transition to apply
      requestAnimationFrame(() => seminarPopup.classList.add('is-visible'));
    }, 800);
  });

  seminarPopupClose.addEventListener('click', () => {
    seminarPopup.classList.remove('is-visible');
    setTimeout(() => { seminarPopup.hidden = true; }, 450);
  });
}

// ---------- Scroll to hash on initial page load ----------
if (window.location.hash) {
  const initialHash = window.location.hash;

  // 1st attempt: right after DOM is ready (instant, to avoid flash)
  document.addEventListener('DOMContentLoaded', () => {
    scrollToHash(initialHash, 'auto');
  });

  // 2nd attempt: after window load (images, fonts loaded)
  window.addEventListener('load', () => {
    scrollToHash(initialHash, 'auto');
  });

  // 3rd attempt: after HubSpot form (or other async content) settles
  // Re-scroll for a few seconds to absorb layout shifts.
  let tries = 0;
  const reScroll = setInterval(() => {
    scrollToHash(initialHash, 'auto');
    if (++tries >= 6) clearInterval(reScroll);
  }, 500);
}
