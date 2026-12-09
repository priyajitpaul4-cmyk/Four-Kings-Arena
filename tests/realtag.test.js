/**
 * realtag.test.js — loads index.html with REAL <script src> semantics.
 * ---------------------------------------------------------------------------
 * Unlike tests/smoke.test.js (which evals each file in its own scope), this
 * test executes the actual <script> tags in ONE shared global scope — exactly
 * what Chrome/Firefox/Android WebView do. That is the ONLY model that catches
 * cross-file top-level identifier collisions (e.g. two files declaring
 * `const PIECE_VALUE`), which are SyntaxErrors that silently kill a whole
 * script file in the browser.
 *
 * Also verifies the complete Start Game flow against the live project files:
 * clean boot, all 7 setup options, a human moving a piece via board clicks,
 * AI replies, house-rule toggles, undo/pause/resume, hidden overlays.
 *
 * Requires jsdom:  npm install --no-save jsdom
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

let passed = 0, failed = 0;
function ok(cond, label) {
  if (cond) { passed++; console.log('  ✓ ' + label); }
  else { failed++; console.error('  ✗ ' + label); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const root = path.join(__dirname, '..');
  const errors = [];
  const vc = new VirtualConsole();
  // jsdom does not implement window.scrollTo — that is a jsdom limitation,
  // not an app error. Everything else counts.
  const filter = (m) => {
    const msg = String(m).split('\n')[0];
    if (msg.includes('Not implemented: Window')) return;
    errors.push(msg);
  };
  vc.on('jsdomError', (e) => filter(e.message));
  vc.on('error', (msg) => filter(msg));

  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), {
    url: 'file://' + path.join(root, 'index.html'),
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
  });
  const { window } = dom;
  const doc = window.document;
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.confirm = () => true;

  await sleep(600);
  console.log('\nrealtag: boot with real <script src> semantics');
  ok(errors.length === 0, 'zero script-load errors' + (errors.length ? ' -> ' + errors.join(' | ') : ''));
  const probe = (expr) => { try { return window.eval(expr); } catch (e) { return 'THROWS:' + e.message; } };
  ok(probe('typeof init') === 'function', 'app.js alive (init defined)');
  ok(probe('typeof ChessAI') === 'function', 'ai.js alive (ChessAI defined)');
  ok(probe('typeof TRAINING') === 'object', 'training.js alive (TRAINING defined)');
  ok(probe('typeof PIECE_VALUE') === 'object', 'engine PIECE_VALUE intact');
  ok(window.MATERIAL_VALUE === undefined && window.AI_PIECE_VALUE === undefined,
    'renamed constants stay lexical (not leaked onto window)');

  const overlays = ['result-overlay', 'pause-overlay', 'draw-overlay', 'invite-overlay'];
  ok(overlays.every(id => doc.getElementById(id).style.display === 'none'), 'all modal overlays hidden at boot');

  const cellAt = (r, c) => doc.querySelector(`#board .fka-cell[data-r="${r}"][data-c="${c}"]`);
  const G = () => window.FKA.G;

  const startViaUI = () => {
    doc.getElementById('start-game-btn').click();
    return {
      gameActive: doc.getElementById('screen-game').classList.contains('active'),
      cells: doc.querySelectorAll('#board .fka-cell').length,
      valid: doc.querySelectorAll('#board .fka-cell:not(.void)').length,
      pieces: doc.querySelectorAll('#board .fka-piece').length,
    };
  };
  const clickPreset = (p) => doc.querySelector(`.preset-btn[data-preset="${p}"]`).click();
  const humanMoveRedPawn = () => {
    cellAt(12, 6).click();           // red d-pawn
    const before = G().engine.moveHistory.length;
    cellAt(10, 6).click();           // double-step
    return G().engine.moveHistory.length > before;
  };

  console.log('\nrealtag: ALL 7 SETUP OPTIONS');

  clickPreset('1v3');
  let s = startViaUI();
  ok(s.gameActive && s.cells === 196 && s.valid === 160 && s.pieces === 64, `1v3 starts (${s.pieces} pieces, ${s.valid} squares)`);
  ok(humanMoveRedPawn(), '1v3: human moves a piece via board clicks');
  await sleep(1400);
  ok(G().engine.moveHistory.length >= 2, `1v3: AI replied automatically (${G().engine.moveHistory.length} moves)`);

  clickPreset('2v2');
  s = startViaUI();
  ok(s.gameActive && s.pieces === 64, `2v2 starts (${s.pieces} pieces)`);
  ok(humanMoveRedPawn(), '2v2: human moves a piece');

  clickPreset('3v1');
  s = startViaUI();
  ok(s.gameActive && s.pieces === 64, `3v1 starts (${s.pieces} pieces)`);
  ok(humanMoveRedPawn(), '3v1: human moves a piece');

  clickPreset('4human');
  s = startViaUI();
  ok(s.gameActive && s.pieces === 64, `4human starts (${s.pieces} pieces)`);
  ok(humanMoveRedPawn(), '4human: human moves a piece');

  clickPreset('4ai');
  s = startViaUI();
  ok(s.gameActive && s.pieces === 64, `4ai watch starts (${s.pieces} pieces)`);
  await sleep(1400);
  ok(G().engine.moveHistory.length >= 1, `4ai: AIs play automatically (${G().engine.moveHistory.length} moves)`);

  clickPreset('practice');
  s = startViaUI();
  ok(s.gameActive && s.pieces === 32, `practice starts with 2 armies (${s.pieces} pieces)`);
  ok(!G().engine.isActive('yellow') && !G().engine.isActive('green'), 'practice: yellow/green properly removed');
  ok(humanMoveRedPawn(), 'practice: human moves a piece');

  clickPreset('custom');
  const seatSelects = doc.querySelectorAll('#player-rows .seat-select');
  ok(seatSelects.length === 4, 'custom: 4 seat dropdowns');
  seatSelects[1].value = 'off';                       // blue not seated
  seatSelects[1].dispatchEvent(new window.Event('change', { bubbles: true }));
  doc.getElementById('opt-castling').checked = false; // house rule off
  s = startViaUI();
  ok(s.gameActive && s.pieces === 48, `custom starts (${s.pieces} pieces — blue removed)`);
  ok(!G().engine.isActive('blue'), 'custom: blue seat removed');
  ok(G().engine.houseRules.castling === false, 'custom: castling house-rule toggle reached engine');
  ok(humanMoveRedPawn(), 'custom: human moves a piece');

  console.log('\nrealtag: controls & overlays');
  doc.getElementById('ctrl-undo').click();
  ok(G().engine.moveHistory.length === 0, 'undo restores position');
  doc.getElementById('ctrl-pause').click();
  ok(G().paused === true, 'pause works');
  doc.getElementById('resume-btn').click();
  ok(G().paused === false, 'resume works');

  ok(errors.length === 0, 'zero errors across ALL interactions' + (errors.length ? ' -> ' + errors.join(' | ') : ''));

  console.log(`\nrealtag tests: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
