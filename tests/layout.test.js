/**
 * layout.test.js — mobile board sizing + responsive layout verification.
 * ---------------------------------------------------------------------------
 * Part 1 checks the CSS structure (overlay panels in the cross's void
 * corners, full-width board column, all controls reachable, safe areas,
 * no floating bottom banner).
 * Part 2 drives ArenaFit's sizing math with mocked measurements at the
 * required viewports (360 / 390 / 430 portrait plus landscape) and asserts
 * the board lands at ~90% of screen width, fully inside the viewport, with
 * no horizontal overflow. Desktop sizing must remain unchanged.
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
const premium = fs.readFileSync(path.join(root, 'css/game-premium.css'), 'utf8');
const responsive = fs.readFileSync(path.join(root, 'css/responsive.css'), 'utf8');
const board = fs.readFileSync(path.join(root, 'css/board.css'), 'utf8');

console.log('\nlayout: CSS structure (mobile overlay design)');
const mobileBlock = premium.slice(premium.indexOf('@media (max-width: 767px)'));
ok(/#screen-game \.panel\s*{[^}]*position:\s*absolute/.test(mobileBlock), 'mobile panels absolutely positioned (no reserved grid columns)');
ok(/#screen-game #panel-yellow\s*{\s*top:\s*0;\s*left:\s*0/.test(mobileBlock), 'yellow panel overlays TOP-LEFT void corner');
ok(/#screen-game #panel-green\s*{\s*top:\s*0;\s*right:\s*0/.test(mobileBlock), 'green panel overlays TOP-RIGHT void corner');
ok(/#screen-game #panel-blue\s*{\s*bottom:\s*0;\s*left:\s*0/.test(mobileBlock), 'blue panel overlays BOTTOM-LEFT void corner');
ok(/#screen-game #panel-red\s*{\s*bottom:\s*0;\s*right:\s*0/.test(mobileBlock), 'red panel overlays BOTTOM-RIGHT void corner');
ok(/grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(mobileBlock), 'board column spans full arena width');
ok(/padding-inline:\s*clamp\(10px,\s*5vw,\s*24px\)/.test(mobileBlock), 'gutters keep board at ~85-92% of width');
ok(/env\(safe-area-inset-bottom\)/.test(mobileBlock), 'safe-area insets respected');
ok(!/secondary-controls \.ctrl-btn\s*{\s*display:\s*none/.test(mobileBlock), 'no game control hidden on mobile');
ok(/flex-wrap:\s*wrap/.test(mobileBlock), 'controls wrap instead of clipping');
ok(/#screen-game \.history-panel\s*{[^}]*position:\s*static/.test(mobileBlock), 'history drawer in-flow, not a fixed bottom banner');
ok(/history-panel\.expanded,\s*#screen-game \.history-panel\.open/.test(mobileBlock), 'drawer opens on both class names (JS/CSS aligned)');
ok(/\.panel-clock,\s*\.p-timer\s*{/.test(board), 'timer styles reach real DOM class (.p-timer)');
ok(/\.panel-name,\s*\.p-name/.test(board), 'name styles reach real DOM class (.p-name)');
ok(/body\s*{\s*overflow-x:\s*hidden/.test(responsive), 'horizontal scrolling stays prevented');

console.log('\nlayout: ArenaFit sizing math');
function sizeFor({ vw, vh, mobile, wrapW, headerTop, gameSideH, screenPadBottom, panelH }) {
  const dom = new JSDOM(`<!DOCTYPE html><body>
    <div id="screen-game" style="padding-bottom:${screenPadBottom}px">
      <div class="arena" id="arena" style="margin-bottom:2px">
        <div class="panel panel-bottom" id="pb"></div>
        <div class="board-wrap" id="wrap"><div id="board"></div></div>
      </div>
      <div class="game-side" id="gside"></div>
    </div>
    <nav class="bottomnav" id="bnav"></nav>
  </body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  const doc = window.document;
  Object.defineProperty(window, 'innerHeight', { value: vh, configurable: true });
  window.matchMedia = (q) => ({ matches: mobile && /max-width:\s*767px/.test(q) });
  window.visualViewport = undefined;
  const wrap = doc.getElementById('wrap');
  const pb = doc.getElementById('pb');
  const gside = doc.getElementById('gside');
  doc.getElementById('bnav').style.display = 'none';
  Object.defineProperty(wrap, 'clientWidth', { value: wrapW });
  wrap.getBoundingClientRect = () => ({ top: headerTop, height: 10, width: wrapW });
  pb.getBoundingClientRect = () => ({ top: 0, height: panelH, width: 100 });
  gside.getBoundingClientRect = () => ({ top: 0, height: gameSideH, width: 100 });
  window.eval(fs.readFileSync(path.join(root, 'js/arena.js'), 'utf8') + '\n//# sourceURL=arena.js');
  const boardEl = doc.getElementById('board');
  window.ArenaFit.watch(wrap, boardEl, { min: 220, max: 720 });
  return parseInt(boardEl.style.width, 10);
}

// Reference-derived target: board ≈ 85–92% of screen width on phones.
// Chrome budget: game header ≈ 42–48px above, compact controls ≈ 76px below.
const cases = [
  { name: '360×640 portrait (small Android)', vw: 360, vh: 640 },
  { name: '390×844 portrait (iPhone 12/13/14)', vw: 390, vh: 844 },
  { name: '430×932 portrait (iPhone Pro Max)', vw: 430, vh: 932 },
  { name: '360×560 portrait (very small)', vw: 360, vh: 560 },
];
for (const c of cases) {
  const gutter = Math.min(24, Math.max(10, 0.05 * c.vw)); // clamp(10px, 5vw, 24px)
  const wrapW = Math.round(c.vw - 2 * gutter);
  const size = sizeFor({
    vw: c.vw, vh: c.vh, mobile: true, wrapW,
    headerTop: 48, gameSideH: 76, screenPadBottom: 10, panelH: 90,
  });
  const frac = size / c.vw;
  ok(frac >= 0.85 && frac <= 0.92, `${c.name}: board ${size}px = ${(frac * 100).toFixed(1)}% of width (target 85–92%)`);
  ok(size <= wrapW && size <= c.vh - 48 - 76 - 10 - 12, `${c.name}: fits with no clipping`);
}

// Landscape phone: height-bound, fully visible; overlay panels must not
// inflate the math (they no longer reserve grid rows).
{
  const size = sizeFor({
    vw: 844, vh: 390, mobile: true, wrapW: 844 - 48,
    headerTop: 30, gameSideH: 52, screenPadBottom: 6, panelH: 120,
  });
  const availH = 390 - 30 - 52 - 6 - 10;
  ok(size <= availH && size >= 220, `844×390 landscape: board ${size}px height-bound, fully visible`);
}

// Desktop: sizing math must be unchanged (panels still in-grid and subtracted).
{
  const size = sizeFor({
    vw: 1440, vh: 900, mobile: false, wrapW: 620,
    headerTop: 80, gameSideH: 120, screenPadBottom: 20, panelH: 80,
  });
  const availH = 900 - 80 - 80 - 2 - 120 - 20 - 10;
  ok(size === Math.floor(Math.min(620, availH)), `1440×900 desktop: unchanged math (${size}px)`);
}

console.log(`\nlayout tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
