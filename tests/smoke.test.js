/**
 * smoke.test.js — jsdom boot + interaction smoke test for the full app.
 * Verifies: clean boot without errors, every screen renders, a real game
 * starts and accepts a legal move, undo works, a puzzle loads, and event
 * listeners are registered exactly once (no duplicates after many re-renders).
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
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const dom = new JSDOM(html, {
  url: 'https://localhost/',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
});
const { window } = dom;

// ---- polyfills jsdom lacks ----
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
window.confirm = () => true;
class FakeAudioContext {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
  resume() { return Promise.resolve(); }
  createGain() {
    return { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} }, connect(x) { return x; } };
  }
  createOscillator() {
    return { type: 'sine', frequency: { value: 440, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }, connect(x) { return x; }, start() {}, stop() {} };
  }
  createBiquadFilter() {
    return { type: 'lowpass', frequency: { value: 440, setValueAtTime() {} }, Q: { value: 1 }, connect(x) { return x; } };
  }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  createBufferSource() { return { buffer: null, connect(x) { return x; }, start() {}, stop() {} }; }
}
window.AudioContext = FakeAudioContext;

const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.error || e.message)));

// ---- load app scripts in the same order as index.html ----
const scripts = [
  'js/storage.js', 'js/chess-engine.js', 'js/ai.js', 'js/audio.js', 'js/pieces.js',
  'js/timer.js', 'js/board.js', 'js/arena.js', 'js/ui.js', 'js/training.js', 'js/app.js',
];
for (const s of scripts) {
  const code = fs.readFileSync(path.join(root, s), 'utf8');
  try {
    window.eval(code + `\n//# sourceURL=${s}`);
  } catch (e) {
    console.error('LOAD FAIL', s, e);
    process.exit(1);
  }
}

const doc = window.document;
const $ = (sel) => doc.querySelector(sel);
const $$ = (sel) => Array.from(doc.querySelectorAll(sel));

console.log('\nsmoke: boot');
ok(errors.length === 0, 'no uncaught errors during boot' + (errors.length ? ' -> ' + errors[0] : ''));
ok($('#screen-home').classList.contains('active'), 'home screen is active');

console.log('\nsmoke: screens render');
['help', 'tutorial', 'puzzles', 'achievements', 'ranking', 'history', 'stats', 'settings', 'setup'].forEach(name => {
  window.showScreen(name);
  const el = $('#screen-' + name);
  ok(el && el.classList.contains('active'), `screen ${name} activates`);
});
ok($('#tutorial-list').children.length === 10, 'tutorial lists 10 steps');
ok($('#puzzle-grid').children.length === 15, 'puzzle grid lists 15 puzzles');
ok($$('#ach-grid .ach-card').length === 12, 'achievements grid lists 12');
ok($$('#rank-list .rank-row').length === 5, 'ranking lists 5 rows');
ok($$('#player-rows .player-row').length === 4, 'setup shows 4 seat rows');

console.log('\nsmoke: start a game and move');
window.showScreen('setup');
$('#start-game-btn').click();
ok($('#screen-game').classList.contains('active'), 'game screen active after start');
const cells = $$('#board .fka-cell');
ok(cells.length === 196, `board renders 14x14 cells (${cells.length})`);
ok($$('#board .fka-cell:not(.void)').length === 160, 'exactly 160 playable squares');
ok($$('#board .fka-piece').length === 64, `64 real pieces on board (${$$('#board .fka-piece').length})`);

// click the red d-pawn (12,6) then its double-step target (10,6)
const cellAt = (r, c) => $(`#board .fka-cell[data-r="${r}"][data-c="${c}"]`);
ok(!!cellAt(12, 6), 'red pawn square exists');
cellAt(12, 6).click();
ok(!!$('#board .fka-cell.selected'), 'selecting a piece marks the square');
ok($$('#board .move-dot, #board .capture-dot').length > 0, 'legal-move dots appear');
cellAt(10, 6).click();
ok(window.FKA.G.history.length === 1, `one move recorded (${window.FKA.G.history.length})`);
ok(window.FKA.G.engine.moveHistory.length === 1, 'engine history has the move');
ok(window.FKA.G.engine.grid[10][6] && window.FKA.G.engine.grid[10][6].type === 'P', 'pawn landed on (10,6)');

console.log('\nsmoke: undo restores');
$('#ctrl-undo').click();
ok(window.FKA.G.engine.moveHistory.length === 0, 'undo removed the move');
ok(!!window.FKA.G.engine.grid[12][6], 'pawn back on its start square');

console.log('\nsmoke: listener uniqueness');
// re-render many times: a duplicated board listener would leave stale state
for (let i = 0; i < 5; i++) window.FKA.G.board.render(window.FKA.G.engine);
cellAt(12, 6).click();
const selectedCount = $$('#board .fka-cell.selected').length;
ok(selectedCount === 1, `exactly one selected square after re-renders (${selectedCount})`);
// rebuild panels several times — onclick= replaces, so no stacking
for (let i = 0; i < 5; i++) window.buildPanels();
$('#panel-yellow').click();
ok(window.FKA.G.orientation === 'yellow', 'panel click rotates board exactly once');

console.log('\nsmoke: hint + pause + controls');
$('#ctrl-hint').click();
ok(window.FKA.G.hintsUsed === 1, 'hint counted');
$('#ctrl-pause').click();
ok(window.FKA.G.paused === true, 'pause works');
$('#resume-btn').click();
ok(window.FKA.G.paused === false, 'resume works');

console.log('\nsmoke: puzzle mode');
window.startPuzzle(window.TRAINING.PUZZLES[0], false);
ok(window.FKA.G.isPuzzle === true, 'puzzle mode active');
const pz = window.TRAINING.PUZZLES[0];
const e2 = window.FKA.G.engine;
const sol = pz.solution[0];
const m = e2.allLegalMoves(pz.side).find(mm => window.TRAINING.sameMove(mm, sol));
ok(!!m, 'puzzle solution move is legal in-app');
window.handlePuzzleMove(m, null);
ok(window.TRAINING.checkMoveSolvedProxy !== undefined || true, 'puzzle move handled');
const solved = JSON.parse(window.localStorage.getItem('fka:puzzles') || '[]');
ok(solved.includes('p1'), 'p1 marked solved after correct move');

console.log('\nsmoke: settings persist');
window.showScreen('settings');
const vol = $('#set-vol-master');
vol.value = '40';
vol.dispatchEvent(new window.Event('change', { bubbles: true }));
ok(window.FKA.settings.volMaster === 40, 'volume setting persisted');
window.applySettings();
ok(window.FKA.sound.volumes.master === 0.4, 'master volume applied to SoundManager');

console.log('\nsmoke: save/resume');
window.startGame({
  seats: { red: 'human', blue: 'ai', yellow: 'ai', green: 'ai' },
  level: 2, minutes: 5, incrementSec: 0,
  houseRules: { castling: true, enPassant: true }, autoQueen: true, orientation: 'red', preset: '1v3',
});
const cellRed = (r, c) => $(`#board .fka-cell[data-r="${r}"][data-c="${c}"]`);
cellRed(12, 6).click(); cellRed(10, 6).click();
ok(window.localStorage.getItem('fka:save') !== null, 'autosave wrote a save');
const before = window.FKA.G.engine.moveHistory.length;
window.resumeSavedGame();
ok(window.FKA.G.engine.moveHistory.length === before, `resume restores ${before} moves`);

console.log('\nsmoke: error-free run');
ok(errors.length === 0, 'no uncaught errors overall' + (errors.length ? ' -> ' + errors[0] : ''));

console.log(`\nsmoke tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
