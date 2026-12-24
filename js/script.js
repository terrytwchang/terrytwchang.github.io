/* =========================================================
   Terry Chang - About Me

   1. Pond config (top of file): cell size, fish, speed, colours.
   2. UI: side-nav state, page switching, status bar.
   3. Ambient motion: parallax, petals and the ASCII koi canvas.

   Motion rules:
     - one requestAnimationFrame loop for all JS motion
     - the loop stops while the tab is hidden, and the pond is
       skipped while it is offscreen
     - only cheap canvas work per frame (pre-rendered tiles,
       cached backdrop, a few hundred cells)
     - prefers-reduced-motion gets a still, complete scene
   ========================================================= */

// =========================================================
// POND CONFIG - the knobs for the ASCII koi pond.
// =========================================================
const POND = {
  // Size of one character cell in CSS pixels. Bigger cells mean
  // fewer cells: chunkier art, less work per frame.
  cellSize: 12,
  cellSizeMobile: 15, // phones use fewer, larger cells

  // How many koi swim in the pond (desktop / phones).
  fishCount: 5,
  fishCountMobile: 3,

  // Base cruising speed in CSS px per second. Each fish
  // multiplies this by roughly 0.6 - 1.15, so they vary.
  speed: 24,

  // Maximum turn rate in degrees per second. Lower values
  // give wider, lazier turns (never a snap or flip).
  turnRate: 38,

  // Colours for the koi bodies/patches and the pond itself.
  colors: {
    body: '#8C877C',   // soft warm grey: the warm white pond shows through
    orange: '#D98A4E', // warm orange patches
    seal: '#C8453A',   // seal red patches
    grey: '#7D828C',   // grey patches
    ink: '#1F2430',    // ink patches
    jade: '#8FBFA8'    // jade wakes
  }
};

