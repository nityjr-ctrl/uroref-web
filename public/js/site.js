/* UroRef portfolio - interactions.
   Motion is limited to direct feedback (hover, focus, the easy-read
   switch, the phone preview panel). Everything that moves still routes
   through motionOK() so Easy read mode and prefers-reduced-motion
   switch it off. */
(function () {
  'use strict';
  var root = document.documentElement;
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  function easyOn() { return root.getAttribute('data-mode') === 'easy'; }
  function motionOK() { return !easyOn() && !mqReduce.matches; }
  function syncMotionClass() { root.classList.toggle('no-motion', mqReduce.matches); }
  syncMotionClass();
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', syncMotionClass);

  /* ---------------------------------------------- easy read toggle */
  var toggles = document.querySelectorAll('[data-easy-toggle]');
  function renderToggleState() {
    var on = easyOn();
    toggles.forEach(function (b) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  function applyMode(next) {
    if (next === 'easy') root.setAttribute('data-mode', 'easy');
    else root.removeAttribute('data-mode');
    try { localStorage.setItem('uroref-mode', next); } catch (e) {}
    renderToggleState();
    resetMotionState();
  }
  function toggleMode(btn) {
    var next = easyOn() ? 'default' : 'easy';
    var canVT = document.startViewTransition && !mqReduce.matches;
    if (!canVT) {
      root.classList.add('mode-anim');
      applyMode(next);
      setTimeout(function () { root.classList.remove('mode-anim'); }, 500);
      return;
    }
    root.classList.add('vt-circle');
    var vt = document.startViewTransition(function () { applyMode(next); });
    vt.ready.then(function () {
      var r = btn.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var maxR = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
      root.animate(
        { clipPath: ['circle(0px at ' + cx + 'px ' + cy + 'px)', 'circle(' + maxR + 'px at ' + cx + 'px ' + cy + 'px)'] },
        { duration: 650, easing: 'cubic-bezier(.2,.6,.2,1)', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(function () {});
    vt.finished.finally(function () { root.classList.remove('vt-circle'); });
  }
  toggles.forEach(function (b) { b.addEventListener('click', function () { toggleMode(b); }); });
  renderToggleState();

  /* ---------------------------------------------- scroll: nav spy + ariadne */
  var ticking = false;
  function onScrollFrame() {
    ticking = false;
    spyFrame();
    ariadneProgress();
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScrollFrame); }
  }, { passive: true });

  /* ---------------------------------------------- mobile menu */
  var navBtn = document.querySelector('.navtoggle');
  var menu = document.querySelector('.mobile-menu');
  if (navBtn && menu) {
    function closeMenu() {
      menu.classList.remove('open');
      navBtn.setAttribute('aria-expanded', 'false');
    }
    navBtn.addEventListener('click', function () {
      var open = menu.classList.toggle('open');
      navBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) closeMenu();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('open')) { closeMenu(); navBtn.focus(); }
    });
  }

  /* ---------------------------------------------- reveals (about page) */
  // Pages that still carry data-reveal markup show their content at once;
  // there is no scroll-triggered fade any more.
  document.querySelectorAll('[data-reveal]').forEach(function (el) { el.classList.add('in-view'); });

  /* ---------------------------------------------- about page: draw-in art */
  var drawEls = document.querySelectorAll('.draw');
  if (drawEls.length) {
    if ('IntersectionObserver' in window && motionOK()) {
      var drawIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add('drawn');
          drawIO.unobserve(e.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
      drawEls.forEach(function (el) { drawIO.observe(el); });
    } else {
      drawEls.forEach(function (el) { el.classList.add('drawn'); });
    }
  }

  /* ---------------------------------------------- lazy 3D models */
  var mvEls = document.querySelectorAll('model-viewer[data-mv-src]');
  if (mvEls.length) {
    var mvLibLoaded = false;
    function loadMvLib() {
      if (mvLibLoaded) return;
      mvLibLoaded = true;
      var own = document.querySelector('script[src*="site.js"]');
      var base = own ? own.getAttribute('src').replace(/site\.js.*$/, '') : 'js/';
      var tag = document.createElement('script');
      tag.type = 'module';
      tag.src = base + 'model-viewer.min.js';
      document.head.appendChild(tag);
    }
    // Models sit still until dragged. A model marked data-mv-animate carries
    // its own animation (the scope assembling itself), which is the content
    // of that frame, so it plays whenever motion is allowed.
    function syncModelMotion(el) {
      if (!el.hasAttribute('data-mv-animate')) return;
      if (motionOK()) {
        el.setAttribute('autoplay', '');
        if (typeof el.play === 'function') { try { el.play(); } catch (e) {} }
      } else {
        el.removeAttribute('autoplay');
        if (typeof el.pause === 'function') { try { el.pause(); el.currentTime = 0; } catch (e) {} }
      }
    }
    function armModel(el) {
      loadMvLib();
      el.setAttribute('src', el.getAttribute('data-mv-src'));
      syncModelMotion(el);
    }
    if ('IntersectionObserver' in window) {
      var mvIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          armModel(e.target);
          mvIO.unobserve(e.target);
        });
      }, { rootMargin: '600px 0px' });
      mvEls.forEach(function (el) { mvIO.observe(el); });
    } else {
      mvEls.forEach(armModel);
    }
  }

  function resetMotionState() {
    document.querySelectorAll('model-viewer[src]').forEach(function (el) {
      if (typeof syncModelMotion === 'function') syncModelMotion(el);
    });
    ariadneProgress();
  }

  /* ---------------------------------------------- scroll spy */
  var spyLinks = document.querySelectorAll('.navlink[data-spy]');
  var spySections = [];
  spyLinks.forEach(function (l) {
    var el = document.getElementById(l.getAttribute('data-spy'));
    if (el) spySections.push({ link: l, el: el });
  });
  function spyFrame() {
    if (!spySections.length) return;
    var current = null;
    for (var i = 0; i < spySections.length; i++) {
      var r = spySections[i].el.getBoundingClientRect();
      if (r.top <= 140) current = spySections[i];
    }
    spySections.forEach(function (s) {
      s.link.classList.toggle('active', s === current);
      if (s === current) s.link.setAttribute('aria-current', 'true');
      else s.link.removeAttribute('aria-current');
    });
  }

  /* ---------------------------------------------- ariadne scene embed */
  var ariadne = document.querySelector('iframe[data-ariadne-src]');
  var ariadneHost = ariadne ? ariadne.closest('.scene-frame') : null;
  var ariadneSection = ariadne ? ariadne.closest('section') : null;
  function ariadnePost(msg) {
    if (!ariadne || !ariadne.contentWindow || !ariadne.hasAttribute('src')) return;
    try { ariadne.contentWindow.postMessage(msg, window.location.origin); } catch (e) {}
  }
  function ariadneProgress() {
    if (!ariadne || !ariadneSection) return;
    if (!motionOK()) {
      ariadnePost({ type: 'ariadne', p: 0.82, reduced: true });
      return;
    }
    var r = ariadneSection.getBoundingClientRect();
    var span = r.height + innerHeight;
    var p = span > 0 ? (innerHeight - r.top) / span : 0;
    p = Math.max(0, Math.min(1, p * 1.3));
    ariadnePost({ type: 'ariadne', p: p, reduced: false });
  }
  if (ariadne) {
    var armAriadne = function () {
      if (ariadne.hasAttribute('src')) return;
      ariadne.addEventListener('load', ariadneProgress);
      ariadne.setAttribute('src', ariadne.getAttribute('data-ariadne-src'));
    };
    if ('IntersectionObserver' in window) {
      var arIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          armAriadne();
          arIO.unobserve(e.target);
        });
      }, { rootMargin: '600px 0px' });
      arIO.observe(ariadne);
    } else {
      armAriadne();
    }
    if (ariadneHost) {
      ariadneHost.addEventListener('pointermove', function (e) {
        if (!motionOK()) return;
        var r = ariadneHost.getBoundingClientRect();
        ariadnePost({
          type: 'ariadne',
          mx: (e.clientX - r.left) / Math.max(1, r.width),
          my: (e.clientY - r.top) / Math.max(1, r.height)
        });
      });
    }
  }

  /* ---------------------------------------------- phone emulator panel */
  var emuTrigger = document.querySelector('[data-emu-trigger]');
  var emuPanel = document.querySelector('[data-emu-panel]');
  var emuBackdrop = document.querySelector('[data-emu-backdrop]');
  if (emuTrigger && emuPanel && emuBackdrop) {
    var emuCloseBtn = emuPanel.querySelector('[data-emu-close]');
    var emuFrame = emuPanel.querySelector('iframe[data-emu-src]');
    var emuArmed = false;
    var emuIsOpen = false;

    function emuArm() {
      if (emuArmed) return;
      emuArmed = true;
      if (!emuFrame) { emuPanel.classList.add('emu-ready'); return; }
      emuFrame.addEventListener('load', function () {
        emuPanel.classList.add('emu-ready');
      }, { once: true });
      emuFrame.setAttribute('src', emuFrame.getAttribute('data-emu-src'));
    }
    // The app renders at a real 390x844 CSS-pixel phone viewport and the
    // whole screen scales down to whatever space the shell has.
    function emuScale() {
      if (!emuFrame || !emuIsOpen) return;
      var screen = emuFrame.parentElement;
      if (!screen) return;
      emuFrame.style.transform = 'scale(' + (screen.clientWidth / 390) + ')';
    }
    window.addEventListener('resize', emuScale);
    function emuOpenPanel() {
      if (emuIsOpen) return;
      emuIsOpen = true;
      emuArm();
      emuBackdrop.hidden = false;
      emuPanel.hidden = false;
      if (motionOK()) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            emuBackdrop.classList.add('open');
            emuPanel.classList.add('open');
          });
        });
      } else {
        emuBackdrop.classList.add('open');
        emuPanel.classList.add('open');
      }
      document.documentElement.style.overflow = 'hidden';
      requestAnimationFrame(emuScale);
      emuCloseBtn.focus();
    }
    function emuClosePanel() {
      if (!emuIsOpen) return;
      emuIsOpen = false;
      emuBackdrop.classList.remove('open');
      emuPanel.classList.remove('open');
      document.documentElement.style.overflow = '';
      var finish = function () { emuBackdrop.hidden = true; emuPanel.hidden = true; };
      if (motionOK()) setTimeout(finish, 380);
      else finish();
      emuTrigger.focus();
    }
    emuTrigger.addEventListener('click', function (e) {
      e.preventDefault();
      emuOpenPanel();
    });
    emuCloseBtn.addEventListener('click', emuClosePanel);
    emuBackdrop.addEventListener('click', emuClosePanel);
    document.addEventListener('keydown', function (e) {
      if (!emuIsOpen) return;
      if (e.key === 'Escape') { emuClosePanel(); return; }
      if (e.key !== 'Tab') return;
      var items = Array.prototype.slice.call(
        emuPanel.querySelectorAll('button, a[href], iframe, [tabindex]:not([tabindex="-1"])')
      );
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  onScrollFrame();
})();
