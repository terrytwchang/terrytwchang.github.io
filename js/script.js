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

  // Parallax amounts. depth comes from data-parallax in the HTML.
  // smoothing = exponential follow rate (higher is snappier).
  const PARALLAX = {
    mouseX: 16,    // px at depth 1 for a full left/right pointer move
    mouseY: 10,    // px at depth 1 for a full up/down pointer move
    scroll: 0.035, // px at depth 1 per scrolled pixel
    smoothing: 6
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReduced = () => reduceMotion.matches;

  const petalsLayer = document.querySelector('.petals');
  const pondCanvas = document.querySelector('.koi-pond');
  const pondCtx = pondCanvas ? pondCanvas.getContext('2d') : null;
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

  // =======================================================
  // Pages - one section at a time, with a zoom transition
  // =======================================================
  const PAGE_TRANSITION_MS = 950;

  const pagesRoot = document.querySelector('.pages');
  const pageNodes = pagesRoot
    ? Array.from(pagesRoot.querySelectorAll('.page'))
    : [];
  const sceneLayer = document.querySelector('.scene');
  const navLinks = Array.from(
    document.querySelectorAll('.side-nav__link[href^="#"]')
  );
  const pageScroll = new Map();

  let currentPage = null;
  let pageTimer = 0;
  let queuedPage = null;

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
  function showPage(id, push) {
    const next = pageById(id) || pageById('home');

    if (!next) {
      return;
    }

    // Clicking the page you are on returns it to the top.
    if (next === currentPage) {
      next.scrollTo({
        top: 0,
        behavior: isReduced() ? 'auto' : 'smooth'
      });
      return;
    }

    // If a transition is still running, switch as soon as it ends
    // (this matters when the visitor uses back/forward quickly).
    if (pageTimer) {
      queuedPage = id;
      return;
    }

    const previous = currentPage;
    const reduced = isReduced();

    if (push) {
      try {
        window.history.pushState({ page: id }, '', `#${id}`);
      } catch (error) {
        // Some file:// previews refuse history updates; switching still works.
      }
    }

    setActiveNav(id === 'home' ? null : id);
    updateDocumentTitle(next);

    next.hidden = false;
    next.setAttribute('aria-hidden', 'false');
    next.inert = false;
    next.scrollTop = pageScroll.get(next.id) || 0;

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
      return;
    }

    // Carousel direction: moving to a later page travels left,
    // moving back travels right.
    const fromIndex = previous ? pageNodes.indexOf(previous) : -1;
    const toIndex = pageNodes.indexOf(next);
    const isForward =
      fromIndex === -1 || toIndex === -1 ? true : toIndex > fromIndex;

    document.documentElement.classList.toggle('is-forward', isForward);
    document.documentElement.classList.toggle('is-backward', !isForward);
    document.documentElement.classList.add('is-switching');

    if (sceneLayer) {
      sceneLayer.classList.add('is-active');
    }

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

      if (sceneLayer) {
        sceneLayer.classList.remove('is-active');
      }

      document.documentElement.classList.remove('is-switching');
      document.documentElement.classList.remove('is-forward', 'is-backward');
      pageTimer = 0;
      next.focus({ preventScroll: true });

      if (queuedPage) {
        const queued = queuedPage;
        queuedPage = null;
        showPage(queued, false);
      }
    }, PAGE_TRANSITION_MS);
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
    setActiveNav(initialId === 'home' ? null : initialId);
    updateDocumentTitle(currentPage);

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

    window.addEventListener('popstate', () => {
      showPage(pageIdFromHash(), false);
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

    if (sizeChanged || pond.fish.length === 0) {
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

    // Skip canvas work entirely while the pond is offscreen.
    if (pond.visible) {
      drawPond(dt);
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
      // Mouse parallax (skip on touch).
      if (!event.pointerType || event.pointerType === 'mouse') {
        state.pointerX = (event.clientX / window.innerWidth - 0.5) * 2;
        state.pointerY = (event.clientY / window.innerHeight - 0.5) * 2;
      }

      // Pointer inside the pond pushes the koi away.
      if (pondCanvas) {
        const rect = pondCanvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;

        pond.pointer.active = inside;
        if (inside) {
          pond.pointer.x = x;
          pond.pointer.y = y;
        }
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
  // Init
  // -------------------------------------------------------
  createPetals();
  setupPond();
  setupPages();
  setupReveals();

  if (isReduced()) {
    applyStaticScene();
  } else {
    start();
  }
})();
