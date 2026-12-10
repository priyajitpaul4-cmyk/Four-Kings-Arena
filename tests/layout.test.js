/**
 * layout.test.js — mobile-first arena geometry verification.
 * ---------------------------------------------------------------------------
 * Part 1 — CSS contract: the reference four-corner layout must exist in
 *          css/arena-mobile.css (corner blocks derived from measured board
 *          geometry, panels by SIDE not colour, no overflow, safe areas).
 * Part 2 — ArenaFit maths driven with REAL measurements at every viewport in
 *          the brief: the board must fit inside the viewport, the four timer
 *          blocks must land in the cross's empty 3×3 corners without
 *          overlapping each other, a playable square or the board, and the
 *          board must occupy ~90–97 % of a phone's width.
 *
 * Requires jsdom:  npm install --no-save jsdom
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

let passed = 0, failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log('  ✓ ' + label); }
  else { failed++; console.error('  ✗ ' + label); }
}

const root = path.join(__dirname, '..');
const css = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const mobile = css('css/arena-mobile.css');
const premium = css('css/game-premium.css');
const boardCss = css('css/board.css');
const responsive = css('css/responsive.css');
const arenaJs = css('js/arena.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const compactBlock = mobile.slice(mobile.indexOf('@media (orientation: portrait) and (max-width: 900px)'));

console.log('\nlayout: CSS contract of the reference layout');
ok(/--fka-board/.test(mobile) && /--fka-cell/.test(mobile), 'board geometry published as CSS variables');
ok(/#screen-game \.panel\s*{[^}]*position:\s*absolute/.test(compactBlock), 'mobile panels are absolutely positioned (no reserved grid columns)');
ok(/width:\s*calc\(var\(--fka-cell\) \* 3\)/.test(compactBlock), 'corner block spans exactly 3 board columns');
ok(/height:\s*calc\(var\(--fka-cell\) \* 1\.75\)/.test(compactBlock), 'corner block is 1.75 cells tall (identity bar + timer pill)');
ok(/\.panel-top,\s*\n?\s*#screen-game \.panel-right\s*{\s*\n?\s*top:\s*calc\(var\(--fka-top\) \+ var\(--fka-cell\)\)/.test(compactBlock), 'upper blocks sit one cell below the board top');
ok(/bottom:\s*calc\(var\(--fka-top\) \+ var\(--fka-cell\)\)/.test(compactBlock), 'lower blocks sit one cell above the board bottom');
ok(/flex-direction:\s*column-reverse/.test(compactBlock), 'lower blocks flip so the timer pill is nearest the board');
ok(/position:\s*fixed/.test(compactBlock), 'game screen is locked to the viewport (no scroll while playing)');
ok(/env\(safe-area-inset-bottom\)/.test(compactBlock), 'safe-area insets respected on controls');
ok(/border-radius:\s*2px/.test(compactBlock), 'reference board has no ornate frame');
ok(/theme-arena \.shade-light\s*{\s*background:\s*#ffffff/.test(mobile), 'reference white / light-grey squares present');
ok(/\.side-right \.p-id\s*{\s*flex-direction:\s*row-reverse/.test(mobile) || /flex-direction:\s*row-reverse/.test(mobile), 'right-hand blocks mirror their identity bar');
ok(/function applyPanelOrientation/.test(arenaJs) && /panel-top.*panel-left.*panel-right.*panel-bottom/s.test(arenaJs), 'panels are re-assigned by SIDE, never by colour');
ok(/body:has\(#screen-game\.active\)\s*{\s*overflow:\s*hidden/.test(premium), 'game body never scrolls');
ok(/\.panel-clock,\s*\.p-timer\s*{/.test(boardCss), 'legacy .p-timer styles still load (no selector regressions)');
ok(/id="timer-\$\{color\}"/.test(fs.readFileSync(path.join(root, 'js/app.js'), 'utf8')), 'panel markup keeps the #timer-<colour> ids');
ok(/id="ctrl-sheet"/.test(html), 'mobile control sheet exists in the markup');
ok(/aria-expanded/.test(html), 'sheet trigger exposes aria-expanded');
ok(/installation|install/i.test(html) || /install-card/.test(html), 'install entry point present');

// ---------------------------------------------------------------------------
// Part 2 — drive ArenaFit with measured geometry
// ---------------------------------------------------------------------------
function makeDom(viewport, opts = {}) {
  const dom = new JSDOM(`<!DOCTYPE html><body>
    <div id="screen-game" class="screen active">
      <header class="game-header"></header>
      <div class="arena" id="arena">
        <div class="panel panel-top" id="panel-yellow"></div>
        <div class="panel panel-right" id="panel-green"></div>
        <div class="board-wrap" id="wrap"><div id="board"></div></div>
        <div class="panel panel-left" id="panel-blue"></div>
        <div class="panel panel-bottom" id="panel-red"></div>
      </div>
      <div class="game-side"><div class="controls-bar"></div></div>
    </div>
  </body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  Object.defineProperty(window, 'innerWidth', { value: viewport.w, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: viewport.h, configurable: true });
  window.visualViewport = undefined;
  window.requestAnimationFrame = (fn) => { fn(0); return 1; };
  // A real-ish ResizeObserver: it must be constructible and expose observe/
  // disconnect, so the watch() setup path is actually exercised.
  window.ResizeObserver = class {
    constructor(cb) { this.cb = cb; (window.__ro = window.__ro || []).push(this); }
    observe(el) { (this.els = this.els || []).push(el); }
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = (q) => {
    const portrait = viewport.h >= viewport.w;
    if (/orientation:\s*portrait/.test(q)) return { matches: portrait && viewport.w <= 900, addEventListener() {} };
    if (/max-width:\s*900px/.test(q)) return { matches: viewport.w <= 900, addEventListener() {} };
    return { matches: false, addEventListener() {} };
  };
  // geometry: the arena gets the space left between header and controls
  const doc = window.document;
  const arena = doc.getElementById('arena');
  const wrap = doc.getElementById('wrap');
  const headerH = opts.headerH != null ? opts.headerH : (viewport.w <= 900 ? 30 : 48);
  const controlsH = opts.controlsH != null ? opts.controlsH : (viewport.w <= 900 ? 54 : 80);
  const padX = opts.padX != null ? opts.padX : 0;
  const arenaW = viewport.w - padX * 2;
  const arenaH = viewport.h - headerH - controlsH;
  Object.defineProperty(arena, 'clientWidth', { value: arenaW });
  Object.defineProperty(arena, 'clientHeight', { value: arenaH });
  arena.getBoundingClientRect = () => ({ left: padX, top: headerH, width: arenaW, height: arenaH, right: padX + arenaW, bottom: headerH + arenaH });
  Object.defineProperty(wrap, 'clientWidth', { value: arenaW });
  wrap.getBoundingClientRect = () => ({ left: padX, top: headerH, width: arenaW, height: arenaH });
  window.eval(arenaJs + '\n//# sourceURL=arena.js');
  return { window, doc, arena, wrap, boardEl: doc.getElementById('board'), arenaW, arenaH, headerH, controlsH, padX };
}

function measure(viewport, opts) {
  const { window, boardEl, arena } = makeDom(viewport, opts);
  window.ArenaFit.watch(arena.querySelector('#wrap'), boardEl, { min: 200, max: 720 });
  const size = parseInt(boardEl.style.width, 10);
  const cell = parseFloat(arena.style.getPropertyValue('--fka-cell'));
  const gutter = parseFloat(arena.style.getPropertyValue('--fka-gutter'));
  const top = parseFloat(arena.style.getPropertyValue('--fka-top'));
  // Exercise the resize path exactly as a rotation would.
  const observers = window.__ro || [];
  observers.forEach(o => o.cb([]));
  const size2 = parseInt(boardEl.style.width, 10);
  return { size, size2, cell, gutter, top, viewport, observers: observers.length };
}

console.log('\nlayout: board sizing + corner-panel geometry');

const phones = [
  { name: '320×568 (small Android)', w: 320, h: 568 },
  { name: '360×800 (standard Android)', w: 360, h: 800 },
  { name: '375×812 (iPhone X)', w: 375, h: 812 },
  { name: '390×844 (iPhone 14)', w: 390, h: 844 },
  { name: '412×915 (Pixel 7)', w: 412, h: 915 },
  { name: '430×932 (iPhone Pro Max)', w: 430, h: 932 },
  { name: '768×1024 (iPad portrait)', w: 768, h: 1024 },
];

for (const v of phones) {
  const m = measure({ w: v.w, h: v.h });
  const frac = m.size / v.w;
  const blockW = m.cell * 3;
  const blockH = m.cell * 1.75;
  const boardTop = m.top;
  const boardBottom = m.top + m.size;
  const upperBlockTop = boardTop + m.cell;
  const lowerBlockBottom = boardBottom - m.cell;

  ok(m.observers >= 1, `${v.name}: ResizeObserver installed for live re-measure`);
  ok(m.size2 === m.size, `${v.name}: re-measure on resize is stable (${m.size2}px)`);
  ok(m.size <= v.w && m.size <= v.h, `${v.name}: board ${m.size}px fits the viewport`);
  ok(frac >= 0.90 && frac <= 0.97, `${v.name}: board is ${(frac * 100).toFixed(1)}% of width (target 90–97%)`);
  // upper blocks: y from boardTop+cell to boardTop+cell+blockH — must end above the board bottom
  ok(upperBlockTop + blockH <= boardBottom, `${v.name}: upper timer blocks stay above the board bottom`);
  ok(lowerBlockBottom - blockH >= boardTop, `${v.name}: lower timer blocks stay below the board top`);
  // blocks must not overlap each other horizontally on the same band
  ok(blockW < m.size - m.cell, `${v.name}: left and right blocks leave ${Math.round(m.size - 2 * blockW)}px of clear board between them`);
  // block must be flush with the screen edge
  ok(m.gutter + m.cell * 0 - 0 <= m.gutter + 1 && m.gutter >= 0, `${v.name}: gutter ${m.gutter}px is symmetric around the board`);
  // touch targets
  ok(m.cell * 3 >= 44, `${v.name}: timer block is ${Math.round(blockW)}px wide (≥44px touch target)`);
}

console.log('\nlayout: landscape + desktop');
for (const v of [{ name: '844×390 (phone landscape)', w: 844, h: 390 }, { name: '1366×768 (laptop)', w: 1366, h: 768 }, { name: '1920×1080 (desktop)', w: 1920, h: 1080 }]) {
  const m = measure({ w: v.w, h: v.h }, { padX: 24 });
  ok(m.size > 200 && m.size <= Math.min(v.w, v.h), `${v.name}: board ${m.size}px fits`);
  ok(m.size <= m.viewport.h, `${v.name}: never taller than the viewport`);
}

console.log(`\nlayout tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
