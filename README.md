# My Website

A one-page "About Me" site for Terry Chang, meant to be hosted on
GitHub Pages. Plain HTML, CSS and JavaScript - no frameworks, no build
step, relative paths only.

## Files

```
My Website/
├── index.html      # Page structure, inline SVG landscape, ASCII koi canvas
├── css/style.css   # Design tokens, glass effect, layout and CSS motion
├── js/script.js    # POND config, ASCII koi engine, side-nav + ambient motion
└── README.md       # This file
```

## Preview

The simplest way is to open `index.html` in a browser.

For a local server (closer to how GitHub Pages behaves):

```sh
cd "My Website"
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Editing placeholders

- **Tagline** - `index.html`, `.hero__tagline`
- **About text** - the two paragraphs inside `.about-card`
- **Hobbies** - the three cards in `.card-grid` (titles and text)
- **Contact** - the single glass card in `#contact`

## Style notes

- Palette and shared tokens live at the top of `css/style.css`:
  warm white `#FAF8F3`, ink `#1F2430`, pale sky `#DCEBF5`,
  jade `#8FBFA8`, seal red `#C8453A`, tennis lime `#CDE64C`,
  plus spacing, radii, shadows, blur and easing variables.
- The glass effect uses `backdrop-filter` (with the `-webkit-`
  prefix). Browsers without support get a near-solid fallback.
- The background is an inline SVG - no external images.

## Motion

Ambient, endless and calm. Everything animates transform/opacity only.

CSS (`css/style.css`):

- **Mountain drift** - `--drift-far-duration` / `--drift-mid-duration` /
  `--drift-near-duration` (80s / 60s / 45s) control speed, and
  `--drift-far-amount` / `--drift-mid-amount` / `--drift-near-amount`
  (14px / 12px / 10px) control travel.
- **Mist drift** - `--mist-duration` (110s) for one full seamless loop.
- **Sun breathing** - `--sun-breathe-duration` (9s); the glow scales
  0.96 -> 1.06 and fades 0.6 -> 1.
- **Glass shine** - `--shine-duration` (14s) per sweep; per-card
  `animation-delay` values stagger the cards.
- **Hero entrance** - name rises in 0.9s, seal stamps in 0.55s.

JavaScript (`js/script.js`):

- **Parallax** - `PARALLAX.mouseX` (16), `PARALLAX.mouseY` (10) and
  `PARALLAX.scroll` (0.035) are multiplied by each layer's
  `data-parallax` depth (0.25 / 0.5 / 0.85); `PARALLAX.smoothing` (6)
  interpolates towards the target so it never steps.
- **Petals** - `PETALS_DESKTOP` (10) and `PETALS_MOBILE` (5) set the
  count; each petal randomises its own size, fall speed and sway.
- **ASCII koi pond** - the `POND` object at the top of `js/script.js`
  holds the cell size (12px, 15px on phones), fish count (5, 4 on
  phones), base speed (24px/s), turn rate (60 deg/s) and colours.
  Each fish is a waving spine with a tapered body, fins and a flowing
  tail, steered by wander, edge, separation and pointer forces, then
  rasterised onto a character grid with pre-rendered tiles.
- **Pond interaction** - koi drift away from the mouse or a tap, and
  clicking the pond adds an ASCII ripple ring.
- **Splash** - played once each time the pond leaves the screen
  upwards, and re-armed only when it is back in view; the droplet and
  ripple counts live in `playSplash()`.

### Navigation

The vertical rail on the right shows a short bar and label per section.
The active link (longer, seal-red bar) follows the scroll position. On
hover or keyboard focus it expands into the glass panel; on phones the
labels are visually hidden (still read by screen readers), tap targets
stay 44px, and the page reserves space so the rail never covers content.

One `requestAnimationFrame` loop drives the JS motion. It stops when
the tab is hidden, and `html.is-paused` pauses the CSS animations.
With `prefers-reduced-motion: reduce`, the scene is still and complete:
no loop runs, petals are placed statically, the pond paints one still
frame, and the splash never plays.

## Deployment

Once this is pushed to GitHub, enable GitHub Pages for the repository
(Settings -> Pages -> Deploy from a branch -> `main` / root).
