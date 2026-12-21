/* =========================================================
   Terry Chang - About Me

   1. UI: footer year, active side-nav link.
   2. Ambient motion: parallax, petals, koi, pond splash.

   Rules followed by the motion code:
     - one requestAnimationFrame loop for all JS motion
     - only transform (and opacity via CSS) is animated
     - dt is clamped and the loop stops while the tab is hidden
     - prefers-reduced-motion gets a still, complete scene
   ========================================================= */
(() => {
  'use strict';

  // -------------------------------------------------------
  // Footer year
  // -------------------------------------------------------
  const year = document.querySelector('[data-year]');
  if (year) {
    year.textContent = new Date().getFullYear();
  }

  // -------------------------------------------------------
  // Highlight the side-nav link for the section in view
  // -------------------------------------------------------
  const links = Array.from(document.querySelectorAll('.side-nav__link[href^="#"]'));
  const sections = links
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  if ('IntersectionObserver' in window && sections.length > 0) {
    const setCurrent = (id) => {
      links.forEach((link) => {
        const isCurrent = link.getAttribute('href') === `#${id}`;
        link.classList.toggle('is-active', isCurrent);

        if (isCurrent) {
          link.setAttribute('aria-current', 'true');
        } else {
          link.removeAttribute('aria-current');
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setCurrent(entry.target.id);
          }
        });
      },
      { rootMargin: '-45% 0px -45% 0px' }
    );

    sections.forEach((section) => observer.observe(section));
  }

  // =======================================================
  // Ambient motion
  // =======================================================

  // Tunables -----------------------------------------------
  // Petal count: fewer on phones.
  const PETALS_DESKTOP = 10;
  const PETALS_MOBILE = 5;
  const MOBILE_QUERY = '(max-width: 47.99rem)';

  // Parallax amounts. depth comes from data-parallax in the HTML.
  // smoothing = exponential follow rate (higher is snappier).
  const PARALLAX = {
    mouseX: 16,    // px at depth 1 for a full left/right pointer move
    mouseY: 10,    // px at depth 1 for a full up/down pointer move
    scroll: 0.035, // px at depth 1 per scrolled pixel
    smoothing: 6
  };

  // Koi paths are "stadium" loops (two straights + two semicircles)
  // mapped onto the visible pond area on resize. A stadium is the
  // roundest closed shape that fits a shallow pond: its turn radius
  // is the pond height, never a hairpin.
  //   ny       = lane position, 0..1 of the play area
  //   length   = straight-run length, 0..1 of the available half-width
  //   speed    = viewBox units per second
  //   phase    = starting distance along the loop
  const KOI_PATHS = [
    { ny: 0.45, length: 0.95, speed: 16, direction: 1, phase: 0, size: 0.85, wave: 2.1 },
    { ny: 0.62, length: 0.75, speed: 13, direction: -1, phase: 90, size: 1.0, wave: 1.8 },
    { ny: 0.40, length: 0.55, speed: 10, direction: 1, phase: 40, size: 0.7, wave: 2.4 }
  ];

  const POND_VIEWBOX = { width: 1200, height: 220 };
  const POND_BODY_MARGIN = 54; // half a fish body, in viewBox units
  const TURN_EASING = 5;       // higher = snappier heading changes

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReduced = () => reduceMotion.matches;

  const petalsLayer = document.querySelector('.petals');
  const koiNodes = Array.from(document.querySelectorAll('.koi'));
  const pondSvg = document.querySelector('.koi-pond');
  const splashLayer = document.querySelector('.splash');
  const parallaxLayers = Array.from(
    document.querySelectorAll('.ink-scape__parallax')
  ).map((el) => ({
    el,
    depth: parseFloat(el.dataset.parallax) || 0.3,
    x: 0,
    y: 0
  }));

  const state = {
    scrollY: window.scrollY || 0,
    pointerX: 0,
    pointerY: 0,
    time: 0,
    rafId: null,
    lastTime: 0
  };

  const petals = [];
  const kois = [];

  // -------------------------------------------------------
  // Petals
  // -------------------------------------------------------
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

      const petal = {
        el,
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        size: 6 + Math.random() * 9,          // px
        speed: 18 + Math.random() * 26,       // px per second
        sway: 12 + Math.random() * 26,        // px
        swaySpeed: 0.4 + Math.random() * 0.8, // radians per second
        phase: Math.random() * Math.PI * 2,
        rotation: Math.random() * 360,
        spin: (Math.random() - 0.5) * 60      // degrees per second
      };

      el.style.width = `${petal.size.toFixed(1)}px`;
      el.style.height = `${(petal.size * 0.8).toFixed(1)}px`;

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
      }

      const x =
        petal.x + Math.sin(state.time * petal.swaySpeed + petal.phase) * petal.sway;
      petal.rotation += petal.spin * dt;

      petal.el.style.transform =
        `translate3d(${x.toFixed(1)}px, ${petal.y.toFixed(1)}px, 0) ` +
        `rotate(${petal.rotation.toFixed(1)}deg)`;
    }
  }

  // -------------------------------------------------------
  // Koi
  // -------------------------------------------------------

  // The visible part of the SVG depends on its rendered size
  // because of preserveAspectRatio="xMidYMax slice".
  function pondVisibleRect() {
    if (!pondSvg) {
      return { x: 0, y: 0, width: POND_VIEWBOX.width, height: POND_VIEWBOX.height };
    }

    const width = pondSvg.clientWidth || POND_VIEWBOX.width;
    const height = pondSvg.clientHeight || POND_VIEWBOX.height;
    const scale = Math.max(width / POND_VIEWBOX.width, height / POND_VIEWBOX.height);
    const visibleWidth = width / scale;
    const visibleHeight = height / scale;

    return {
      x: (POND_VIEWBOX.width - visibleWidth) / 2, // xMid
      y: POND_VIEWBOX.height - visibleHeight,     // yMax
      width: visibleWidth,
      height: visibleHeight
    };
  }

  // Map each path onto the visible water rectangle on every resize.
  function layoutKoi() {
    if (!pondSvg || kois.length === 0) {
      return;
    }

    const visible = pondVisibleRect();
    // Water ellipse: cx 600 cy 178 rx 540 ry 76, clipped by the SVG.
    const water = { left: 60, right: 1140, top: 102, bottom: POND_VIEWBOX.height };

    const left = Math.max(visible.x, water.left) + POND_BODY_MARGIN;
    const right = Math.min(visible.x + visible.width, water.right) - POND_BODY_MARGIN;
    const top = Math.max(visible.y, water.top) + 16;
    const bottom = Math.min(visible.y + visible.height, water.bottom) - 16;

    const width = Math.max(right - left, 60);
    const height = Math.max(bottom - top, 24);

    kois.forEach((koi) => {
      koi.cx = (left + right) / 2;
      koi.cy = top + height * koi.ny;
      // Turn radius = distance to the nearest lane edge.
      koi.r = Math.max(
        Math.min(koi.cy - top, bottom - koi.cy) - 12,
        10
      );
      // Leave room for the body at the ends of the loop.
      koi.half = Math.max(width / 2 - koi.r - 60, 20) * koi.length;
    });
  }

  function setupKoi() {
    koiNodes.forEach((el, index) => {
      const config = KOI_PATHS[index % KOI_PATHS.length];
      kois.push({
        el,
        tail: el.querySelector('.koi__tail'),
        ...config,
        s: config.phase,
        angle: null,
        cx: 0,
        cy: 0,
        r: 0,
        half: 0
      });
    });

    layoutKoi();
    kois.forEach((koi) => {
      koi.angle = stadiumPose(koi, koi.s).angle;
    });
  }

  // Constant-speed position + tangent on the stadium loop.
  // No cusps: the straight runs meet the semicircles tangentially.
  function stadiumPose(koi, distance) {
    const straight = koi.half * 2;
    const arc = Math.PI * koi.r;
    const total = straight * 2 + arc * 2;
    let d = ((distance % total) + total) % total;

    let x;
    let y;
    let dx;
    let dy;

    if (d < straight) {
      // Top straight, left to right.
      x = -koi.half + d;
      y = -koi.r;
      dx = 1;
      dy = 0;
    } else if ((d -= straight) < arc) {
      // Right semicircle.
      const theta = -Math.PI / 2 + d / koi.r;
      x = koi.half + Math.cos(theta) * koi.r;
      y = Math.sin(theta) * koi.r;
      dx = -Math.sin(theta);
      dy = Math.cos(theta);
    } else if ((d -= arc) < straight) {
      // Bottom straight, right to left.
      x = koi.half - d;
      y = koi.r;
      dx = -1;
      dy = 0;
    } else {
      // Left semicircle.
      d -= straight;
      const theta = Math.PI / 2 + d / koi.r;
      x = -koi.half + Math.cos(theta) * koi.r;
      y = Math.sin(theta) * koi.r;
      dx = -Math.sin(theta);
      dy = Math.cos(theta);
    }

    if (koi.direction < 0) {
      dx = -dx;
      dy = -dy;
    }

    return {
      x: koi.cx + x,
      y: koi.cy + y,
      angle: Math.atan2(dy, dx) * (180 / Math.PI)
    };
  }

  function updateKoi(dt) {
    for (const koi of kois) {
      koi.s += koi.speed * dt;
      const pose = stadiumPose(koi, koi.s);

      // Ease the heading along the shortest angle, frame-rate
      // independently, so turns never snap or flip.
      const delta = ((pose.angle - koi.angle + 540) % 360) - 180;
      koi.angle += delta * (1 - Math.exp(-dt * TURN_EASING));

      // Gentle body wave; the tail uses the same beat, but lags.
      const beat = state.time * koi.wave + koi.phase;
      const body = Math.sin(beat) * 2;
      const tail = Math.sin(beat - 1.1) * 9;

      koi.el.style.transform =
        `translate(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px) ` +
        `rotate(${(koi.angle + body).toFixed(1)}deg) scale(${koi.size})`;

      if (koi.tail) {
        koi.tail.style.transform = `rotate(${tail.toFixed(1)}deg)`;
      }
    }
  }

  // -------------------------------------------------------
  // Mountain parallax (scroll + mouse)
  // Interpolated towards the target so pointer and scroll
  // input never translates into visible steps.
  // -------------------------------------------------------
  function updateParallax(dt) {
    const scroll = Math.min(state.scrollY, 1400);
    const ease = 1 - Math.exp(-dt * PARALLAX.smoothing);

    for (const layer of parallaxLayers) {
      const targetX = state.pointerX * PARALLAX.mouseX * layer.depth;
      const targetY =
        state.pointerY * PARALLAX.mouseY * layer.depth +
        scroll * PARALLAX.scroll * layer.depth;

      layer.x += (targetX - layer.x) * ease;
      layer.y += (targetY - layer.y) * ease;

      layer.el.style.transform =
        `translate3d(${layer.x.toFixed(1)}px, ${layer.y.toFixed(1)}px, 0)`;
    }
  }

  // -------------------------------------------------------
  // Splash: once each time the pond leaves the screen upwards.
  // It only re-arms after the pond is back in view.
  // -------------------------------------------------------
  let splashReady = false;
  let splashTimer = 0;

  function playSplash() {
    if (!splashLayer || isReduced()) {
      return;
    }

    const droplets = window.matchMedia(MOBILE_QUERY).matches ? 10 : 16;
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < droplets; i += 1) {
      const drop = document.createElement('span');
      drop.className = 'splash__drop';
      drop.style.setProperty('--x', `${Math.random() * 100}%`);
      drop.style.setProperty('--size', `${4 + Math.random() * 6}px`);
      drop.style.setProperty('--delay', `${Math.random() * 0.18}s`);
      drop.style.setProperty('--dx', `${(Math.random() - 0.5) * 36}px`);
      fragment.appendChild(drop);
    }

    for (let i = 0; i < 4; i += 1) {
      const ripple = document.createElement('span');
      ripple.className = 'splash__ripple';
      ripple.style.setProperty('--x', `${10 + Math.random() * 80}%`);
      ripple.style.setProperty('--delay', `${Math.random() * 0.2}s`);
      fragment.appendChild(ripple);
    }

    splashLayer.replaceChildren(fragment);

    // Clear the nodes once the ~1s animations are over.
    window.clearTimeout(splashTimer);
    splashTimer = window.setTimeout(() => {
      splashLayer.replaceChildren();
    }, 1500);
  }

  function setupSplash() {
    if (!pondSvg || !('IntersectionObserver' in window)) {
      return;
    }

    const pondObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            // Re-arm only once the pond is back in view.
            splashReady = true;
          } else if (splashReady && entry.boundingClientRect.top < 0) {
            // Pond left the screen above: the visitor scrolled down.
            splashReady = false;
            playSplash();
          }
        }
      },
      { threshold: 0.01 }
    );

    pondObserver.observe(pondSvg);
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

    kois.forEach((koi) => {
      const pose = stadiumPose(koi, koi.s);
      koi.angle = pose.angle;
      koi.el.style.transform =
        `translate(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px) ` +
        `rotate(${pose.angle.toFixed(1)}deg) scale(${koi.size})`;

      if (koi.tail) {
        koi.tail.style.transform = 'rotate(0deg)';
      }
    });

    parallaxLayers.forEach((layer) => {
      layer.x = 0;
      layer.y = 0;
      layer.el.style.transform = '';
    });
  }

  // -------------------------------------------------------
  // One loop for everything
  // -------------------------------------------------------
  function tick(now) {
    if (document.hidden || isReduced()) {
      state.rafId = null;
      return;
    }

    if (!state.lastTime) {
      state.lastTime = now;
    }

    // Clamp dt: returning from a hidden tab cannot jump the scene.
    const dt = Math.min((now - state.lastTime) / 1000, 0.05);
    state.lastTime = now;
    state.time += dt;

    updateParallax(dt);
    updatePetals(dt);
    updateKoi(dt);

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
  window.addEventListener(
    'scroll',
    () => {
      state.scrollY = window.scrollY;
    },
    { passive: true }
  );

  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType && event.pointerType !== 'mouse') {
        return; // no mouse parallax on touch
      }
      state.pointerX = (event.clientX / window.innerWidth - 0.5) * 2;
      state.pointerY = (event.clientY / window.innerHeight - 0.5) * 2;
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

      layoutKoi();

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
  // Init
  // -------------------------------------------------------
  createPetals();
  setupKoi();
  setupSplash();

  if (isReduced()) {
    applyStaticScene();
  } else {
    start();
  }
})();
