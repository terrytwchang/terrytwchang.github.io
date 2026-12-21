/* =========================================================
   Terry Chang - About Me

   1. Pond config (top of file): cell size, fish, speed, colours.
   2. UI: footer year, active side-nav link.
   3. Ambient motion: parallax, petals, ASCII koi canvas, splash.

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
  turnRate: 60,

  // Colours for the koi bodies/patches and the pond itself.
  colors: {
    body: '#8C877C',   // soft warm grey: the warm white pond shows through
    orange: '#D98A4E', // warm orange patches
    seal: '#C8453A',   // seal red patches
    grey: '#7D828C',   // grey patches
    ink: '#1F2430',    // ink patches
    water: '#DCEBF5',  // pale sky water
    jade: '#8FBFA8'    // jade ripples and wakes
  }
};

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

  if (sections.length > 0) {
    const setCurrent = (id) => {
      links.forEach((link) => {
        const isCurrent = id !== null && link.getAttribute('href') === `#${id}`;
        link.classList.toggle('is-active', isCurrent);

        if (isCurrent) {
          link.setAttribute('aria-current', 'true');
        } else {
          link.removeAttribute('aria-current');
        }
      });
    };

    // Scroll-spy: the last section whose top has passed the marker
    // wins. The bottom of the page forces the last section, because
    // a short final section can never reach the marker itself.
    let navFrame = 0;

    const updateCurrent = () => {
      navFrame = 0;

      const marker = window.innerHeight * 0.45;
      let currentId = null;

      for (const section of sections) {
        if (section.getBoundingClientRect().top <= marker) {
          currentId = section.id;
        }
      }

      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;

      if (atBottom) {
        currentId = sections[sections.length - 1].id;
      }

      setCurrent(currentId);
    };

    const queueUpdate = () => {
      if (!navFrame) {
        navFrame = requestAnimationFrame(updateCurrent);
      }
    };

    window.addEventListener('scroll', queueUpdate, { passive: true });
    window.addEventListener('resize', queueUpdate, { passive: true });
    updateCurrent();
  }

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
    water: { cx: 0, cy: 0, rx: 0, ry: 0 },
    fish: [],
    ripples: [],
    pointer: { x: -9999, y: -9999, active: false, timer: 0 },
    backdrop: null,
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

  // Water wash + sparse ASCII dot grid, drawn once per resize.
  function renderBackdrop() {
    const dpr = pond.dpr;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(pond.width * dpr));
    canvas.height = Math.max(1, Math.round(pond.height * dpr));

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { cx, cy, rx, ry } = pond.water;

    const wash = ctx.createRadialGradient(cx, cy, ry * 0.15, cx, cy, rx);
    wash.addColorStop(0, 'rgba(220, 235, 245, 0.42)');
    wash.addColorStop(1, 'rgba(220, 235, 245, 0.08)');

    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Jade rim.
    ctx.strokeStyle = 'rgba(143, 191, 168, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.92, ry * 0.9, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Sparse dot grid inside the water.
    for (let row = 0; row < pond.rows; row += 1) {
      for (let col = 0; col < pond.cols; col += 1) {
        if ((col + row) % 2 === 0) {
          continue;
        }

        const x = (col + 0.5) * pond.cell;
        const y = (row + 0.5) * pond.cell;
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const d = nx * nx + ny * ny;

        if (d > 0.92) {
          continue;
        }

        ctx.globalAlpha = 0.08 + 0.1 * (1 - d);
        ctx.drawImage(
          getTile('.', POND.colors.water),
          col * pond.cell,
          row * pond.cell,
          pond.cell,
          pond.cell
        );
      }
    }

    ctx.globalAlpha = 1;
    pond.backdrop = canvas;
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

    pond.water = {
      cx: rect.width / 2,
      cy: rect.height * 0.64,
      rx: rect.width * 0.46,
      ry: rect.height * 0.33
    };

    pond.tiles.clear();
    renderBackdrop();
    setupFish();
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
    const baseLength = Math.min(Math.max(pond.height * 0.6, 70), 160);

    pond.fish.length = 0;

    for (let i = 0; i < count; i += 1) {
      const size = 0.75 + Math.random() * 0.35;
      const length = baseLength * size;

      pond.fish.push({
        x: pond.water.cx + (Math.random() - 0.5) * pond.water.rx * 0.8,
        y: pond.water.cy + (Math.random() - 0.5) * pond.water.ry * 0.6,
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
      fish.angle + Math.sin(state.time * fish.wander + fish.phase) * 0.9;
    desiredX += Math.cos(wanderAngle) * 0.35;
    desiredY += Math.sin(wanderAngle) * 0.35;

    // Water edge.
    const nx = (fish.x - pond.water.cx) / pond.water.rx;
    const ny = (fish.y - pond.water.cy) / pond.water.ry;
    const rim = nx * nx + ny * ny;

    if (rim > 0.5) {
      const push = (rim - 0.5) * 6;
      desiredX -= nx * push;
      desiredY -= ny * push;

      // Slide along the rim instead of stalling head-on.
      let tx = -ny;
      let ty = nx;
      if (Math.cos(fish.angle) * tx + Math.sin(fish.angle) * ty < 0) {
        tx = -tx;
        ty = -ty;
      }
      desiredX += tx * push * 0.8;
      desiredY += ty * push * 0.8;
    }

    // Other koi.
    for (const other of pond.fish) {
      if (other === fish) {
        continue;
      }

      const dx = fish.x - other.x;
      const dy = fish.y - other.y;
      const range = (fish.length + other.length) * 0.55;
      const d2 = dx * dx + dy * dy;

      if (d2 > 0.01 && d2 < range * range) {
        const d = Math.sqrt(d2);
        const push = (1 - d / range) * 2.2;
        desiredX += (dx / d) * push;
        desiredY += (dy / d) * push;
      }
    }

    // Mouse / tap.
    if (pond.pointer.active) {
      const dx = fish.x - pond.pointer.x;
      const dy = fish.y - pond.pointer.y;
      const range = Math.max(70, fish.length * 1.1);
      const d2 = dx * dx + dy * dy;

      if (d2 > 0.01 && d2 < range * range) {
        const d = Math.sqrt(d2);
        const push = (1 - d / range) * 3.5;
        desiredX += (dx / d) * push;
        desiredY += (dy / d) * push;
      }
    }

    // Ease towards the desired heading, capped by the turn rate.
    const target = Math.atan2(desiredY, desiredX);

    // Smooth the target itself so competing forces cannot jitter it.
    const aimDelta =
      ((target - fish.aim + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    fish.aim += aimDelta * (1 - Math.exp(-dt * 3));

    let delta =
      ((fish.aim - fish.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const maxTurn = fish.turn * (Math.PI / 180) * dt;
    delta = Math.max(-maxTurn, Math.min(maxTurn, delta));
    fish.angle += delta;

    // The tail bends against the turn and the fish eases off a
    // little in tight turns. Both are smoothed, never stepped.
    const maxTurnRad = fish.turn * (Math.PI / 180);
    const bendTarget = Math.max(-1, Math.min(1, delta / dt / maxTurnRad));
    fish.bend += (bendTarget - fish.bend) * (1 - Math.exp(-dt * 3));

    const speedTarget = fish.speed * (1 - Math.abs(bendTarget) * 0.3);
    fish.currentSpeed +=
      (speedTarget - fish.currentSpeed) * (1 - Math.exp(-dt * 2.5));

    fish.x += Math.cos(fish.angle) * fish.currentSpeed * dt;
    fish.y += Math.sin(fish.angle) * fish.currentSpeed * dt;

    // Hard guard: the centre stays well inside the water ellipse.
    const gx = (fish.x - pond.water.cx) / (pond.water.rx * 0.78);
    const gy = (fish.y - pond.water.cy) / (pond.water.ry * 0.78);
    const g = Math.sqrt(gx * gx + gy * gy);

    if (g > 1) {
      fish.x = pond.water.cx + (gx / g) * pond.water.rx * 0.78;
      fish.y = pond.water.cy + (gy / g) * pond.water.ry * 0.78;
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

  function addRipple(x, y) {
    if (isReduced()) {
      return;
    }

    pond.ripples.push({
      x,
      y,
      age: 0,
      life: 1.4,
      max: Math.min(pond.width, pond.height) * 0.45
    });

    if (pond.ripples.length > 6) {
      pond.ripples.shift();
    }
  }

  function drawRipples(dt) {
    for (let i = pond.ripples.length - 1; i >= 0; i -= 1) {
      const ripple = pond.ripples[i];
      ripple.age += dt;

      const t = ripple.age / ripple.life;
      if (t >= 1) {
        pond.ripples.splice(i, 1);
        continue;
      }

      const radius = ripple.max * t;
      const alpha = (1 - t) * 0.55;
      const steps = Math.max(12, Math.floor(radius / pond.cell) * 7);
      const seen = new Set();

      for (let s = 0; s < steps; s += 1) {
        const a = (s / steps) * Math.PI * 2;
        const x = ripple.x + Math.cos(a) * radius;
        const y = ripple.y + Math.sin(a) * radius * 0.45; // pond perspective
        const col = Math.floor(x / pond.cell);
        const row = Math.floor(y / pond.cell);
        const key = row * pond.cols + col;

        if (seen.has(key)) {
          continue;
        }
        seen.add(key);

        const char = t < 0.4 ? '%' : t < 0.7 ? ':' : '.';
        drawCell(col, row, char, POND.colors.jade, alpha);
      }
    }
  }

  function drawPond(dt) {
    if (!pondCtx || !pond.ready) {
      return;
    }

    pondCtx.setTransform(pond.dpr, 0, 0, pond.dpr, 0, 0);
    pondCtx.clearRect(0, 0, pond.width, pond.height);

    if (pond.backdrop) {
      pondCtx.drawImage(pond.backdrop, 0, 0, pond.width, pond.height);
    }

    for (const fish of pond.fish) {
      steerFish(fish, dt);
      drawFish(fish);
    }

    drawRipples(dt);
  }

  function setupPond() {
    if (!pondCanvas || !pondCtx) {
      return;
    }

    resizePond();

    const onResize = debounce(resizePond, 120);
    window.addEventListener('resize', onResize, { passive: true });

    // Click / tap: an ASCII ripple ring + a short repulsion.
    pondCanvas.addEventListener(
      'pointerdown',
      (event) => {
        const rect = pondCanvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        addRipple(x, y);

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
  // Splash: once each time the pond scrolls out above the
  // viewport. It re-arms only after the pond is back in view.
  // -------------------------------------------------------
  let splashArmed = false;
  let splashTimer = 0;

  function playSplash() {
    if (!splashLayer || isReduced()) {
      return;
    }

    const small = window.matchMedia(MOBILE_QUERY).matches;
    const drops = small ? 12 : 20;
    const fragment = document.createDocumentFragment();
    const chars = ['.', ':', '%', 'o'];

    // A faint wave line along the top edge.
    const edge = document.createElement('span');
    edge.className = 'splash__edge';
    edge.textContent = '~'.repeat(small ? 36 : 72);
    fragment.appendChild(edge);

    for (let i = 0; i < drops; i += 1) {
      const drop = document.createElement('span');
      drop.className = 'splash__drop';
      drop.textContent = chars[i % chars.length];
      drop.style.setProperty('--x', `${Math.random() * 100}%`);
      drop.style.setProperty('--size', `${9 + Math.random() * 9}px`);
      drop.style.setProperty('--delay', `${Math.random() * 0.18}s`);
      drop.style.setProperty('--dx', `${(Math.random() - 0.5) * 42}px`);
      fragment.appendChild(drop);
    }

    for (let i = 0; i < 5; i += 1) {
      const ripple = document.createElement('span');
      ripple.className = 'splash__ripple';
      ripple.textContent = '~'.repeat(2 + i);
      ripple.style.setProperty('--x', `${8 + Math.random() * 84}%`);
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

  // Called on scroll and at start-up. No observer needed: the
  // pond's position decides when the splash is due.
  function checkPondSplash() {
    if (!pondCanvas) {
      return;
    }

    const rect = pondCanvas.getBoundingClientRect();
    const inView = rect.bottom > 0 && rect.top < window.innerHeight;

    if (inView) {
      splashArmed = true; // reset only while the pond is visible
    } else if (splashArmed && rect.bottom <= 0) {
      // Pond is fully above the viewport: scrolled down past it.
      splashArmed = false;
      playSplash();
    }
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
      checkPondSplash();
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
  checkPondSplash();

  if (isReduced()) {
    applyStaticScene();
  } else {
    start();
  }
})();