(() => {
  'use strict';

  // -------------------------------------------------------
  // Side-nav state is handled by the page router below.
  // -------------------------------------------------------

  // =======================================================
  // Ambient motion
  // =======================================================

  // Tunables -----------------------------------------------
  const PETALS_DESKTOP = 10;
  const PETALS_MOBILE = 5;
  const MOBILE_QUERY = '(max-width: 47.99rem)';
  const MONO_FONT = '"SFMono-Regular", "SF Mono", Menlo, Consolas, monospace';

  // The mountain layers drift on their own (CSS) and sway gently
  // with the koi; the pointer no longer moves them.
  const SWAY = {
    x: 34,        // px at depth 1
    y: 18,
    smoothing: 1.6
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReduced = () => reduceMotion.matches;

  const petalsLayer = document.querySelector('.petals');
  const pondCanvas = document.querySelector('.koi-pond');
  const pondCtx = pondCanvas ? pondCanvas.getContext('2d') : null;
  const printCanvas = document.querySelector('.print-canvas');
  const printCtx = printCanvas ? printCanvas.getContext('2d') : null;
  const print = { visible: false, ready: false, width: 0, height: 0, dpr: 1 };
  const parallaxLayers = Array.from(
    document.querySelectorAll('.ink-scape__parallax')
  ).map((el) => ({
    el,
    depth: parseFloat(el.dataset.parallax) || 0.3,
    x: 0,
    y: 0
  }));

  const state = {
    time: 0,
    rafId: null,
    lastTime: 0
  };

  const petals = [];

  // =======================================================
  // Pages - one section at a time, with a zoom transition
  // =======================================================
  const PAGE_TRANSITION_MS = 700;

  const pagesRoot = document.querySelector('.pages');
  const pageNodes = pagesRoot
    ? Array.from(pagesRoot.querySelectorAll('.page'))
    : [];
  const navLinks = Array.from(
    document.querySelectorAll('.side-nav__link[href^="#"]')
  );
  const pageScroll = new Map();

  let currentPage = null;
  let pageTimer = 0;
  let queuedPage = null;
  let activeSpotlight = null;
  let hobbiesPage = null;


  // The down arrows belong to the first screen of Hobbies only.
  function updateScrollHints() {
    if (!hobbiesPage) {
      return;
    }

    const scrolled =
      document.documentElement.dataset.page === 'hobbies' &&
      hobbiesPage.scrollTop > window.innerHeight * 0.35;

    document.documentElement.classList.toggle('is-scrolled', scrolled);
  }

  function pageById(id) {
    return pageNodes.find((page) => page.id === id) || null;
  }

  function pageIdFromHash() {
    const id = window.location.hash.replace('#', '');
    return pageById(id) ? id : 'home';
  }

  function setActiveNav(id) {
    navLinks.forEach((link) => {
      const active = id !== null && link.getAttribute('href') === `#${id}`;
      link.classList.toggle('is-active', active);

      if (active) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }

  function updateDocumentTitle(page) {
    if (page.id === 'home') {
      document.title = 'Terry Chang · About Me';
      return;
    }

    const heading = page.querySelector('h1, h2');
    document.title = heading
      ? `${heading.textContent.trim()} · Terry Chang`
      : 'Terry Chang · About Me';
  }

  // Switch pages. The old page zooms out over the dark scene while
  // the new one zooms in; both are transform/opacity only.
  function showPage(id, push, instant) {
    const next = pageById(id) || pageById('home');

    if (!next) {
      return;
    }

    // A separate navigation cancels any unfinished preview zoom.
    if (activeSpotlight) {
      activeSpotlight.cancel();
    }

    // Clicking the page you are on returns it to the top.
    if (next === currentPage) {
      next.scrollTo({
        top: 0,
        behavior: isReduced() ? 'auto' : 'smooth'
      });
      return;
    }

    // Ignore clicks while a transition is still running. Keep the
    // last request and whether it was a click (push) or a history
    // move (popstate), so the URL can stay in sync afterwards.
    if (pageTimer) {
      queuedPage = { id, push };
      return;
    }

    hideAllWordPreviews();

    const previous = currentPage;
    const reduced = isReduced() || instant;

    if (push) {
      try {
        window.history.pushState({ page: id }, '', `#${id}`);
      } catch (error) {
        // Some file:// previews refuse history updates; switching still works.
      }
    }

    // Animated switches only: mark the switch BEFORE flipping
    // data-page below. updateScrollHints() forces a layout flush,
    // which is where the background scene's transition gets created
    // - it must already see .is-switching or it captures the slow
    // About-open timing and trails behind the page animation.
    if (!reduced) {
      document.documentElement.classList.add('is-switching');
    }

    // The "Main" nav item now represents the landing page too.
    setActiveNav(id);
    document.documentElement.dataset.page = id;
    document.dispatchEvent(new CustomEvent('sitepagechange', { detail: id }));
    updateDocumentTitle(next);

    next.hidden = false;
    next.setAttribute('aria-hidden', 'false');
    next.inert = false;
    next.scrollTop = pageScroll.get(next.id) || 0;
    updateScrollHints();

    // The print canvas cannot measure itself while hidden.
    if (printCanvas && next.contains(printCanvas)) {
      resizePrint();
    }

    if (reduced) {
      if (previous) {
        pageScroll.set(previous.id, previous.scrollTop);
        previous.hidden = true;
        previous.setAttribute('aria-hidden', 'true');
        previous.inert = true;
        previous.classList.remove('is-current');
      }

      next.classList.add('is-current');
      currentPage = next;
      next.focus({ preventScroll: true });
      playWhoosh(0);
      return;
    }

    // A soft whoosh on every swap.
    playWhoosh(0);

    if (previous) {
      pageScroll.set(previous.id, previous.scrollTop);
      previous.classList.remove('is-current');
      previous.classList.add('is-leaving');
      previous.setAttribute('aria-hidden', 'true');
      previous.inert = true;
    }

    next.classList.add('is-entering');

    // Force a frame so the browser starts the entrance animation.
    void next.offsetWidth;
    next.classList.add('is-current');
    currentPage = next;

    pageTimer = window.setTimeout(() => {
      if (previous) {
        previous.hidden = true;
        previous.classList.remove('is-leaving');
      }

      next.classList.remove('is-entering');

      document.documentElement.classList.remove('is-switching');
      pageTimer = 0;
      next.focus({ preventScroll: true });

      if (queuedPage) {
        const queued = queuedPage;
        queuedPage = null;

        // The click was swallowed by the running transition, so its
        // history entry was never pushed. Replace the current entry
        // (the one the first click pushed) with the page now shown,
        // so the address bar matches the view. A queued popstate has
        // already moved history - leave it alone.
        if (queued.push) {
          try {
            window.history.replaceState({ page: queued.id }, '', `#${queued.id}`);
          } catch (error) {
            // file:// previews refuse history updates; switching still works.
          }
        }

        showPage(queued.id, false);
      }
    }, document.documentElement.classList.contains('is-tennis-mode')
      ? (window.TennisScene?.navigationSeconds || 0.6) * 1000
      : PAGE_TRANSITION_MS);
  }

  function setupPages() {
    if (!pagesRoot || pageNodes.length === 0) {
      return;
    }

    document.documentElement.classList.add('pages-ready');

    const initialId = pageIdFromHash();

    pageNodes.forEach((page) => {
      page.tabIndex = -1;
      const active = page.id === initialId;

      page.hidden = !active;
      page.setAttribute('aria-hidden', String(!active));
      page.inert = !active;

      if (active) {
        page.classList.add('is-current');
      }
    });

    currentPage = pageById(initialId) || pageNodes[0];
    setActiveNav(initialId);
    document.documentElement.dataset.page = initialId;
    updateDocumentTitle(currentPage);

    // Track Hobbies' own scroll for the down-arrow hints.
    hobbiesPage = pageById('hobbies');
    if (hobbiesPage) {
      hobbiesPage.addEventListener('scroll', updateScrollHints, {
        passive: true
      });
    }

    navLinks.forEach((link) => {
      link.addEventListener('click', (event) => {
        const id = link.getAttribute('href').slice(1);

        if (!pageById(id)) {
          return;
        }

        event.preventDefault();
        showPage(id, true);
      });
    });

    // The name in the bottom bar always returns to the main page.
    const homeLink = document.querySelector('.status-bar__name');
    if (homeLink) {
      homeLink.addEventListener('click', (event) => {
        event.preventDefault();
        showPage('home', true);
      });
    }

    window.addEventListener('popstate', () => {
      showPage(pageIdFromHash(), false);
    });
  }

  // -------------------------------------------------------
  // Bio word previews + actions
  // -------------------------------------------------------
  // The previews embed the real page markup (scaled down) instead of a
  // hand-drawn mock-up. Alcaraz's shows the live Wikipedia summary,
  // fetched from the Wikipedia REST API (Wikipedia refuses iframes).
  const WORD_PREVIEWS = {
    experience: { hint: 'Click to zoom in' },
    alcaraz: { hint: 'Open in a new tab ↗' },
    robotics: { hint: 'Click to zoom in' },
    hobbies: { hint: 'Click to zoom in' }
  };

  const wordPreviews = new Map();

  // Build a miniature of a whole page: background, koi, content,
  // side nav and status bar - everything visible at once.
  function buildPageThumb(
    pageId,
    targetId,
    width,
    height,
    includeBackdrop = true,
    includeChrome = true,
    transparentPage = false,
    freeze = false
  ) {
    const thumb = document.createElement('div');
    thumb.className = transparentPage || !includeBackdrop
      ? 'page-thumb page-thumb--transparent'
      : 'page-thumb';
    thumb.style.width = `${width}px`;
    thumb.style.height = `${height}px`;

    // Mini previews carry their own snapshot. The full-screen zoom
    // omits these layers and shows the live shared scene underneath,
    // so the sun/mist can animate with the real page transition.
    if (includeBackdrop) {
      const ink = document.querySelector('.ink-scape');
      if (ink) {
        const inkClone = ink.cloneNode(true);
        const defs = inkClone.querySelector('defs');
        if (defs) {
          defs.remove(); // keep using the original gradient definitions
        }
        const liveStyle = getComputedStyle(ink);
        const translate = liveStyle.translate;
        const translateY = translate.match(/(-?[\d.]+)px\s*$/);
        const sceneY = translateY ? parseFloat(translateY[1]) : 0;
        const sceneScale = liveStyle.scale === 'none'
          ? 1
          : parseFloat(liveStyle.scale) || 1;
        inkClone.style.translate = translate === 'none' ? '0px 0px' : translate;
        inkClone.style.scale = String(sceneScale);
        inkClone.style.setProperty('--preview-scene-start-y', `${sceneY}px`);
        inkClone.style.setProperty('--preview-scene-start-scale', String(sceneScale));
        if (freeze) {
          // Capture the current drawing motion, then place the scene in
          // its destination pose for the entire zoom.
          const selector = '.ink-scape__drift, .ink-scape__mist-track, .ink-scape__sun-glow';
          const originals = ink.querySelectorAll(selector);
          inkClone.querySelectorAll(selector).forEach((node, i) => {
            if (!originals[i]) return;
            const style = getComputedStyle(originals[i]);
            node.style.transform = style.transform;
            node.style.opacity = style.opacity;
          });
          inkClone.style.translate = '0px 0px';
          inkClone.style.scale = '1';
          inkClone.style.transform = 'none';
        }
        inkClone.setAttribute('aria-hidden', 'true');
        thumb.appendChild(inkClone);
      }

      const petalsLayer = document.querySelector('.petals');
      if (petalsLayer) {
        const petalsClone = petalsLayer.cloneNode(true);
        petalsClone.setAttribute('aria-hidden', 'true');
        thumb.appendChild(petalsClone);
      }

      // Canvas pixels are not cloned, so copy them into a fresh canvas.
      const koi = document.querySelector('.koi-pond');
      if (koi && koi.width > 0 && koi.height > 0) {
        const koiCopy = document.createElement('canvas');
        koiCopy.width = koi.width;
        koiCopy.height = koi.height;
        koiCopy.className = 'koi-pond';
        koiCopy.setAttribute('aria-hidden', 'true');

        const koiCtx = koiCopy.getContext('2d');
        if (koiCtx) {
          koiCtx.drawImage(koi, 0, 0);
          thumb.appendChild(koiCopy);
        }
      }
    }

    // --- The page itself ---
    const page = document.getElementById(pageId);

    if (page) {
      const clone = page.cloneNode(true);
      const targetCard = targetId
        ? clone.querySelector(`#${targetId}`)
        : null;

      if (targetCard) {
        targetCard.setAttribute('data-thumb-target', '');
        targetCard.classList.add('is-mini-spotlight');
      }

      clone.removeAttribute('id');
      clone.removeAttribute('hidden');
      clone.removeAttribute('aria-hidden');
      clone.classList.remove('is-current', 'is-entering', 'is-leaving');
      clone.classList.add('page-thumb__page');
      clone.setAttribute('aria-hidden', 'true');
      clone.inert = true;
      clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      clone
        .querySelectorAll('img')
        .forEach((img) => { img.loading = 'eager'; });
      clone
        .querySelectorAll('a, button, input, [tabindex]')
        .forEach((el) => el.setAttribute('tabindex', '-1'));

      // The thumb should look like the finished page, not an
      // element that is still waiting for its reveal animation.
      clone.querySelectorAll('.fade-up, .reveal').forEach((el) => {
        el.classList.remove('fade-up', 'reveal');
      });
      clone.querySelectorAll('.brush--animate').forEach((el) => {
        el.classList.add('is-visible');
      });

      // Canvas pixels are not cloned either.
      const sourceCanvases = Array.from(page.querySelectorAll('canvas'));
      Array.from(clone.querySelectorAll('canvas')).forEach((canvas, i) => {
        const source = sourceCanvases[i];
        if (!source || source.width === 0) {
          return;
        }
        canvas.width = source.width;
        canvas.height = source.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(source, 0, 0);
        }
      });

      thumb.appendChild(clone);
    }

    // Mini preview tiles include their own furniture. Full-screen
    // zooms leave the real fixed rail and contact strip visible once.
    if (includeChrome) {
      const nav = document.querySelector('.side-nav');
      if (nav) {
        const navClone = nav.cloneNode(true);
        navClone.querySelectorAll('.tennis-nav-ball').forEach((ball) => ball.remove());
        navClone.querySelectorAll('.side-nav__link').forEach((link) => {
          link.removeAttribute('aria-current');
          link.classList.toggle(
            'is-active',
            link.getAttribute('href') === `#${pageId}`
          );
          link.setAttribute('tabindex', '-1');
        });
        navClone.setAttribute('aria-hidden', 'true');
        navClone.inert = true;
        thumb.appendChild(navClone);
      }

      const bar = document.querySelector('.status-bar');
      if (bar) {
        const barClone = bar.cloneNode(true);
        barClone
          .querySelectorAll('a, button')
          .forEach((el) => el.setAttribute('tabindex', '-1'));
        barClone.setAttribute('aria-hidden', 'true');
        barClone.inert = true;
        thumb.appendChild(barClone);
      }
    }

    return thumb;
  }

  // Scroll a thumb so its marked card sits in the middle.
  function centerThumb(thumb, height) {
    const pageClone = thumb.querySelector('.page-thumb__page');
    const card = thumb.querySelector('[data-thumb-target]');

    if (pageClone && card) {
      pageClone.scrollTop = Math.max(
        0,
        card.offsetTop - height / 2 + card.offsetHeight / 2
      );
    }
  }

  function buildSiteChrome(url, tag) {
    const chrome = document.createElement('div');
    chrome.className = 'site-shot__chrome';

    const dots = document.createElement('span');
    dots.className = 'site-shot__dots';
    dots.textContent = '···';

    const address = document.createElement('span');
    address.className = 'site-shot__url';
    address.textContent = url;

    chrome.append(dots, address);

    if (tag) {
      const label = document.createElement('span');
      label.className = 'site-shot__tag';
      label.textContent = tag;
      chrome.appendChild(label);
    }

    return chrome;
  }

  function buildPagePreview(entry, pageId, targetId) {
    const box = entry.box;
    const shot = document.createElement('div');
    shot.className = 'site-shot';

    shot.appendChild(buildSiteChrome(`terrychang · ${pageId}`));

    const viewport = document.createElement('div');
    viewport.className = 'site-shot__viewport';
    shot.appendChild(viewport);

    const hint = document.createElement('div');
    hint.className = 'site-shot__hint';
    hint.textContent = WORD_PREVIEWS[entry.kind].hint;

    box.append(shot, hint);

    window.requestAnimationFrame(() => {
      const rail =
        parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue(
            '--rail-space'
          )
        ) || 0;

      // Approximate the real page viewport (the target page may be
      // hidden right now, so it cannot be measured directly).
      const designWidth = Math.max(window.innerWidth - rail, 320);
      const designHeight = window.innerHeight;
      const scale = viewport.clientWidth / designWidth;
      const maxHeight = Math.min(window.innerHeight * 0.45, 220);

      const previewHeight = Math.max(
        140,
        Math.min(designHeight * scale, maxHeight)
      );
      const visibleHeight = previewHeight / scale;

      viewport.style.height = `${Math.round(previewHeight)}px`;

      const thumb = buildPageThumb(
        pageId,
        targetId,
        designWidth,
        visibleHeight
      );

      thumb.style.transform = `scale(${scale.toFixed(4)})`;
      viewport.appendChild(thumb);
      centerThumb(thumb, visibleHeight);

      if (box.classList.contains('is-open')) {
        positionWordPreview(entry);
      }
    });
  }

  async function buildAlcarazPreview(entry) {
    const box = entry.box;
    const shot = document.createElement('div');
    shot.className = 'site-shot';

    shot.appendChild(buildSiteChrome('en.wikipedia.org', 'live'));

    const screen = document.createElement('div');
    screen.className = 'site-shot__wiki';
    shot.appendChild(screen);

    const hint = document.createElement('div');
    hint.className = 'site-shot__hint';
    hint.textContent = WORD_PREVIEWS.alcaraz.hint;

    box.append(shot, hint);

    const renderFallback = (message) => {
      screen.replaceChildren();

      const mark = document.createElement('span');
      mark.className = 'site-shot__wiki-mark';
      mark.textContent = 'W';

      const title = document.createElement('p');
      title.className = 'site-shot__wiki-title';
      title.textContent = 'Carlos Alcaraz';

      const text = document.createElement('p');
      text.className = 'site-shot__wiki-text';
      text.textContent = message;

      screen.append(mark, title, text);
    };

    renderFallback('Loading the Wikipedia page…');

    try {
      const response = await fetch(
        'https://en.wikipedia.org/api/rest_v1/page/summary/Carlos_Alcaraz'
      );

      if (!response.ok) {
        throw new Error('summary unavailable');
      }

      const data = await response.json();
      screen.replaceChildren();

      if (data.thumbnail && data.thumbnail.source) {
        const img = document.createElement('img');
        img.className = 'site-shot__wiki-thumb';
        img.src = data.thumbnail.source;
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        screen.appendChild(img);
      }

      const mark = document.createElement('span');
      mark.className = 'site-shot__wiki-mark';
      mark.textContent = 'W';

      const title = document.createElement('p');
      title.className = 'site-shot__wiki-title';
      title.textContent = data.title || 'Carlos Alcaraz';

      const text = document.createElement('p');
      text.className = 'site-shot__wiki-text';
      text.textContent = (data.extract || '').slice(0, 150);

      screen.append(mark, title, text);
    } catch (error) {
      renderFallback('Preview unavailable - open en.wikipedia.org');
    }

    if (box.classList.contains('is-open')) {
      positionWordPreview(entry);
    }
  }

  function fillWordPreview(entry) {
    if (entry.kind === 'alcaraz') {
      buildAlcarazPreview(entry);
    } else if (entry.kind === 'robotics') {
      buildPagePreview(entry, 'experience', 'robotics');
    } else if (entry.kind === 'hobbies') {
      buildPagePreview(entry, 'hobbies', 'tennis');
    } else {
      buildPagePreview(entry, 'experience', 'usaco');
    }
  }

  function positionWordPreview(entry) {
    const rect = entry.word.getBoundingClientRect();
    const box = entry.box;
    const size = box.getBoundingClientRect();
    const gap = 10;

    // Prefer above the word; pop below when it would leave the screen.
    let top = rect.top - size.height - gap;
    if (top < 8) {
      top = rect.bottom + gap;
    }

    let left = rect.left + rect.width / 2 - size.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - size.width - 8));
    top = Math.min(top, window.innerHeight - size.height - 8);

    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
  }

  function showWordPreview(entry) {
    if (!entry) {
      return;
    }

    if (!entry.filled) {
      entry.filled = true;
      fillWordPreview(entry);
    }

    entry.box.classList.add('is-open');
    positionWordPreview(entry);
  }

  function hideWordPreview(entry) {
    if (entry) {
      entry.box.classList.remove('is-open');
    }
  }

  function hideAllWordPreviews() {
    wordPreviews.forEach((entry) => entry.box.classList.remove('is-open'));
  }

  function setupWordPreviews() {
    document.querySelectorAll('[data-preview]').forEach((word) => {
      const kind = word.dataset.preview;

      if (!WORD_PREVIEWS[kind]) {
        return;
      }

      const box = document.createElement('div');
      box.className = `word-preview word-preview--${kind}`;
      box.setAttribute('aria-hidden', 'true');
      document.body.appendChild(box);

      const entry = { word, box, kind, filled: false };
      wordPreviews.set(word, entry);

      word.addEventListener('pointerenter', () => showWordPreview(entry));
      word.addEventListener('pointerleave', () => hideWordPreview(entry));
      word.addEventListener('focus', () => showWordPreview(entry));
      word.addEventListener('blur', () => hideWordPreview(entry));
    });

    // The tooltip is fixed, so get it out of the way when the page moves.
    document.addEventListener('scroll', hideAllWordPreviews, true);
    window.addEventListener('resize', hideAllWordPreviews, { passive: true });
  }

  function spotlightCard(card) {
    card.classList.remove('is-spotlight-out');
    card.classList.add('is-spotlight');

    // Hold for 3s, fade the ring, then clean up.
    window.setTimeout(() => {
      card.classList.add('is-spotlight-out');
      window.setTimeout(() => {
        card.classList.remove('is-spotlight', 'is-spotlight-out');
      }, 700);
    }, 3000);
  }

  // Zoom one frozen frame. The destination page is revealed only after
  // the outer frame has finished moving.
  function openSpotlight(pageId, targetId, word) {
    const targetPage = pageById(pageId);
    const target = document.getElementById(targetId);

    if (!targetPage || !target) {
      showPage(pageId, true);
      return;
    }

    const finish = () => {
      showPage(pageId, true, true);
      const centeredScroll =
        target.offsetTop - window.innerHeight / 2 + target.offsetHeight / 2;
      targetPage.scrollTop = Math.max(
        0,
        Math.min(centeredScroll, targetPage.scrollHeight - targetPage.clientHeight)
      );
      spotlightCard(target);
    };

    if (isReduced()) {
      finish();
      return;
    }

    const previewEntry = wordPreviews.get(word);
    const source = previewEntry
      ? previewEntry.box.querySelector('.site-shot__viewport') || previewEntry.box
      : word;
    const rect = source.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const overlay = document.createElement('div');
    overlay.className = 'preview-zoom';
    overlay.setAttribute('aria-hidden', 'true');

    const thumb = buildPageThumb(pageId, targetId, vw, vh, true, true, false, true);
    thumb.classList.add('page-thumb--spotlight');
    const frozenTarget = thumb.querySelector('[data-thumb-target]');
    if (frozenTarget) {
      frozenTarget.classList.remove('is-mini-spotlight');
      frozenTarget.classList.add('is-spotlight');
    }
    overlay.appendChild(thumb);
    overlay.style.width = vw + 'px';
    overlay.style.height = vh + 'px';
    const startTransform =
      `translate(${rect.left}px, ${rect.top}px) scale(${rect.width / vw}, ${rect.height / vh})`;
    overlay.style.transform = startTransform;
    document.body.appendChild(overlay);
    centerThumb(thumb, vh);

    let zoom = null;
    const cleanup = () => {
      if (zoom) zoom.cancel();
      overlay.remove();
      document.documentElement.classList.remove('is-spotlight-zoom');
    };
    const run = { cancel() {
      if (activeSpotlight !== run) return;
      activeSpotlight = null;
      cleanup();
    } };
    activeSpotlight = run;

    const commit = () => {
      if (activeSpotlight !== run) return;
      activeSpotlight = null;
      document.documentElement.classList.add('is-spotlight-zoom');
      finish();
      // Keep the frame in place until the destination has been laid out.
      requestAnimationFrame(() => requestAnimationFrame(cleanup));
    };

    if (typeof overlay.animate !== 'function') {
      commit();
      return;
    }

    zoom = overlay.animate(
      [
        { transform: startTransform, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        {
          transform: `translate(${-vw * 0.006}px, ${-vh * 0.006}px) scale(1.014)`,
          offset: 0.72,
          easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)'
        },
        { transform: 'translate(0, 0) scale(1)' }
      ],
      { duration: 1150, fill: 'both' }
    );
    zoom.finished.then(commit, () => {});
  }

  function setupWordActions() {
    document.addEventListener('click', (event) => {
      const word = event.target.closest('[data-spotlight], [data-page]');

      if (!word) {
        return;
      }

      event.preventDefault();

      if (word.dataset.spotlight) {
        openSpotlight(
          word.dataset.page || 'experience',
          word.dataset.spotlight,
          word
        );
      } else {
        showPage(word.dataset.page || 'experience', true);
      }
    });
  }

  // -------------------------------------------------------
  // Petals - ASCII tiles, matching the pond's character grid
  // -------------------------------------------------------
  const PETAL_CHARS = ['.', ':', "'", ','];

  function createPetals() {
    if (!petalsLayer) {
      return;
    }

    const count = window.matchMedia(MOBILE_QUERY).matches
      ? PETALS_MOBILE
      : PETALS_DESKTOP;

    petalsLayer.textContent = '';
    petals.length = 0;

    for (let i = 0; i < count; i += 1) {
      const el = document.createElement('span');
      el.className = 'petal';
      el.textContent = PETAL_CHARS[Math.floor(Math.random() * PETAL_CHARS.length)];

      const petal = {
        el,
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        size: 9 + Math.random() * 7,          // px
        speed: 14 + Math.random() * 20,       // px per second
        sway: 12 + Math.random() * 26,        // px
        swaySpeed: 0.4 + Math.random() * 0.8, // radians per second
        phase: Math.random() * Math.PI * 2,
        rotation: Math.random() * 360,
        spin: (Math.random() - 0.5) * 50      // degrees per second
      };

      el.style.width = `${petal.size.toFixed(1)}px`;
      el.style.height = `${petal.size.toFixed(1)}px`;
      el.style.fontSize = `${(petal.size * 0.82).toFixed(1)}px`;

      petalsLayer.appendChild(el);
      petals.push(petal);
    }
  }

  function updatePetals(dt) {
    const height = window.innerHeight;
    const width = window.innerWidth;

    for (const petal of petals) {
      petal.y += petal.speed * dt;

      // Recycle above the viewport when a petal falls out.
      if (petal.y > height + 30) {
        petal.y = -30;
        petal.x = Math.random() * width;
        petal.phase = Math.random() * Math.PI * 2;
        petal.el.textContent =
          PETAL_CHARS[Math.floor(Math.random() * PETAL_CHARS.length)];
      }

      const x =
        petal.x + Math.sin(state.time * petal.swaySpeed + petal.phase) * petal.sway;
      petal.rotation += petal.spin * dt;

      petal.el.style.transform =
        `translate3d(${x.toFixed(1)}px, ${petal.y.toFixed(1)}px, 0) ` +
        `rotate(${petal.rotation.toFixed(1)}deg)`;
    }
  }

  // =======================================================
  // ASCII koi pond (canvas)
  // =======================================================
  const pond = {
    ready: false,
    visible: true,
    width: 0,
    height: 0,
    dpr: 1,
    cell: POND.cellSize,
    cols: 0,
    rows: 0,
    bounds: { left: 0, right: 0, top: 0, bottom: 0 },
    fish: [],
    pointer: { x: -9999, y: -9999, active: false, timer: 0 },
    tiles: new Map()
  };

  const FISH_PALETTES = [
    { patch: 'orange', accent: 'seal' },
    { patch: 'seal', accent: 'ink' },
    { patch: 'grey', accent: 'ink' },
    { patch: 'ink', accent: 'orange' },
    { patch: 'orange', accent: 'body' }
  ];

  function debounce(fn, wait) {
    let timer = 0;
    return () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fn, wait);
    };
  }

  // One pre-rendered tile per character + colour pair, at device
  // resolution. Drawing cells becomes a cheap drawImage afterwards.
  function getTile(char, color) {
    const key = `${char}|${color}`;
    const cached = pond.tiles.get(key);
    if (cached) {
      return cached;
    }

    const size = Math.max(2, Math.round(pond.cell * pond.dpr));
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;

    const ctx = tile.getContext('2d');

    // Faint tinted square behind the glyph.
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.1;
    ctx.fillRect(0, 0, size, size);
    ctx.globalAlpha = 1;

    // The monospace character itself.
    ctx.fillStyle = color;
    ctx.font = `${Math.round(size * 0.72)}px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, size / 2, size / 2 + size * 0.05);

    pond.tiles.set(key, tile);
    return tile;
  }

  function drawCell(col, row, char, color, alpha) {
    if (
      !pondCtx ||
      alpha <= 0.02 ||
      col < 0 || row < 0 || col >= pond.cols || row >= pond.rows
    ) {
      return;
    }

    pondCtx.globalAlpha = Math.min(alpha, 1);
    pondCtx.drawImage(
      getTile(char, color),
      col * pond.cell,
      row * pond.cell,
      pond.cell,
      pond.cell
    );
    pondCtx.globalAlpha = 1;
  }

  function drawCellAt(x, y, char, color, alpha) {
    drawCell(
      Math.floor(x / pond.cell),
      Math.floor(y / pond.cell),
      char,
      color,
      alpha
    );
  }

  function resizePond() {
    if (!pondCanvas || !pondCtx) {
      return;
    }

    const rect = pondCanvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) {
      return;
    }

    pond.dpr = Math.min(window.devicePixelRatio || 1, 2);

    const sizeChanged =
      Math.abs(rect.width - pond.width) > 1 ||
      Math.abs(rect.height - pond.height) > 1;

    pond.width = rect.width;
    pond.height = rect.height;
    pond.cell = window.matchMedia(MOBILE_QUERY).matches
      ? POND.cellSizeMobile
      : POND.cellSize;

    pondCanvas.width = Math.round(rect.width * pond.dpr);
    pondCanvas.height = Math.round(rect.height * pond.dpr);
    pondCtx.setTransform(pond.dpr, 0, 0, pond.dpr, 0, 0);

    pond.cols = Math.ceil(rect.width / pond.cell);
    pond.rows = Math.ceil(rect.height / pond.cell);

    // Free-roaming area for the koi (the pond drawing is gone,
    // so they use the whole canvas, inset by a couple of cells).
    pond.bounds = {
      left: pond.cell * 2,
      right: rect.width - pond.cell * 2,
      top: pond.cell * 2,
      bottom: rect.height - pond.cell * 2
    };

    pond.tiles.clear();

    // Keep the fish objects stable while they are falling, so the
    // saved positions can be restored exactly on exit.
    if ((sizeChanged || pond.fish.length === 0) && !pond.fall) {
      setupFish();
    }

    pond.ready = true;

    // Paint a first frame right away (also the only frame when
    // reduced motion is on).
    drawPond(0);
  }

  function setupFish() {
    const count = window.matchMedia(MOBILE_QUERY).matches
      ? POND.fishCountMobile
      : POND.fishCount;

    // Body length scales with the pond but stays readable as ASCII.
    const baseLength = Math.min(Math.max(pond.height * 0.5, 64), 130);

    pond.fish.length = 0;

    for (let i = 0; i < count; i += 1) {
      const size = 0.75 + Math.random() * 0.35;
      const length = baseLength * size;

      pond.fish.push({
        x: pond.bounds.left + Math.random() * (pond.bounds.right - pond.bounds.left),
        y: pond.bounds.top + Math.random() * (pond.bounds.bottom - pond.bounds.top),
        angle: Math.random() * Math.PI * 2,
        aim: 0,
        speed: POND.speed * (0.7 + Math.random() * 0.45),
        currentSpeed: POND.speed,
        turn: POND.turnRate * (0.8 + Math.random() * 0.4),
        length,
        halfWidth: length * 0.17,
        phase: Math.random() * Math.PI * 2,
        wave: 1.6 + Math.random() * 0.9,
        wander: 0.25 + Math.random() * 0.35,
        pattern: Math.random() * Math.PI * 2,
        bend: 0,
        palette: FISH_PALETTES[i % FISH_PALETTES.length],
        opacity: 0.8 + Math.random() * 0.2
      });
    }

    pond.fish.forEach((fish) => {
      fish.aim = fish.angle;
    });

    // Biggest first, so smaller fish draw on top.
    pond.fish.sort((a, b) => b.length - a.length);
  }

  // Wander, avoid the rim, other fish and the pointer; turn with
  // a capped rate so the heading can never snap.
  function steerFish(fish, dt) {
    if (dt <= 0) {
      return;
    }

    let desiredX = Math.cos(fish.angle);
    let desiredY = Math.sin(fish.angle);

    const wanderAngle =
      fish.angle +
      Math.sin(state.time * fish.wander + fish.phase) * 0.5 +
      Math.sin(state.time * fish.wander * 0.37 + fish.phase * 1.7) * 0.25;
    desiredX += Math.cos(wanderAngle) * 0.3;
    desiredY += Math.sin(wanderAngle) * 0.3;

    // Soft edges: start steering a body-length early.
    const b = pond.bounds;
    const marginX = Math.max(fish.length * 0.7, 48);
    const marginY = Math.max(fish.length * 0.45, 32);

    if (fish.x < b.left + marginX) {
      desiredX += ((b.left + marginX - fish.x) / marginX) * 1.4;
    } else if (fish.x > b.right - marginX) {
      desiredX -= ((fish.x - (b.right - marginX)) / marginX) * 1.4;
    }

    if (fish.y < b.top + marginY) {
      desiredY += ((b.top + marginY - fish.y) / marginY) * 1.4;
    } else if (fish.y > b.bottom - marginY) {
      desiredY -= ((fish.y - (b.bottom - marginY)) / marginY) * 1.4;
    }

    // Other koi.
    for (const other of pond.fish) {
      if (other === fish) {
        continue;
      }

      const dx = fish.x - other.x;
      const dy = fish.y - other.y;
      const range = (fish.length + other.length) * 0.42;
      const d2 = dx * dx + dy * dy;

      if (d2 > 0.01 && d2 < range * range) {
        const d = Math.sqrt(d2);
        const push = (1 - d / range) * 1.1;
        desiredX += (dx / d) * push;
        desiredY += (dy / d) * push;
      }
    }

    // Mouse / tap.
    if (pond.pointer.active) {
      const dx = fish.x - pond.pointer.x;
      const dy = fish.y - pond.pointer.y;
      const range = Math.max(90, fish.length * 1.2);
      const d2 = dx * dx + dy * dy;

      if (d2 > 0.01 && d2 < range * range) {
        const d = Math.sqrt(d2);
        const push = (1 - d / range) * 1.6;
        desiredX += (dx / d) * push;
        desiredY += (dy / d) * push;
      }
    }

    // Ease towards the desired heading, capped by the turn rate.
    const target = Math.atan2(desiredY, desiredX);

    // Smooth the target itself so competing forces cannot jitter it.
    const aimDelta =
      ((target - fish.aim + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    fish.aim += aimDelta * (1 - Math.exp(-dt * 1.5));

    let delta =
      ((fish.aim - fish.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const maxTurn = fish.turn * (Math.PI / 180) * dt;
    delta = Math.max(-maxTurn, Math.min(maxTurn, delta));
    fish.angle += delta;

    // The tail bends against the turn and the fish eases off a
    // little in tight turns. Both are smoothed, never stepped.
    const maxTurnRad = fish.turn * (Math.PI / 180);
    const bendTarget = Math.max(-1, Math.min(1, delta / dt / maxTurnRad));
    fish.bend += (bendTarget - fish.bend) * (1 - Math.exp(-dt * 2));

    const speedTarget = fish.speed * (1 - Math.abs(bendTarget) * 0.35);
    fish.currentSpeed +=
      (speedTarget - fish.currentSpeed) * (1 - Math.exp(-dt * 2));

    fish.x += Math.cos(fish.angle) * fish.currentSpeed * dt;
    fish.y += Math.sin(fish.angle) * fish.currentSpeed * dt;

    // Soft boundary: ease back inside instead of hard-clamping,
    // so a fish never freezes against an edge.
    const pull = Math.min(1, dt * 6);

    if (fish.x < b.left) {
      fish.x += (b.left - fish.x) * pull;
    } else if (fish.x > b.right) {
      fish.x += (b.right - fish.x) * pull;
    }

    if (fish.y < b.top) {
      fish.y += (b.top - fish.y) * pull;
    } else if (fish.y > b.bottom) {
      fish.y += (b.bottom - fish.y) * pull;
    }

    // If a fish is outside, ease its aim back inside too.
    if (
      fish.x < b.left || fish.x > b.right ||
      fish.y < b.top || fish.y > b.bottom
    ) {
      const inward = Math.atan2(
        (b.top + b.bottom) / 2 - fish.y,
        (b.left + b.right) / 2 - fish.x
      );
      const turnHome =
        ((inward - fish.aim + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      fish.aim += turnHome * 0.2;
    }
  }

  // Draw one koi as a filled silhouette in fish-local space: head,
  // tapered body, forked tail. Continuous edge alpha keeps it smooth.
  function drawFish(fish) {
    const cos = Math.cos(fish.angle);
    const sin = Math.sin(fish.angle);

    // The head leads the body; x/y is the pivot near the fish centre,
    // so turns rotate the whole fish around its middle, not its nose.
    const headX = fish.x + cos * fish.length * 0.35;
    const headY = fish.y + sin * fish.length * 0.35;

    const tailLength = fish.length * 0.6;
    const total = fish.length + tailLength;
    const nose = fish.halfWidth * 0.7;
    const reach = total + fish.halfWidth * 1.5;
    const patchColor = POND.colors[fish.palette.patch];

    const minCol = Math.max(0, Math.floor((headX - reach) / pond.cell));
    const maxCol = Math.min(pond.cols - 1, Math.ceil((headX + reach) / pond.cell));
    const minRow = Math.max(0, Math.floor((headY - reach) / pond.cell));
    const maxRow = Math.min(pond.rows - 1, Math.ceil((headY + reach) / pond.cell));

    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        const px = (col + 0.5) * pond.cell;
        const py = (row + 0.5) * pond.cell;
        const dx = px - headX;
        const dy = py - headY;

        // Local coordinates: along the body (0 at head) and lateral.
        const along = -(dx * cos + dy * sin);
        if (along < -nose || along > total) {
          continue;
        }

        const lateral = -dx * sin + dy * cos;
        const t = Math.max(0, Math.min(along / fish.length, 1));
        const tailS = Math.max(0, (along - fish.length) / tailLength);

        // Travelling wave + the bend left over from the last turn.
        const waveOffset =
          Math.sin(state.time * fish.wave - t * 3.5 + fish.phase) *
            fish.length * 0.06 * Math.pow(t, 1.6) +
          fish.bend * fish.length * 0.16 * Math.pow(t, 1.2);

        const rel = lateral - waveOffset;

        let half;
        if (along < 0) {
          // Rounded snout.
          half =
            fish.halfWidth *
            0.45 *
            Math.sqrt(Math.max(0, 1 - (along / nose) ** 2));
        } else if (along <= fish.length) {
          // Body: widest around a third back, tapering to the peduncle.
          half =
            fish.halfWidth *
            Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * t)), 0.6);
        } else {
          // Caudal fin fan.
          half =
            fish.halfWidth *
            (0.3 + 0.5 * Math.sin(Math.PI * Math.min(tailS * 1.1, 1))) *
            (1 - tailS * 0.2);
        }

        if (half <= 0.5 || Math.abs(rel) > half) {
          continue;
        }

        // Forked notch in the tail.
        if (along > fish.length && tailS > 0.55 && Math.abs(rel) < fish.halfWidth * 0.1) {
          continue;
        }

        const edge = Math.abs(rel) / half;
        let char;

        if (along > fish.length) {
          char = tailS < 0.45 ? '%' : ':';
        } else if (edge > 0.88) {
          char = '.';
        } else if (edge > 0.68) {
          char = ':';
        } else if (edge > 0.48) {
          char = '%';
        } else if (edge > 0.3) {
          char = 'S';
        } else if (edge > 0.14) {
          char = 'X';
        } else {
          char = t < 0.18 ? '8' : '@';
        }

        // Colour patches along the body, warm white elsewhere.
        const patch =
          Math.sin(t * 6 + fish.pattern) +
          Math.sin(t * 11 - fish.pattern * 0.6);
        let color = POND.colors.body;

        if (along > fish.length || patch > 0.9) {
          color = patchColor;
        } else if (patch < -1.1) {
          color = POND.colors[fish.palette.accent];
        }

        // Soft edges: alpha falls off towards the outline.
        const alpha =
          (1 - edge * edge) *
          (along > fish.length ? 0.45 : 0.8) *
          fish.opacity;

        drawCell(col, row, char, color, alpha);
      }
    }

    // A point on the spine at body fraction t, lateral offset lat.
    const spinePoint = (t, lat) => {
      const along = t * fish.length;
      const waveOffset =
        Math.sin(state.time * fish.wave - t * 3.5 + fish.phase) *
          fish.length * 0.06 * Math.pow(t, 1.6) +
        fish.bend * fish.length * 0.16 * Math.pow(t, 1.2);
      const hx = headX - cos * along;
      const hy = headY - sin * along;
      return {
        x: hx - sin * (lat + waveOffset),
        y: hy + cos * (lat + waveOffset)
      };
    };

    // Eyes.
    for (const side of [-1, 1]) {
      const eye = spinePoint(0.14, side * fish.halfWidth * 0.5);
      drawCellAt(eye.x, eye.y, '.', POND.colors.ink, 0.6);
    }

    // Pectoral fin tips.
    for (const side of [-1, 1]) {
      const fin = spinePoint(0.3, side * fish.halfWidth * 0.95);
      drawCellAt(fin.x, fin.y, side < 0 ? '/' : '\\', patchColor, 0.5);
    }

    // Wake behind the tail.
    const tail = spinePoint(1, 0);
    const wakeChar = Math.abs(cos) > Math.abs(sin) ? '-' : '|';

    for (let k = 1; k <= 2; k += 1) {
      drawCellAt(
        tail.x - cos * k * pond.cell,
        tail.y - sin * k * pond.cell,
        wakeChar,
        POND.colors.jade,
        0.22 / k
      );
    }
  }

  function drawPond(dt) {
    if (!pondCtx || !pond.ready) {
      return;
    }

    pondCtx.setTransform(pond.dpr, 0, 0, pond.dpr, 0, 0);
    pondCtx.clearRect(0, 0, pond.width, pond.height);

    for (const fish of pond.fish) {
      steerFish(fish, dt);
      drawFish(fish);
    }

  }

  function setupPond() {
    if (!pondCanvas || !pondCtx) {
      return;
    }

    resizePond();

    const onResize = debounce(resizePond, 120);
    window.addEventListener('resize', onResize, { passive: true });

    // Click / tap inside the koi band: a short repulsion.
    // The canvas itself has pointer-events: none, so this listens
    // on the window and checks the coordinates instead.
    window.addEventListener(
      'pointerdown',
      (event) => {
        const rect = pondCanvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
          return;
        }

        pond.pointer.x = x;
        pond.pointer.y = y;
        pond.pointer.active = true;

        window.clearTimeout(pond.pointer.timer);
        pond.pointer.timer = window.setTimeout(() => {
          pond.pointer.active = false;
        }, 1000);
      },
      { passive: true }
    );

    // Stop doing pond work when the pond is offscreen.
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            pond.visible = entry.isIntersecting;
          });
        },
        { rootMargin: '120px 0px' }
      );
      observer.observe(pondCanvas);
    }
  }

  // -------------------------------------------------------
  // 3D printing hobby: an endless morphing wireframe model
  // -------------------------------------------------------
  function resizePrint() {
    if (!printCanvas || !printCtx) {
      return;
    }

    const rect = printCanvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) {
      return;
    }

    print.dpr = Math.min(window.devicePixelRatio || 1, 2);
    print.width = rect.width;
    print.height = rect.height;
    printCanvas.width = Math.round(rect.width * print.dpr);
    printCanvas.height = Math.round(rect.height * print.dpr);
    printCtx.setTransform(print.dpr, 0, 0, print.dpr, 0, 0);
    print.ready = true;

    drawPrint(1.2);
  }

  function drawPrint(time) {
    if (!printCtx || !print.ready) {
      return;
    }

    const ctx = printCtx;
    const w = print.width;
    const h = print.height;
    const cx = w / 2;
    const cy = h * 0.52;
    const scale = Math.min(w, h) * 0.32;

    ctx.setTransform(print.dpr, 0, 0, print.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Soft ink-wash glow behind the model.
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.6);
    glow.addColorStop(0, 'rgba(143, 191, 168, 0.18)');
    glow.addColorStop(0.55, 'rgba(220, 235, 245, 0.12)');
    glow.addColorStop(1, 'rgba(250, 248, 243, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Print-bed grid.
    ctx.strokeStyle = 'rgba(31, 36, 48, 0.08)';
    ctx.lineWidth = 1;
    for (let ring = 1; ring <= 3; ring += 1) {
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy + scale * 1.05,
        scale * 0.45 * ring,
        scale * 0.12 * ring,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    const yaw = time * 0.42;
    const pitch = 0.38 + Math.sin(time * 0.21) * 0.16;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const project = (x, y, z) => {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosP - z1 * sinP;
      const z2 = y * sinP + z1 * cosP;
      const persp = 3.1 / (3.1 + z2);

      return {
        x: cx + x1 * scale * persp,
        y: cy - y2 * scale * persp,
        z: z2,
        my: y // model-space height, for the travelling print layer
      };
    };

    // A print layer travels up the model and lights the edges it crosses.
    const scan = -1.05 + ((time * 0.22) % 1) * 2.1;
    const rows = 24;
    const cols = 36;
    const points = [];
    let scanHead = null;

    for (let i = 0; i <= rows; i += 1) {
      const theta = (i / rows) * Math.PI;
      const ring = [];

      for (let j = 0; j <= cols; j += 1) {
        const phi = (j / cols) * Math.PI * 2;
        const r =
          1 +
          0.22 * Math.sin(3 * theta + time * 0.9) +
          0.14 * Math.cos(2 * phi - time * 0.7) +
          0.1 * Math.sin(5 * phi + time * 1.3);

        const px = r * Math.sin(theta) * Math.cos(phi);
        const py = r * Math.cos(theta);
        const pz = r * Math.sin(theta) * Math.sin(phi);
        const point = project(px, py, pz);

        ring.push(point);

        // Front-most vertex on the current print layer.
        if (
          Math.abs(py - scan) < 0.08 &&
          (!scanHead || point.z < scanHead.z)
        ) {
          scanHead = point;
        }
      }

      points.push(ring);
    }

    const buckets = Array.from({ length: 5 }, () => []);
    const scanSegments = [];

    const collect = (a, b) => {
      const depth = (a.z + b.z) / 2;
      const alpha = Math.max(0.1, Math.min(0.8, 0.62 - depth * 0.2));
      const bucket = Math.min(
        4,
        Math.max(0, Math.round((alpha - 0.1) / 0.14))
      );

      buckets[bucket].push(a.x, a.y, b.x, b.y);

      if (Math.abs((a.my + b.my) / 2 - scan) < 0.06) {
        scanSegments.push(a.x, a.y, b.x, b.y);
      }
    };

    for (let i = 0; i <= rows; i += 1) {
      for (let j = 0; j < cols; j += 1) {
        collect(points[i][j], points[i][j + 1]);

        if (i < rows) {
          collect(points[i][j], points[i + 1][j]);
        }
      }
    }

    const gradient = ctx.createLinearGradient(cx, cy - scale, cx, cy + scale);
    gradient.addColorStop(0, 'rgba(200, 69, 58, 0.9)');
    gradient.addColorStop(0.5, 'rgba(31, 36, 48, 0.9)');
    gradient.addColorStop(1, 'rgba(143, 191, 168, 0.9)');

    buckets.forEach((segments, index) => {
      if (segments.length === 0) {
        return;
      }

      ctx.beginPath();
      for (let s = 0; s < segments.length; s += 4) {
        ctx.moveTo(segments[s], segments[s + 1]);
        ctx.lineTo(segments[s + 2], segments[s + 3]);
      }

      ctx.globalAlpha = 0.18 + index * 0.15;
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 0.7 + index * 0.16;
      ctx.stroke();
    });

    if (scanSegments.length > 0) {
      ctx.beginPath();
      for (let s = 0; s < scanSegments.length; s += 4) {
        ctx.moveTo(scanSegments[s], scanSegments[s + 1]);
        ctx.lineTo(scanSegments[s + 2], scanSegments[s + 3]);
      }

      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = 'rgba(205, 230, 76, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // The print plane itself, plus the glowing print head.
    ctx.beginPath();
    for (let a = 0; a <= 48; a += 1) {
      const ang = (a / 48) * Math.PI * 2;
      const p = project(Math.cos(ang) * 1.08, scan, Math.sin(ang) * 1.08);

      if (a === 0) {
        ctx.moveTo(p.x, p.y);
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = 'rgba(205, 230, 76, 0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (scanHead) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.shadowColor = 'rgba(205, 230, 76, 0.9)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = 'rgba(205, 230, 76, 1)';
      ctx.beginPath();
      ctx.arc(scanHead.x, scanHead.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Tiny glints on front-facing vertices.
    ctx.fillStyle = 'rgba(250, 248, 243, 0.85)';
    ctx.globalAlpha = 0.35;
    for (let i = 0; i <= rows; i += 3) {
      for (let j = 0; j <= cols; j += 3) {
        const p = points[i][j];
        if (p.z < -0.35) {
          ctx.fillRect(p.x, p.y, 1, 1);
        }
      }
    }

    ctx.globalAlpha = 1;
  }

  function setupPrint() {
    if (!printCanvas || !printCtx) {
      return;
    }

    resizePrint();

    window.addEventListener('resize', debounce(resizePrint, 120), {
      passive: true
    });

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            print.visible = entry.isIntersecting;
          });
        },
        { rootMargin: '80px 0px' }
      );
      observer.observe(printCanvas);
    } else {
      print.visible = true;
    }
  }

  // -------------------------------------------------------
  // Photo gallery: click (or Enter / Space) cycles the slides
  // -------------------------------------------------------
  function setupGallery() {
    const gallery = document.querySelector('[data-gallery]');
    if (!gallery) {
      return;
    }

    const slides = Array.from(gallery.querySelectorAll('.team-photo__slide'));
    if (slides.length < 2) {
      return;
    }

    let current = 0;
    let busy = false;

    const show = (index) => {
      if (busy) {
        return;
      }

      const next = (index + slides.length) % slides.length;
      if (next === current) {
        return;
      }

      const outgoing = slides[current];
      const incoming = slides[next];

      if (isReduced()) {
        outgoing.classList.remove('is-active');
        incoming.classList.add('is-active');
        current = next;
        return;
      }

      busy = true;
      outgoing.classList.remove('is-active');
      outgoing.classList.add('is-leaving');
      incoming.classList.add('is-active');
      current = next;

      window.setTimeout(() => {
        outgoing.classList.remove('is-leaving');
        busy = false;
      }, 680);
    };

    gallery.addEventListener('click', () => show(current + 1));
    gallery.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        show(current + 1);
      }
    });
  }

  // -------------------------------------------------------
  // Sound - Web Audio only, synthesized, soft and premium.
  // The AudioContext is created inside the click handler (the
  // user gesture); nothing plays before that.
  // -------------------------------------------------------
  const audio = {
    ctx: null,
    master: null,
    noise: null,
    t0: 0,
    baseGain: 0.15,
    nodes: [],
    timers: [],
    onVisibility: null
  };

  // Every source is tracked so an exit can stop it and drop it.
  function trackAudioNode(source, chain) {
    audio.nodes.push({ source, chain });

    source.addEventListener(
      'ended',
      () => {
        chain.forEach((node) => node.disconnect());
        source.disconnect();

        const index = audio.nodes.findIndex((item) => item.source === source);
        if (index >= 0) {
          audio.nodes.splice(index, 1);
        }
      },
      { once: true }
    );
  }

  function scheduleTone(start, options) {
    const ctx = audio.ctx;
    if (!ctx) {
      return;
    }

    const {
      type = 'sine',
      from,
      to,
      peak,
      attack = 0.005,
      decay = 0.15
    } = options;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to && to !== from) {
      osc.frequency.exponentialRampToValueAtTime(to, start + attack + decay);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);

    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(start);
    osc.stop(start + attack + decay + 0.03);

    trackAudioNode(osc, [gain]);
  }

  function scheduleNoise(start, options) {
    const ctx = audio.ctx;
    if (!ctx || !audio.noise) {
      return;
    }

    const {
      duration = 0.3,
      from = 800,
      to = 300,
      q = 0.8,
      peak = 0.1,
      attack = 0.02
    } = options;

    const source = ctx.createBufferSource();
    source.buffer = audio.noise;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    source.start(start, Math.random() * 0.3, duration + 0.02);
    source.stop(start + duration + 0.02);

    trackAudioNode(source, [filter, gain]);
  }

  // -------------------------------------------------------
  // Sound: one shared context for music and interface effects.
  // Nothing is created until the visitor turns sound on (the
  // prompt buttons or the two controls in the bottom bar).
  // -------------------------------------------------------
  const sound = {
    ctx: null,
    master: null,
    musicGain: null,
    sfxGain: null,
    musicOn: false,
    sfxOn: false,
    musicVolume: 0.7,
    sfxVolume: 0.7,
    noise: null,
    drone: null,
    echo: null,
    voiceBus: null,     // notes of the current music run
    musicTimer: 0,
    onVisibility: null
  };

  function ensureAudio() {
    if (sound.ctx) {
      if (sound.ctx.state === 'suspended' && sound.ctx.resume) {
        sound.ctx.resume().catch(() => {});
      }
      return sound.ctx;
    }

    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) {
      return null;
    }

    try {
      const ctx = new AudioCtor();
      const master = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      const filter = ctx.createBiquadFilter();
      const music = ctx.createGain();
      const sfx = ctx.createGain();

      // Gentle glue and a soft ceiling: nothing harsh.
      compressor.threshold.value = -26;
      compressor.knee.value = 22;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.24;

      filter.type = 'lowpass';
      filter.frequency.value = 5200;
      filter.Q.value = 0.4;

      // Reduced motion is about 30% quieter.
      master.gain.value = isReduced() ? 0.7 : 1;
      music.gain.value = 0;
      sfx.gain.value = 0;

      music.connect(master);
      sfx.connect(master);
      master.connect(compressor);
      compressor.connect(filter);
      filter.connect(ctx.destination);

      sound.ctx = ctx;
      sound.master = master;
      sound.musicGain = music;
      sound.sfxGain = sfx;

      // One shared noise buffer for the whooshes.
      const length = Math.floor(ctx.sampleRate * 1.5);
      sound.noise = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = sound.noise.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }

      if (ctx.state === 'suspended' && ctx.resume) {
        ctx.resume().catch(() => {});
      }

      applySoundLevels();
      watchSoundVisibility();
      return ctx;
    } catch (error) {
      return null;
    }
  }

  function applySoundLevels() {
    if (!sound.ctx) {
      return;
    }

    const t = sound.ctx.currentTime;
    const musicLevel = sound.musicOn
      ? Math.pow(sound.musicVolume, 2) * (sound.ducked ? 0.12 : 1)
      : 0;
    const sfxLevel = sound.sfxOn ? Math.pow(sound.sfxVolume, 2) : 0;

    sound.musicGain.gain.setTargetAtTime(musicLevel, t, 0.1);
    sound.sfxGain.gain.setTargetAtTime(sfxLevel, t, 0.06);
  }

  // --- Ambient music (classic mode only) ---
  // Sparse, warm notes wandering a pentatonic scale over a slow
  // breathing pad, with long reverb tails and real rests between
  // phrases: quiet game-soundtrack ambience, nothing to a beat.
  const MUSIC_SCALE = [
    261.63, 293.66, 329.63, 392, 440,
    523.25, 587.33, 659.26, 783.99
  ];
  const MUSIC_CHORDS = [
    [130.81, 164.81, 196, 246.94], // Cmaj7
    [110, 130.81, 164.81, 196], // Am7
    [87.31, 110, 130.81, 164.81], // Fmaj7
    [98, 123.47, 146.83, 164.81] // G6
  ];
  const MUSIC_BASS = [65.41, 55, 43.65, 49];

  function startMusicPad() {
    if (!sound.ctx || sound.drone) {
      return;
    }

    const ctx = sound.ctx;
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();

    gain.gain.value = 0.0001;
    gain.gain.setTargetAtTime(0.022, ctx.currentTime, 3);

    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.5;

    // A very slow breath on the cutoff keeps it alive.
    lfo.frequency.value = 0.03;
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const voices = MUSIC_CHORDS[0].map((freq, index) => {
      const osc = ctx.createOscillator();
      const voiceGain = ctx.createGain();

      osc.type = index === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      osc.detune.value = index % 2 ? 5 : -4;
      voiceGain.gain.value = index === 0 ? 1 : 0.55;
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start();
      return osc;
    });

    filter.connect(gain);
    gain.connect(sound.musicGain);

    sound.drone = { gain, lfo, voices, chord: -1 };
  }

  // Glide the pad to the next chord: the frequencies ease over, so
  // the music never stops or restarts. `when` places the glide on
  // the audio clock, which matters once notes are scheduled ahead.
  function moveMusicChord(when) {
    if (!sound.drone || !sound.ctx) {
      return;
    }

    sound.drone.chord = (sound.drone.chord + 1) % MUSIC_CHORDS.length;
    const t = Math.max(
      sound.ctx.currentTime + 0.1,
      when || 0
    );

    MUSIC_CHORDS[sound.drone.chord].forEach((freq, index) => {
      sound.drone.voices[index].frequency.setTargetAtTime(freq, t, 2.2);
    });
  }

  // A generated impulse (no audio files): a darkening noise tail
  // gives the pad and notes a long, soft room around them.
  function makeReverbImpulse(ctx, seconds) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      let smooth = 0;

      for (let i = 0; i < length; i += 1) {
        const t = i / length;
        // The filter closes as the tail decays, so it never hisses.
        smooth +=
          (Math.random() * 2 - 1 - smooth) * (0.5 - t * 0.42);
        data[i] = smooth * Math.pow(1 - t, 2.4);
      }
    }

    return impulse;
  }

  function startMusicSpace() {
    if (!sound.ctx || sound.echo) {
      return;
    }

    const ctx = sound.ctx;
    const input = ctx.createGain();
    const dry = ctx.createGain();
    const convolver = ctx.createConvolver();
    const wet = ctx.createGain();
    const delay = ctx.createDelay(1);
    const feedback = ctx.createGain();
    const echoWet = ctx.createGain();

    dry.gain.value = 0.42;
    wet.gain.value = 0.68;
    delay.delayTime.value = 0.46;
    feedback.gain.value = 0.24;
    echoWet.gain.value = 0.3;

    convolver.buffer = makeReverbImpulse(ctx, 3.8);

    input.connect(dry);
    dry.connect(sound.musicGain);

    input.connect(convolver);
    convolver.connect(wet);
    wet.connect(sound.musicGain);

    input.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(echoWet);
    echoWet.connect(sound.musicGain);

    sound.echo = {
      input,
      nodes: [convolver, wet, dry, delay, feedback, echoWet]
    };
  }

  // One soft, piano-ish note: a sine body with a quiet octave glint,
  // a long decay and a little random pan. Velocity varies per note.
  function playMusicNote(freq, peak, when, decay) {
    const ctx = sound.ctx;
    if (!ctx || !sound.musicOn) {
      return;
    }

    const osc = ctx.createOscillator();
    const glint = ctx.createOscillator();
    const glintGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.detune.value = (Math.random() - 0.5) * 6;

    glint.type = 'sine';
    glint.frequency.value = freq * 2;
    glintGain.gain.value = 0.12;

    filter.type = 'lowpass';
    filter.frequency.value = Math.min(1800, freq * 4.5);
    filter.Q.value = 0.25;

    // Soft attack and long tail for a smooth, vibey feel.
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(peak, when + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + decay);

    osc.connect(filter);
    glint.connect(glintGain);
    glintGain.connect(filter);
    filter.connect(gain);

    const target = sound.voiceBus || sound.musicGain;

    if (pan) {
      pan.pan.value = (Math.random() - 0.5) * 0.7;
      gain.connect(pan);
      pan.connect(target);
    } else {
      gain.connect(target);
    }

    osc.start(when);
    osc.stop(when + decay + 0.05);
    glint.start(when);
    glint.stop(when + decay + 0.05);
  }

  // A deep, almost inaudible root under each phrase.
  function playMusicBass(when) {
    const ctx = sound.ctx;
    if (!ctx || !sound.drone) {
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = MUSIC_BASS[sound.drone.chord];

    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(0.04, when + 1.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 7);

    osc.connect(gain);
    gain.connect(sound.voiceBus || sound.musicGain);
    osc.start(when);
    osc.stop(when + 7.2);
  }

  function startMusic() {
    if (!sound.ctx || sound.drone) {
      return;
    }

    startMusicPad();
    startMusicSpace();

    // Every note of this run goes through its own bus, so stopping
    // the music can silence notes that were scheduled ahead.
    const voiceBus = sound.ctx.createGain();
    voiceBus.connect(sound.echo ? sound.echo.input : sound.musicGain);
    sound.voiceBus = voiceBus;

    // A slow melodic walk: neighbours only, a few notes, then air.
    const walk = { index: 4, left: 0 };
    let nextTime = sound.ctx.currentTime + 0.6;

    // One step of the score: schedules what happens at `time` and
    // returns the gap until the next step.
    const step = (time) => {
      // A new phrase: shift the pad and put a low root underneath.
      if (walk.left <= 0) {
        moveMusicChord(time);
        walk.left = 5 + Math.floor(Math.random() * 5);
        playMusicBass(time + 0.1);
      }

      // Mostly step to a neighbour, so the line wanders instead of
      // jumping around.
      const steps = [-2, -1, -1, 0, 1, 1, 2];
      walk.index = Math.max(
        0,
        Math.min(
          MUSIC_SCALE.length - 1,
          walk.index + steps[Math.floor(Math.random() * steps.length)]
        )
      );

      playMusicNote(
        MUSIC_SCALE[walk.index],
        0.03 + Math.random() * 0.016,
        time,
        3.6 + Math.random() * 2.4
      );

      // Now and then a faint answer a few scale steps above.
      if (Math.random() < 0.28) {
        playMusicNote(
          MUSIC_SCALE[Math.min(MUSIC_SCALE.length - 1, walk.index + 3)],
          0.014 + Math.random() * 0.01,
          time + 0.36,
          2.8
        );
      }

      walk.left -= 1;

      // Fast, flowing notes with a tiny breath between phrases.
      return walk.left > 0
        ? 0.55 + Math.random() * 0.45
        : 1.2 + Math.random() * 0.8;
    };

    // Notes live on the audio clock, not on timers. Browsers throttle
    // timers in background tabs (down to once a minute), so keep a
    // long window scheduled ahead: music keeps playing in other tabs
    // with no gaps even when this loop is slowed right down.
    const LOOKAHEAD = 70;

    const fill = () => {
      sound.musicTimer = 0;

      const ctx = sound.ctx;
      if (!ctx || !sound.musicOn || sound.voiceBus !== voiceBus) {
        return;
      }

      const horizon = ctx.currentTime + LOOKAHEAD;
      while (nextTime < horizon) {
        nextTime += step(nextTime);
      }

      sound.musicTimer = window.setTimeout(fill, 4000);
    };

    fill();
  }

  function stopMusic() {
    if (sound.musicTimer) {
      window.clearTimeout(sound.musicTimer);
      sound.musicTimer = 0;
    }

    if (sound.drone && sound.ctx) {
      const drone = sound.drone;
      sound.drone = null;
      drone.gain.gain.setTargetAtTime(0.0001, sound.ctx.currentTime, 0.4);

      window.setTimeout(() => {
        drone.voices.forEach((osc) => {
          try {
            osc.stop();
          } catch (error) {
            // already stopped
          }
        });
        try {
          drone.lfo.stop();
        } catch (error) {
          // already stopped
        }
        drone.gain.disconnect();
      }, 1800);
    }

    // Silence notes that were scheduled ahead, then drop their bus.
    if (sound.voiceBus && sound.ctx) {
      const bus = sound.voiceBus;
      sound.voiceBus = null;
      bus.gain.setTargetAtTime(0.0001, sound.ctx.currentTime, 0.08);

      window.setTimeout(() => {
        try {
          bus.disconnect();
        } catch (error) {
          // already gone
        }
      }, 1500);
    }

    if (sound.echo) {
      const echo = sound.echo;
      sound.echo = null;

      // Let the reverb tail ring out, then drop the nodes.
      window.setTimeout(() => {
        [echo.input, ...echo.nodes].forEach((node) => {
          try {
            node.disconnect();
          } catch (error) {
            // already gone
          }
        });
      }, 3000);
    }
  }

  // A soft airy whoosh when the page changes; the pan follows the
  // direction of the switch.
  function playWhoosh(direction) {
    const ctx = sound.ctx;
    if (!ctx || !sound.sfxOn || !sound.noise || ctx.state !== 'running') {
      return;
    }

    const t = ctx.currentTime + 0.01;
    const duration = 0.34;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

    source.buffer = sound.noise;

    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(340, t);
    filter.frequency.exponentialRampToValueAtTime(2600, t + duration * 0.45);
    filter.frequency.exponentialRampToValueAtTime(560, t + duration);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    source.connect(filter);
    filter.connect(gain);

    if (pan) {
      pan.pan.value = direction;
      gain.connect(pan);
      pan.connect(sound.sfxGain);
    } else {
      gain.connect(sound.sfxGain);
    }

    source.start(t, Math.random() * 1.1, duration + 0.05);
    source.stop(t + duration + 0.05);
  }

  function watchSoundVisibility() {
    if (sound.onVisibility) {
      return;
    }

    sound.onVisibility = () => {
      if (!sound.ctx) {
        return;
      }

      try {
        if (document.hidden) {
          // Music keeps playing in the background; only park the
          // context when there is nothing to hear.
          if (!sound.musicOn) {
            sound.ctx.suspend();
          }
        } else {
          sound.ctx.resume();
        }
      } catch (error) {
        // The context may be closing.
      }
    };

    document.addEventListener('visibilitychange', sound.onVisibility);
  }

  // --- Controls: two icon buttons that morph into volume panels ---
  // The slider is magnetic: it pulls towards these points, but only
  // within SOUND_MAGNET points - the same reach while dragging and
  // on release, so letting go never yanks the value across.
  const SOUND_DETENTS = [0, 25, 50, 75, 100];
  const SOUND_MAGNET = 6;

  function soundIsOn(kind) {
    return kind === 'music' ? sound.musicOn : sound.sfxOn;
  }

  function soundVolume(kind) {
    return kind === 'music' ? sound.musicVolume : sound.sfxVolume;
  }

  function setSoundVolume(kind, value) {
    if (kind === 'music') {
      sound.musicVolume = value;
    } else {
      sound.sfxVolume = value;
    }
  }

  function nearestDetent(value) {
    return SOUND_DETENTS.reduce((best, detent) =>
      Math.abs(detent - value) < Math.abs(best - value) ? detent : best
    );
  }

  // Buttons and sliders always show the real state: a slider sits at
  // 0 whenever its sound is off.
  function syncSoundUI() {
    document.querySelectorAll('.sound-btn').forEach((button) => {
      const on = soundIsOn(button.dataset.sound);
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    });

    document.querySelectorAll('.sound-slider').forEach((slider) => {
      const kind = slider.dataset.sound;
      const value = soundIsOn(kind) ? Math.round(soundVolume(kind) * 100) : 0;
      slider.value = value;
      slider.style.setProperty('--fill', value + '%');

      const label = slider
        .closest('.sound-panel')
        .querySelector('.sound-panel__value');

      if (label) {
        label.textContent = value + '%';
      }
    });
  }

  function setupSoundControls() {
    document.querySelectorAll('.sound-btn').forEach((button) => {
      button.addEventListener('click', () => {
        ensureAudio();
        const kind = button.dataset.sound;
        const on = !soundIsOn(kind);

        if (kind === 'music') {
          sound.musicOn = on;

          if (on) {
            if (!sound.musicVolume) sound.musicVolume = 0.7;
            startMusic();
          } else {
            stopMusic();
          }
        } else {
          sound.sfxOn = on;

          if (on) {
            if (!sound.sfxVolume) sound.sfxVolume = 0.7;
            playWhoosh(0.2);
          }
        }

        syncSoundUI();
        applySoundLevels();
      });
    });

    document.querySelectorAll('.sound-slider').forEach((slider) => {
      const kind = slider.dataset.sound;

      slider.addEventListener('input', () => {
        let value = Number(slider.value);

        // A gentle magnet while dragging.
        const detent = nearestDetent(value);
        if (Math.abs(detent - value) <= SOUND_MAGNET) {
          value = detent;
          slider.value = value;
        }

        setSoundVolume(kind, value / 100);

        // Sliding off 0 turns the sound on; sliding to 0 turns it off.
        if (value > 0 !== soundIsOn(kind)) {
          if (kind === 'music') {
            sound.musicOn = value > 0;
            if (value > 0) {
              startMusic();
            } else {
              stopMusic();
            }
          } else {
            sound.sfxOn = value > 0;
          }
        }

        syncSoundUI();
        applySoundLevels();
      });

      // On release, settle onto the nearest point only when the
      // magnet actually reaches it; otherwise keep the exact value.
      slider.addEventListener('change', () => {
        const value = Number(slider.value);
        const detent = nearestDetent(value);

        if (Math.abs(detent - value) <= SOUND_MAGNET) {
          slider.value = detent;
          setSoundVolume(kind, detent / 100);
        } else {
          setSoundVolume(kind, value / 100);
        }

        syncSoundUI();
        applySoundLevels();
      });
    });

    syncSoundUI();
  }

  // The entry gate: the whole screen first, asking about sound.
  function setupSoundGate() {
    const gate = document.createElement('div');
    gate.className = 'sound-gate';
    gate.innerHTML =
      '<div class="sound-gate__card glass" role="dialog" aria-modal="true" aria-label="Sound">' +
      '<svg class="sound-gate__mark" viewBox="0 0 48 30" aria-hidden="true" focusable="false">' +
      '<circle cx="34" cy="9" r="5" fill="#C8453A" opacity="0.9" />' +
      '<path d="M3 24 C9 17 13 18.5 18 21.5 C23 14 29 12.5 37 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />' +
      '</svg>' +
      '<p class="sound-gate__title">Sound on?</p>' +
      '<p class="sound-gate__text">Soft music and little effects. You can change it any time in the bottom bar.</p>' +
      '<p class="sound-gate__note">Tip: this site is best on a good computer with hardware graphics (GPU) acceleration turned on.</p>' +
      '<div class="sound-gate__row">' +
      '<button class="sound-gate__btn sound-gate__btn--yes" type="button">On</button>' +
      '<button class="sound-gate__btn sound-gate__btn--no" type="button">Muted</button>' +
      '</div>' +
      '</div>';

    document.body.appendChild(gate);
    document.documentElement.classList.add('is-gated');

    const close = () => {
      gate.classList.remove('is-open');
      document.documentElement.classList.remove('is-gated');
      window.setTimeout(() => gate.remove(), 650);
    };

    gate
      .querySelector('.sound-gate__btn--yes')
      .addEventListener('click', () => {
        ensureAudio();
        if (!sound.musicVolume) sound.musicVolume = 0.7;
        if (!sound.sfxVolume) sound.sfxVolume = 0.7;
        sound.musicOn = true;
        sound.sfxOn = true;
        syncSoundUI();
        applySoundLevels();

        startMusic();

        playWhoosh(0);
        close();
      });

    gate
      .querySelector('.sound-gate__btn--no')
      .addEventListener('click', () => {
        sound.musicOn = false;
        sound.sfxOn = false;
        stopMusic();
        syncSoundUI();
        applySoundLevels();
        close();
      });

    gate.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        gate.querySelector('.sound-gate__btn--no').click();
      }
    });

    requestAnimationFrame(() => {
      gate.classList.add('is-open');
      gate.querySelector('.sound-gate__btn--yes').focus();
    });
  }

  function fishSway() {
    if (pond.fish.length === 0 || pond.width === 0) {
      return { x: 0, y: 0 };
    }

    let px = 0;
    let py = 0;
    let flowX = 0;
    let flowY = 0;
    let total = 0;

    for (const fish of pond.fish) {
      px += (fish.x / pond.width - 0.5) * 2;
      py += (fish.y / pond.height - 0.5) * 2;

      const weight = fish.currentSpeed || 1;
      flowX += Math.cos(fish.angle) * weight;
      flowY += Math.sin(fish.angle) * weight;
      total += weight;
    }

    const n = pond.fish.length;

    // Position of the school plus the direction it is swimming,
    // amplified and softly capped so it is actually visible.
    const rawX = (px / n) * 0.6 + (flowX / (total || 1)) * 0.4;
    const rawY = (py / n) * 0.6 + (flowY / (total || 1)) * 0.4;

    return {
      x: Math.max(-1.6, Math.min(1.6, rawX * 2.4)),
      y: Math.max(-1.6, Math.min(1.6, rawY * 2.4))
    };
  }

  function updateParallax(dt) {
    const sway = fishSway();
    const ease = 1 - Math.exp(-dt * SWAY.smoothing);

    for (const layer of parallaxLayers) {
      const targetX = sway.x * SWAY.x * layer.depth;
      const targetY = sway.y * SWAY.y * layer.depth;

      layer.x += (targetX - layer.x) * ease;
      layer.y += (targetY - layer.y) * ease;

      layer.el.style.transform =
        `translate3d(${layer.x.toFixed(1)}px, ${layer.y.toFixed(1)}px, 0)`;
    }
  }

  // Some embedded preview panes cancel every link click. When that
  // happens (and only then - normal browsers never reach this),
  // navigate ourselves so external links still work.
  function setupLinkFallback() {
    document.addEventListener('click', (event) => {
      if (!event.defaultPrevented) {
        return;
      }

      const link = event.target.closest
        ? event.target.closest('a[href]')
        : null;

      if (!link || !/^(https?:|mailto:)/.test(link.getAttribute('href'))) {
        return;
      }

      window.location.href = link.href;
    });
  }

  // -------------------------------------------------------
  // Reveal on scroll: brush highlights sweep in.
  // Pages have their own zoom transition, so page-level fades
  // are skipped; the Bio brush marks still animate.
  // -------------------------------------------------------
  function setupReveals() {
    const revealTargets = Array.from(
      document.querySelectorAll('[data-reveal]:not(.page)')
    );
    const brushes = Array.from(document.querySelectorAll('.brush'));

    if (isReduced() || !('IntersectionObserver' in window)) {
      revealTargets.forEach((el) => el.classList.add('is-visible'));
      brushes.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    revealTargets.forEach((el) => el.classList.add('reveal'));
    brushes.forEach((el) => el.classList.add('brush--animate'));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' }
    );

    [...revealTargets, ...brushes].forEach((el) => observer.observe(el));
  }

  // -------------------------------------------------------
  // Hobbies cards: fade up on scroll, bullets stagger in
  // -------------------------------------------------------
  function setupHobbyCards() {
    const cards = Array.from(document.querySelectorAll('[data-fade]'));

    if (cards.length === 0) {
      return;
    }

    cards.forEach((card) => {
      card.querySelectorAll('.hobby-facts li').forEach((item, index) => {
        item.style.setProperty('--i', index);
      });
    });

    if (isReduced() || !('IntersectionObserver' in window)) {
      cards.forEach((card) => card.classList.add('is-visible'));
      return;
    }

    cards.forEach((card) => card.classList.add('fade-up'));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 }
    );

    cards.forEach((card) => observer.observe(card));
  }

  // -------------------------------------------------------
  // Still scene for prefers-reduced-motion
  // -------------------------------------------------------
  function applyStaticScene() {
    petals.forEach((petal, index) => {
      const x =
        ((index + 0.5) / petals.length) * window.innerWidth +
        (index % 3) * 18;
      const y =
        ((index * 137) % Math.max(window.innerHeight - 100, 1)) + 48;

      petal.el.style.transform =
        `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ` +
        `rotate(${index * 47}deg)`;
    });

    parallaxLayers.forEach((layer) => {
      layer.x = 0;
      layer.y = 0;
      layer.el.style.transform = '';
    });

    // One still frame of the pond.
    drawPond(0);
    drawPrint(1.2);
  }

  // -------------------------------------------------------
  // One loop for everything
  // -------------------------------------------------------
  function tick(now) {
    if (state.rafId === null) {
      return;
    }

    if (!state.lastTime) {
      state.lastTime = now;
    }

    // Clamp dt: returning from a hidden tab cannot jump the scene.
    const rawDt = (now - state.lastTime) / 1000;
    state.lastTime = now;

    if (document.hidden || isReduced()) {
      state.rafId = null;
      return;
    }

    const dt = Math.min(rawDt, 0.05);
    state.time += dt;

    updateParallax(dt);
    updatePetals(dt);

    if (pond.visible) {
      drawPond(dt);
    }

    if (print.visible) {
      drawPrint(state.time);
    }

    state.rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (state.rafId !== null || isReduced()) {
      return;
    }
    state.lastTime = 0;
    state.rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  // -------------------------------------------------------
  // Input + lifecycle
  // -------------------------------------------------------
  // Pointer work is batched into one rAF: read layout once, write once.
  const pointerState = { x: 0, y: 0 };
  let pointerFrame = 0;

  function flushPointer() {
    pointerFrame = 0;

    const { x, y } = pointerState;

    if (pondCanvas) {
      const rect = pondCanvas.getBoundingClientRect();
      const px = x - rect.left;
      const py = y - rect.top;
      const inside = px >= 0 && py >= 0 && px <= rect.width && py <= rect.height;

      pond.pointer.active = inside;
      if (inside) {
        pond.pointer.x = px;
        pond.pointer.y = py;
      }
    }

  }

  window.addEventListener(
    'pointermove',
    (event) => {
      pointerState.x = event.clientX;
      pointerState.y = event.clientY;

      if (!pointerFrame) {
        pointerFrame = requestAnimationFrame(flushPointer);
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'resize',
    () => {
      const wanted = window.matchMedia(MOBILE_QUERY).matches
        ? PETALS_MOBILE
        : PETALS_DESKTOP;

      if (wanted !== petals.length) {
        createPetals();
      }

      if (isReduced()) {
        applyStaticScene();
      }
    },
    { passive: true }
  );

  // Pause CSS animations and the JS loop while hidden.
  document.documentElement.classList.toggle('is-paused', document.hidden);

  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('is-paused', document.hidden);

    if (document.hidden) {
      stop();
    } else {
      start();
    }
  });

  // React if the user changes the OS motion preference.
  const onMotionPreferenceChange = () => {
    if (isReduced()) {
      stop();
      applyStaticScene();
    } else {
      start();
    }
  };

  if (typeof reduceMotion.addEventListener === 'function') {
    reduceMotion.addEventListener('change', onMotionPreferenceChange);
  } else if (typeof reduceMotion.addListener === 'function') {
    reduceMotion.addListener(onMotionPreferenceChange);
  }

  // -------------------------------------------------------
  // About Me: the text trigger on the hero opens the Bio panel
  // -------------------------------------------------------
  function setupAboutPanel() {
    const hero = document.querySelector('.hero');
    const toggle = hero ? hero.querySelector('.about-toggle') : null;
    const panel = hero ? hero.querySelector('.about-panel') : null;
    const title = hero ? hero.querySelector('.hero__name') : null;
    const back = panel ? panel.querySelector('.about-back') : null;

    if (!hero || !toggle || !panel || !title) {
      return;
    }

    // Where the lifted title and the text below it should land.
    // Measured, not guessed: the title is huge on wide screens,
    // so a fixed vh offset would crowd the text at some sizes.
    const placeAbout = () => {
      if (document.documentElement.classList.contains('is-tennis-mode')) {
        // Use the title's layout box, independent of the court pose it is leaving.
        const top = Math.max(28, Math.min(76, window.innerHeight * 0.085));
        const lift = Math.max(0, title.offsetTop - top);
        const gap = Math.max(28, Math.min(48, window.innerHeight * 0.05));
        const titleCenter = title.offsetLeft + title.offsetWidth / 2;
        // Both poses use the individual translate and scale properties. This
        // keeps the court title and the Bio title on one continuous path.
        hero.style.setProperty('--tennis-bio-title-x', `${Math.round(panel.offsetLeft - titleCenter)}px`);
        hero.style.setProperty('--tennis-bio-title-y', `${-Math.round(lift)}px`);
        hero.style.setProperty('--about-lift', `${Math.round(lift)}px`);
        hero.style.setProperty('--about-panel-top', `${Math.round(title.offsetTop - lift + title.offsetHeight + gap)}px`);
        return;
      }
      // Read the actual animated position. The target lift can be ahead of
      // the visible title during a close/reopen or a resize.
      const rect = title.getBoundingClientRect();
      const titleStyle = getComputedStyle(title);
      const titleY = titleStyle.transform === 'none'
        ? 0
        : new DOMMatrixReadOnly(titleStyle.transform).m42;
      const restCenter = rect.top + rect.height / 2 - titleY;
      const restBottom = rect.bottom - titleY;

      const inkEl = document.querySelector('.ink-scape');
      const inkCS = inkEl ? getComputedStyle(inkEl) : null;
      const shiftMatch = inkCS && inkCS.translate.match(/(-?[\d.]+)px\s*$/);
      const curShift = shiftMatch ? -parseFloat(shiftMatch[1]) : 0;
      const curScale = inkCS && inkCS.scale !== 'none'
        ? parseFloat(inkCS.scale) || 1
        : 1;

      const sun = document.querySelector('.ink-scape__sun-disc');
      const sunRect = sun ? sun.getBoundingClientRect() : null;
      // Undo the current scene pose to get the resting sun position.
      const restSunTop = sunRect
        ? (sunRect.top + curShift) / curScale
        : window.innerHeight * 0.18;
      const restSunCenter = sunRect
        ? (sunRect.top + sunRect.height / 2 + curShift) / curScale
        : window.innerHeight * 0.28;

      // Higher than the sun: the title's centre lands well above
      // the sun disc's top edge.
      const aboveSun = Math.min(
        80,
        Math.max(44, window.innerHeight * 0.09)
      );
      const lowerOffset = Math.min(56, Math.max(38, window.innerHeight * 0.055));
      const target = restSunTop - aboveSun + lowerOffset;

      // Keep the title on screen and just clear of the sister pill.
      const minCenter = rect.height / 2 + 52;
      const nextLift = Math.max(
        0,
        Math.min(restCenter - target, restCenter - minCenter)
      );

      hero.style.setProperty('--about-lift', `${Math.round(nextLift)}px`);

      // Scale about the top edge just enough to keep the scene covering
      // the viewport as it rises. Solve the position directly so repeated
      // opens never accumulate the previous animation's target.
      const vh = Math.max(window.innerHeight, 1);
      const sceneScale = Math.min(
        1.7,
        1 + (nextLift + 12) / Math.max(1, vh - restSunCenter)
      );
      const sceneShift = Math.max(0, Math.min(
        nextLift + restSunCenter * (sceneScale - 1),
        (sceneScale - 1) * vh
      ));
      document.documentElement.style.setProperty(
        '--about-scene-shift',
        `${Math.round(sceneShift)}px`
      );
      document.documentElement.style.setProperty(
        '--about-scene-scale',
        sceneScale.toFixed(3)
      );
      // The Bio sits well below the lifted title, towards the
      // middle/lower part of the screen.
      const panelGap = Math.max(44, window.innerHeight * 0.08);
      hero.style.setProperty(
        '--about-panel-top',
        `${Math.round(restBottom - nextLift + panelGap)}px`
      );
    };

    let glowTimer = 0;
    const startGlow = () => {
      document.documentElement.classList.add('is-about-glow');
      window.clearTimeout(glowTimer);
      glowTimer = window.setTimeout(() => {
        document.documentElement.classList.remove('is-about-glow');
      }, 2200);
    };
    const stopGlow = () => {
      window.clearTimeout(glowTimer);
      document.documentElement.classList.remove('is-about-glow');
    };

    const setOpen = (open) => {
      // Measure and set the destination before changing state. Layout reads
      // after the class change can start a transition toward an old pose.
      if (open) placeAbout();
      hero.classList.toggle('is-about', open);

      if (open) {
        startGlow();
      } else {
        stopGlow();
      }

      toggle.setAttribute('aria-expanded', String(open));
      toggle.inert = open;
      panel.setAttribute('aria-hidden', String(!open));
      panel.inert = !open;

    };

    toggle.addEventListener('click', () => setOpen(true));
    const closeAbout = () => {
      if (!hero.classList.contains('is-about')) return;
      const restoreFocus = panel.contains(document.activeElement);
      setOpen(false);
      if (restoreFocus) toggle.focus({ preventScroll: true });
    };
    back?.addEventListener('click', closeAbout);
    document.addEventListener('requestaboutclose', () => {
      if (!hero.classList.contains('is-about')) return;
      // Hide the Bio before the mode switch moves the title back to center.
      panel.style.transition = 'none';
      closeAbout();
      void panel.offsetWidth;
      panel.style.removeProperty('transition');
    });

    window.addEventListener('resize', () => {
      if (hero.classList.contains('is-about') && document.documentElement.dataset.page === 'home') {
        placeAbout();
      }
    }, { passive: true });
    document.addEventListener('tennismodeexit', () => {
      if (hero.classList.contains('is-about') && document.documentElement.dataset.page === 'home') {
        placeAbout();
      }
    });
    document.addEventListener('sitepagechange', (event) => {
      if (event.detail === 'home' && hero.classList.contains('is-about')) {
        requestAnimationFrame(placeAbout);
      }
    });

    // Clicking Home (or the name in the bar) while already home
    // closes About again, so the hero can be restored.
    document
      .querySelectorAll('.side-nav__link[href="#home"], .status-bar__name')
      .forEach((link) => {
        link.addEventListener('click', () => {
          closeAbout();
        });
      });
  }

  // =======================================================
  // -------------------------------------------------------
  createPetals();
  setupPond();
  setupPrint();
  setupGallery();
  setupHobbyCards();
  setupSoundControls();
  setupSoundGate();
  setupPages();
  setupAboutPanel();
  setupWordPreviews();
  setupWordActions();
  setupLinkFallback();
  setupReveals();

  if (isReduced()) {
    applyStaticScene();
  } else {
    start();
  }
})();

// =========================================================
// Cinematic polish
// Card tilt and scroll-linked depth are kept in
// a separate additive module so the original interaction systems
// remain easy to reason about and easy to disable.
// =========================================================
(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(pointer: fine)');
  if (reduceMotion.matches || !finePointer.matches) return;

  const pointer = { x: innerWidth / 2, y: innerHeight / 2, frame: 0 };
  const cards = [...document.querySelectorAll('.card')];

  function flushPointer() {
    pointer.frame = 0;
    cards.forEach((card) => {
      if (!card.matches(':hover')) return;
      const rect = card.getBoundingClientRect();
      const dx = (pointer.x - (rect.left + rect.width / 2)) / rect.width;
      const dy = (pointer.y - (rect.top + rect.height / 2)) / rect.height;
      card.style.setProperty('--card-rotate-x', `${(dx * 2.4).toFixed(2)}deg`);
      card.style.setProperty('--card-rotate-y', `${(-dy * 2.4).toFixed(2)}deg`);
    });
  }

  addEventListener('pointermove', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (!pointer.frame) pointer.frame = requestAnimationFrame(flushPointer);
  }, { passive: true });

  cards.forEach((card) => card.addEventListener('mouseleave', () => {
    card.style.removeProperty('--card-rotate-x');
    card.style.removeProperty('--card-rotate-y');
  }));

  const sections = [...document.querySelectorAll('.page[data-reveal]')];
  sections.forEach((section) => {
    const children = section.querySelectorAll('.wrap > *, .card-grid > *, .hobby-card');
    children.forEach((child, index) => child.style.setProperty('--cinematic-delay', `${Math.min(index * 70, 350)}ms`));
  });
})();
