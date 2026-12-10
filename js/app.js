/**
 * app.js — Four Kings Arena orchestration
 * ---------------------------------------------------------------------------
 * Owns the application state and wires every module together:
 *   chess-engine.js (rules) · ai.js (4 levels) · audio.js (sound + music)
 *   pieces.js (SVG skins) · board.js (view + input) · timer.js (clocks)
 *   arena.js (fit + panel orientation) · storage.js (persistence)
 *   training.js (puzzles + tutorial)
 *
 * Features: game modes (1v3 / 2v2 / 3v1 / 4-human / 4-AI watch / practice /
 * custom), time controls + increment, full move history, captured pieces,
 * undo/redo with clock restore, hint (engine analysis), pause, restart,
 * resign, draw offers, elimination + winner flow, rematch, save/resume with
 * autosave, themes (8) + piece skins (6+glyph), sound volume UI, music,
 * tutorial, puzzles + daily challenge, achievements, ranking, keyboard and
 * touch access. Every listener is registered exactly once at boot.
 */

/* eslint-disable no-console */

// ---------------------------------------------------------------------------
// singletons
// ---------------------------------------------------------------------------
const sound = new SoundManager();   // audio.js — SFX + background music

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const SAVE_KEY = 'fka:save';
const PUZZLES_KEY = 'fka:puzzles';

const PLAYER_LABEL = { red: 'Red', blue: 'Blue', yellow: 'Yellow', green: 'Green' };
const PLAYER_CROWN = { red: '♚', blue: '♚', yellow: '♚', green: '♚' };
// NOTE: deliberately NOT named PIECE_VALUE — chess-engine.js declares that at
// top level, and a duplicate top-level const across <script> tags is a
// SyntaxError that kills this whole file in the browser.
const MATERIAL_VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };

const PRESETS = {
  '1v3':     { red: 'human', blue: 'ai', yellow: 'ai', green: 'ai', summary: '1 human seat, 3 computer seats.' },
  '2v2':     { red: 'human', yellow: 'human', blue: 'ai', green: 'ai', summary: '2 humans (Red + Yellow) vs 2 computers (Blue + Green).' },
  '3v1':     { red: 'human', blue: 'human', yellow: 'human', green: 'ai', summary: '3 human seats, 1 computer seat.' },
  '4human':  { red: 'human', blue: 'human', yellow: 'human', green: 'human', summary: '4 humans share this device.' },
  '4ai':     { red: 'ai', blue: 'ai', yellow: 'ai', green: 'ai', summary: 'Watch four computer champions fight.' },
  'practice':{ red: 'human', blue: 'ai', yellow: 'off', green: 'off', summary: 'Practice duel — only two armies on the board.' },
  'custom':  { red: 'human', blue: 'ai', yellow: 'ai', green: 'ai', summary: 'Pick a seat type for every colour.' },
};

const ARENA_CHAMPIONS = [
  { name: 'Aurelius', color: 'yellow', rating: 2090 },
  { name: 'Verdant', color: 'green', rating: 1532 },
  { name: 'Rubicon', color: 'red', rating: 1572 },
  { name: 'Marina', color: 'blue', rating: 1288 },
];

// ---------------------------------------------------------------------------
// game runtime state (one object so nothing leaks between games)
// ---------------------------------------------------------------------------
const G = {
  engine: null,
  board: null,
  clocks: null,
  seats: {},              // color -> { type:'human'|'ai'|'off', name, ai? }
  config: null,
  history: [],
  knownGone: new Set(),
  over: false,
  paused: false,
  orientation: 'red',
  undoStack: [],
  redoStack: [],
  hintsUsed: 0,
  aiTimer: null,
  warnedLow: new Set(),
  isPuzzle: false,
  puzzle: null,
  puzzleStep: 0,
  startedAt: 0,
};

let settings = Storage.getSettings();
// migrate legacy piece-style values from older builds
if (!['staunton', 'royal', 'crystal', 'medieval', 'future', 'cartoon', 'minimal'].includes(settings.pieceStyle)) {
  settings = Storage.saveSettings({ pieceStyle: 'staunton' });
}
let selectedPreset = '1v3';
let setupSeats = { ...PRESETS['1v3'] };

// ===========================================================================
// boot
// ===========================================================================
function init() {
  applySettings();
  buildSetupControls();
  bindNavigation();
  bindGameControls();
  bindSettingsControls();
  bindHelpTabs();
  bindInvite();
  bindAudioUnlock();
  bindKeyboardShortcuts();
  renderHome();
  renderHistoryScreen();
  renderStatsScreen();
  renderTutorialScreen();
  renderPuzzleScreen();
  renderAchievementsScreen();
  renderRankingScreen();
  refreshResumeButton();
  bindInstallPrompt();
  bindBackNavigation();
}

if (isStandalone()) {
  document.documentElement.classList.add('fka-standalone');
}
registerServiceWorker();

// ---------------------------------------------------------------------------
// navigation
// ---------------------------------------------------------------------------
function showScreen(name) {
  $$('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById('screen-' + name);
  if (el) el.classList.add('active');
  $$('.nav-links button, .bottomnav button').forEach(b => {
    b.classList.toggle('current', b.dataset.nav === name);
  });
  window.scrollTo({ top: 0 });
  if (name === 'home') { renderHome(); refreshResumeButton(); }
  if (name === 'history') renderHistoryScreen();
  if (name === 'stats') renderStatsScreen();
  if (name === 'puzzles') renderPuzzleScreen();
  if (name === 'achievements') renderAchievementsScreen();
  if (name === 'ranking') renderRankingScreen();
  if (name === 'tutorial') renderTutorialScreen();
  if (name === 'settings') syncSettingsUI();
  if (name === 'game' && G.board) ArenaFit.recalc();
}

function bindNavigation() {
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      sound.click();
      showScreen(nav.dataset.nav);
      return;
    }
    const start = e.target.closest('[data-start-preset]');
    if (start) {
      sound.newGame();
      selectedPreset = start.dataset.startPreset;
      setupSeats = { ...PRESETS[selectedPreset] };
      showScreen('setup');
      buildPlayerRows();
    }
  });
  $('#resume-btn-home').addEventListener('click', resumeSavedGame);
}

// ---------------------------------------------------------------------------
// setup screen
// ---------------------------------------------------------------------------
function buildSetupControls() {
  const levelSel = $('#ai-level-select');
  AI_LEVELS.forEach(l => {
    const o = document.createElement('option');
    o.value = l.id;
    o.textContent = l.name;
    levelSel.appendChild(o);
  });
  levelSel.value = 3;
  levelSel.addEventListener('change', () => {
    const l = AI_LEVELS[+levelSel.value - 1];
    $('#ai-level-desc').textContent = l.desc;
    sound.click();
  });
  $('#ai-level-desc').textContent = AI_LEVELS[2].desc;

  const tcSel = $('#time-control-select');
  TIME_CONTROLS.forEach(tc => {
    const o = document.createElement('option');
    o.value = tc.id;
    o.textContent = `${tc.group} · ${tc.label}`;
    tcSel.appendChild(o);
  });
  const custom = document.createElement('option');
  custom.value = 'custom';
  custom.textContent = 'Custom';
  tcSel.appendChild(custom);
  tcSel.value = 'blitz-5-0';
  tcSel.addEventListener('change', () => {
    $('#custom-time-row').style.display = tcSel.value === 'custom' ? 'block' : 'none';
    sound.click();
  });

  $$('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sound.click();
      selectedPreset = btn.dataset.preset;
      setupSeats = { ...PRESETS[selectedPreset] };
      $('#mode-summary').textContent = PRESETS[selectedPreset].summary;
      buildPlayerRows();
    });
  });

  $('#start-game-btn').addEventListener('click', () => {
    sound.newGame();
    startGame(readSetupConfig());
  });

  buildPlayerRows();
  $('#mode-summary').textContent = PRESETS[selectedPreset].summary;

  // keep theme/skin selects in setup in sync with settings
  $('#board-theme-select').value = settings.boardTheme;
  $('#piece-style-select').value = settings.pieceStyle;
  $('#opt-sound').checked = settings.sound;
  $('#opt-animations').checked = settings.animations;
  $('#opt-legal').checked = settings.showLegalMoves;
  $('#board-theme-select').addEventListener('change', (e) => {
    settings = Storage.saveSettings({ boardTheme: e.target.value });
    applySettings();
  });
  $('#piece-style-select').addEventListener('change', (e) => {
    settings = Storage.saveSettings({ pieceStyle: e.target.value });
    applySettings();
  });
  $('#opt-sound').addEventListener('change', (e) => {
    settings = Storage.saveSettings({ sound: e.target.checked });
    applySettings();
  });
  $('#opt-animations').addEventListener('change', (e) => {
    settings = Storage.saveSettings({ animations: e.target.checked });
    applySettings();
  });
  $('#opt-legal').addEventListener('change', (e) => {
    settings = Storage.saveSettings({ showLegalMoves: e.target.checked });
  });
}

function buildPlayerRows() {
  const host = $('#player-rows');
  host.innerHTML = '';
  CHESS_CONST.PLAYERS.forEach(color => {
    const row = document.createElement('div');
    row.className = 'player-row';
    row.innerHTML = `<span class="p-color c-${color}">${PLAYER_CROWN[color]} ${PLAYER_LABEL[color]}</span>`;
    const sel = document.createElement('select');
    sel.className = 'select seat-select';
    ['human', 'ai', 'off'].forEach(t => {
      const o = document.createElement('option');
      o.value = t;
      o.textContent = t === 'human' ? 'Human' : t === 'ai' ? 'Computer' : 'Not seated';
      sel.appendChild(o);
    });
    sel.value = setupSeats[color] || 'ai';
    sel.addEventListener('change', () => {
      setupSeats[color] = sel.value;
      selectedPreset = 'custom';
      $('#mode-summary').textContent = PRESETS.custom.summary;
    });
    row.appendChild(sel);
    host.appendChild(row);
  });
}

function readSetupConfig() {
  let minutes = 5, incrementSec = 0;
  const tcId = $('#time-control-select').value;
  if (tcId === 'custom') {
    minutes = Math.max(1, Math.min(180, +$('#custom-minutes').value || 10));
    incrementSec = Math.max(0, Math.min(60, +$('#custom-increment').value || 0));
  } else {
    const tc = TIME_CONTROLS.find(t => t.id === tcId) || TIME_CONTROLS[5];
    minutes = tc.minutes;
    incrementSec = tc.incrementSec;
  }
  return {
    seats: { ...setupSeats },
    level: +$('#ai-level-select').value,
    minutes,
    incrementSec,
    houseRules: {
      castling: $('#opt-castling').checked,
      enPassant: $('#opt-enpassant').checked,
    },
    autoQueen: $('#opt-autoqueen').checked,
    orientation: 'red',
    preset: selectedPreset,
  };
}

// ---------------------------------------------------------------------------
// game lifecycle
// ---------------------------------------------------------------------------
function startGame(config) {
  clearTimeout(G.aiTimer);
  G.config = config;
  G.engine = new ChessEngine({ houseRules: config.houseRules });
  G.seats = {};
  CHESS_CONST.PLAYERS.forEach(color => {
    const type = config.seats[color] || 'off';
    if (type === 'off') {
      G.seats[color] = { type: 'off', name: '—' };
      G.engine.resign(color);           // removed from the board entirely
    } else {
      G.seats[color] = {
        type,
        name: type === 'human' ? 'You' : (ARENA_CHAMPIONS.find(a => a.color === color) || {}).name || 'CPU',
        ai: type === 'ai' ? new ChessAI(config.level) : null,
      };
    }
  });

  G.history = [];
  G.knownGone = new Set(CHESS_CONST.PLAYERS.filter(c => config.seats[c] === 'off'));
  G.over = false;
  G.paused = false;
  G.undoStack = [];
  G.redoStack = [];
  G.hintsUsed = 0;
  G.warnedLow = new Set();
  G.orientation = config.orientation || 'red';
  G.isPuzzle = false;
  G.puzzle = null;
  G.startedAt = Date.now();

  // clocks
  G.clocks = new ChessClocks(config.minutes, config.incrementSec,
    (p, ms) => onClockTick(p, ms),
    (p) => onClockTimeout(p));

  buildBoard(false);
  buildPanels();
  renderMoveHistory();
  updatePanels();

  const first = G.engine.currentPlayer();
  G.clocks.setActive(first);
  G.clocks.start();
  sound.play('newGame');
  sound.startMusic('gameplay');
  showScreen('game');
  updateControlsState();
  autosave();

  if (G.seats[first] && G.seats[first].type === 'ai') scheduleAIMove();
}

function buildBoard(isPuzzle) {
  const el = $('#board');
  if (!G.board) {
    G.board = new BoardView(el, {
      onMove: (from, to, promo) => onUserMove(from, to, promo),
      onSelect: () => {},
      onIllegal: () => { sound.play('illegal'); showToast('That piece cannot move there.'); },
      getLegalMoves: (from) => {
        if (!G.engine || G.over || G.paused) return [];
        const player = G.isPuzzle ? G.puzzle.side : G.engine.currentPlayer();
        return G.engine.allLegalMoves(player).filter(m => m.from[0] === from[0] && m.from[1] === from[1]);
      },
      isPromotion: (from, to) => {
        const player = G.isPuzzle ? G.puzzle.side : G.engine.currentPlayer();
        const move = G.engine.allLegalMoves(player).find(m =>
          m.from[0] === from[0] && m.from[1] === from[1] && m.to[0] === to[0] && m.to[1] === to[1]);
        return !!(move && move.promotes) && !G.config.autoQueen && !G.isPuzzle;
      },
    });
    ArenaFit.watch($('#board-wrap'), el, { min: 220, max: 720 });
  }
  G.board.setSkin(settings.pieceStyle);
  G.board.setTheme(settings.boardTheme);
  G.board.setAnimations(settings.animations);
  G.board.setTilt(settings.tilt3d);
  G.board.setOrientation(G.orientation);
  G.board.setShowLegal(settings.showLegalMoves);
  const active = G.isPuzzle ? G.puzzle.side : (G.engine ? G.engine.currentPlayer() : null);
  G.board.setActivePlayer(active);
  G.board.render(G.engine);
  void isPuzzle;
}

function onUserMove(from, to, promo) {
  if (G.over || G.paused || !G.engine) return;
  const player = G.isPuzzle ? G.puzzle.side : G.engine.currentPlayer();
  if (!G.isPuzzle) {
    const seat = G.seats[player];
    if (!seat || seat.type !== 'human') return;    // not a human's turn
  }
  const move = G.engine.allLegalMoves(player).find(m =>
    m.from[0] === from[0] && m.from[1] === from[1] && m.to[0] === to[0] && m.to[1] === to[1]);
  if (!move) { sound.play('illegal'); return; }

  if (G.isPuzzle) { handlePuzzleMove(move, promo); return; }

  let promotion = promo;
  if (move.promotes && !promotion) promotion = 'Q';
  commitMove(move, promotion);
}

function commitMove(move, promotion) {
  const engine = G.engine;
  const mover = engine.currentPlayer();
  pushUndoSnapshot();

  const rec = engine.makeMove(move, promotion);
  G.history.push(rec);

  // sound
  if (rec.captured) sound.play('capture');
  else sound.play('move');
  if (rec.promoted) sound.play('promote');
  if (rec.castle) sound.play('click');

  // animation then redraw
  if (G.board) {
    // incremental repaint: a move normally touches a handful of cells
    G.board.animateMove(rec.from, rec.to, () => G.board.sync(engine));
    G.board.setActivePlayer(engine.status === 'active' ? engine.currentPlayer() : null);
  }

  // clocks: increment for the mover
  const gone = newlyGone();
  if (G.clocks) {
    G.clocks.addIncrement(mover);
    gone.forEach(p => G.clocks.freeze(p));
    if (engine.status === 'active') {
      G.clocks.setActive(engine.currentPlayer());
    }
  }

  // eliminations (checkmate / stalemate)
  gone.forEach(p => {
    const reason = engine.eliminated.has(p) ? 'checkmated' :
      engine.resigned.has(p) ? 'resigned' : 'timed out';
    showToast(`${PLAYER_LABEL[p]} is eliminated (${reason}).`);
    sound.play('eliminate');
  });

  if (engine.status === 'active' && engine.isInCheck(engine.currentPlayer())) {
    sound.play('check');
    showToast(`Check! ${PLAYER_LABEL[engine.currentPlayer()]} must respond.`);
  }

  renderMoveHistory();
  updatePanels();
  updateControlsState();
  autosave();

  if (engine.status !== 'active') {
    endGame();
    return;
  }
  const next = engine.currentPlayer();
  if (G.seats[next] && G.seats[next].type === 'ai') scheduleAIMove();
}

function newlyGone() {
  const out = [];
  CHESS_CONST.PLAYERS.forEach(p => {
    if (!G.engine.isActive(p) && !G.knownGone.has(p)) {
      G.knownGone.add(p);
      out.push(p);
    }
  });
  return out;
}

function scheduleAIMove() {
  clearTimeout(G.aiTimer);
  const player = G.engine.currentPlayer();
  const seat = G.seats[player];
  if (!seat || seat.type !== 'ai' || G.over || G.paused) return;
  const lvl = AI_LEVELS[(G.config.level || 3) - 1] || AI_LEVELS[2];
  const wait = Math.min(700, Math.max(180, lvl.thinkMs * 0.6));
  G.aiTimer = setTimeout(() => {
    if (G.over || G.paused || G.isPuzzle) return;
    const mover = G.engine.currentPlayer();
    if (mover !== player) return;
    const move = seat.ai.chooseMove(G.engine, player);
    if (move) {
      commitMove(move, move.promotes ? 'Q' : null);
    } else {
      // engine-level safety: no legal move should exist here
      showToast(`${PLAYER_LABEL[player]} has no legal moves.`);
    }
  }, wait);
}

// ---------------------------------------------------------------------------
// undo / redo (snapshots include clock times)
// ---------------------------------------------------------------------------
function pushUndoSnapshot() {
  G.undoStack.push({
    state: G.engine.serialize(),
    clocks: G.clocks ? { ...G.clocks.times } : null,
    history: G.history.slice(),
    knownGone: [...G.knownGone],
    hintsUsed: G.hintsUsed,
  });
  if (G.undoStack.length > 200) G.undoStack.shift();
  G.redoStack = [];
}

function restoreSnapshot(snap) {
  clearTimeout(G.aiTimer);
  G.engine.restore(snap.state);
  G.history = snap.history.slice();
  G.knownGone = new Set(snap.knownGone);
  G.hintsUsed = snap.hintsUsed;
  if (G.clocks && snap.clocks) {
    CHESS_CONST.PLAYERS.forEach(p => { G.clocks.times[p] = snap.clocks[p]; });
    G.clocks.setActive(G.engine.status === 'active' ? G.engine.currentPlayer() : null);
  }
  if (G.engine.status !== 'active') {
    G.over = true;
  } else {
    G.over = false;
  }
  $('#result-overlay').style.display = 'none';
  G.board.render(G.engine);
  G.board.setActivePlayer(G.engine.status === 'active' ? G.engine.currentPlayer() : null);
  renderMoveHistory();
  updatePanels();
  updateControlsState();
  autosave();
  if (G.engine.status === 'active') {
    const next = G.engine.currentPlayer();
    if (G.seats[next] && G.seats[next].type === 'ai') scheduleAIMove();
  }
}

function undoMove() {
  if (!G.engine || G.isPuzzle) return;
  if (!G.undoStack.length) { showToast('Nothing to undo.'); return; }
  const current = {
    state: G.engine.serialize(),
    clocks: G.clocks ? { ...G.clocks.times } : null,
    history: G.history.slice(),
    knownGone: [...G.knownGone],
    hintsUsed: G.hintsUsed,
  };
  G.redoStack.push(current);
  let snap = G.undoStack.pop();
  restoreSnapshot(snap);
  // keep unwinding AI replies so a human gets the turn back
  while (G.undoStack.length && G.seats[G.engine.currentPlayer()] &&
         G.seats[G.engine.currentPlayer()].type === 'ai') {
    G.redoStack.push({
      state: G.engine.serialize(),
      clocks: G.clocks ? { ...G.clocks.times } : null,
      history: G.history.slice(),
      knownGone: [...G.knownGone],
      hintsUsed: G.hintsUsed,
    });
    snap = G.undoStack.pop();
    restoreSnapshot(snap);
  }
  sound.play('click');
  showToast('Move undone.');
}

function redoMove() {
  if (!G.engine || G.isPuzzle || !G.redoStack.length) {
    if (!G.isPuzzle) showToast('Nothing to redo.');
    return;
  }
  G.undoStack.push({
    state: G.engine.serialize(),
    clocks: G.clocks ? { ...G.clocks.times } : null,
    history: G.history.slice(),
    knownGone: [...G.knownGone],
    hintsUsed: G.hintsUsed,
  });
  const snap = G.redoStack.pop();
  restoreSnapshot(snap);
  sound.play('click');
  showToast('Move redone.');
}

// ---------------------------------------------------------------------------
// clocks
// ---------------------------------------------------------------------------
function onClockTick(player, ms) {
  updateTimerUI(player, ms);
  const warnSec = settings.timerWarningSec || 20;
  if (ms > 0 && ms < warnSec * 1000 && !G.warnedLow.has(player)) {
    G.warnedLow.add(player);
    sound.play('timerWarning');
    showToast(`${PLAYER_LABEL[player]} — under ${warnSec}s!`);
  }
}

function onClockTimeout(player) {
  if (G.over) return;
  G.engine.timeOut(player);
  showToast(`${PLAYER_LABEL[player]} ran out of time and is out of the game.`);
  sound.play('eliminate');
  renderMoveHistory();
  updatePanels();
  autosave();
  if (G.engine.status !== 'active') {
    endGame();
    return;
  }
  const next = G.engine.currentPlayer();
  if (G.seats[next] && G.seats[next].type === 'ai') scheduleAIMove();
}

// ---------------------------------------------------------------------------
// pause / restart / resign / draw
// ---------------------------------------------------------------------------
function pauseGame() {
  if (G.over || G.isPuzzle) return;
  G.paused = true;
  clearTimeout(G.aiTimer);
  if (G.clocks) G.clocks.pause();
  $('#pause-overlay').style.display = 'flex';
  sound.stopMusic();
  autosave();
}

function resumeGame() {
  G.paused = false;
  $('#pause-overlay').style.display = 'none';
  if (G.clocks && !G.over) G.clocks.resume();
  sound.startMusic('gameplay');
  const next = G.engine ? G.engine.currentPlayer() : null;
  if (next && G.seats[next] && G.seats[next].type === 'ai') scheduleAIMove();
}

function restartGame() {
  if (!G.config) return;
  if (!confirmDialog('Restart this game from the beginning?')) return;
  startGame(G.config);
}

function resignSeat(color) {
  if (G.over) return;
  clearTimeout(G.aiTimer);
  G.engine.resign(color);
  newlyGone().forEach(p => {
    if (G.clocks) G.clocks.freeze(p);
    showToast(`${PLAYER_LABEL[p]} resigned.`);
    sound.play('eliminate');
  });
  renderMoveHistory();
  updatePanels();
  autosave();
  if (G.engine.status !== 'active') {
    endGame();
    return;
  }
  const next = G.engine.currentPlayer();
  if (G.seats[next] && G.seats[next].type === 'ai') scheduleAIMove();
}

function materialScore(color) {
  let s = 0;
  for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) {
    const p = G.engine.grid[r][c];
    if (p && p.player === color && !p.inert) s += MATERIAL_VALUE[p.type] || 0;
  }
  return s;
}

function offerDraw() {
  if (G.over || G.isPuzzle) return;
  const active = G.engine.activePlayers();
  const aiPlayers = active.filter(p => G.seats[p] && G.seats[p].type === 'ai');
  const scores = {};
  active.forEach(p => { scores[p] = materialScore(p); });
  const avg = active.reduce((a, p) => a + scores[p], 0) / Math.max(1, active.length);
  const aiAccept = aiPlayers.every(p => scores[p] <= avg * 1.05);

  openChoiceModal({
    title: 'Draw offer',
    text: aiPlayers.length
      ? 'Offer a draw. The computers accept only when they are not winning.'
      : 'Offer a draw to the other players at this device.',
    choices: [
      {
        label: aiAccept || !aiPlayers.length ? 'Offer & accept' : 'Offer draw',
        primary: true,
        onClick: () => {
          if (aiPlayers.length && !aiAccept) {
            showToast('The computers decline the draw offer.');
            sound.play('click');
            return;
          }
          G.engine.forceDraw('agreement');
          endGame();
        },
      },
      { label: 'Cancel', onClick: () => sound.play('click') },
    ],
  });
}

function openChoiceModal({ title, text, choices }) {
  const overlay = $('#draw-overlay');
  $('#draw-title').textContent = title;
  $('#draw-text').textContent = text;
  const actions = overlay.querySelector('.modal-actions');
  actions.innerHTML = '';
  choices.forEach(ch => {
    const b = document.createElement('button');
    b.className = 'btn ' + (ch.primary ? 'btn-primary' : 'btn-secondary');
    b.textContent = ch.label;
    b.addEventListener('click', () => {
      overlay.style.display = 'none';
      ch.onClick();
    });
    actions.appendChild(b);
  });
  overlay.style.display = 'flex';
}

// ---------------------------------------------------------------------------
// game end + results
// ---------------------------------------------------------------------------
function endGame() {
  G.over = true;
  clearTimeout(G.aiTimer);
  if (G.clocks) G.clocks.pause();
  const engine = G.engine;
  const result = engine.result || { type: 'draw', reason: 'agreement' };

  let icon = '🏆', title = 'Game Over', detail = '';
  if (result.type === 'win' && result.winner) {
    const winner = result.winner;
    const seat = G.seats[winner];
    icon = '👑';
    title = `${PLAYER_LABEL[winner]} wins!`;
    detail = seat && seat.type === 'human'
      ? 'Victory! You are the last player standing.'
      : `${seat ? seat.name : PLAYER_LABEL[winner]} is the last player standing.`;
    sound.play(seat && seat.type === 'human' ? 'victory' : 'defeat');
    sound.startMusic(seat && seat.type === 'human' ? 'victory' : 'defeat');
  } else {
    icon = '🤝';
    title = 'Draw';
    detail = 'The game ends in a draw (' + (result.reason || 'agreement') + ').';
    sound.play('draw');
    sound.startMusic('lobby');
  }

  $('#result-icon').textContent = icon;
  $('#result-title').textContent = title;
  $('#result-detail').textContent = detail;
  $('#result-stats').innerHTML =
    `<div>${G.history.length} moves played · ${formatDuration(Date.now() - G.startedAt)}</div>`;
  $('#result-overlay').style.display = 'flex';

  recordGameResult(result);
  clearSave();
  renderHistoryScreen();
  renderStatsScreen();
  renderAchievementsScreen();
  renderRankingScreen();
  renderHome();
}

function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function recordGameResult(result) {
  const humanSeats = CHESS_CONST.PLAYERS.filter(p => G.seats[p] && G.seats[p].type === 'human');
  const didWin = result.type === 'win' && result.winner && G.seats[result.winner] &&
    G.seats[result.winner].type === 'human';
  const didDraw = result.type === 'draw';
  Storage.recordResult({ didWin, didDraw });

  const entry = {
    id: 'g' + Date.now(),
    date: new Date().toISOString(),
    mode: G.config.preset || 'custom',
    level: G.config.level,
    minutes: G.config.minutes,
    increment: G.config.incrementSec,
    moves: G.history.length,
    result: result.type,
    winner: result.winner,
    reason: result.reason,
    humanSeats: humanSeats.length,
    hintsUsed: G.hintsUsed,
  };
  Storage.addHistoryEntry(entry);

  // achievements bookkeeping
  const solved = getSolvedPuzzles();
  const achState = getAchievementState();
  achState.games = (achState.games || 0) + 1;
  if (didWin) achState.wins = (achState.wins || 0) + 1;
  if (didDraw) achState.draws = (achState.draws || 0) + 1;
  if (didWin && G.hintsUsed === 0) achState.hintFreeWins = (achState.hintFreeWins || 0) + 1;
  if (didWin && G.history.length < 24) achState.fastWins = (achState.fastWins || 0) + 1;
  if (didWin) {
    achState.streak = (achState.streak || 0) + 1;
    achState.bestStreak = Math.max(achState.bestStreak || 0, achState.streak);
  } else {
    achState.streak = 0;
  }
  achState.modesPlayed = Array.from(new Set([...(achState.modesPlayed || []), entry.mode]));
  achState.puzzlesSolved = TRAINING.PUZZLES.filter(p => solved.includes(p.id)).length;
  if (TRAINING.PUZZLES.every(p => solved.includes(p.id))) achState.allPuzzles = true;
  saveAchievementState(achState);
}

// ---------------------------------------------------------------------------
// panels + side UI
// ---------------------------------------------------------------------------
/* Clock icon used inside each player's coloured timer pill (reference design). */
const CLOCK_ICON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="9"></circle><path d="M12 7.4V12l3.1 1.9"></path></svg>';

/* Avatar artwork: the army's king, drawn with the SAME parametric SVG set as
   the live pieces (so it always matches the board) and falling back to a
   clean glyph if the piece module is unavailable. */
function panelAvatarSVG(color) {
  try {
    // PLAYER_HEX is declared in board.js (loaded before app.js) and exported
    // onto window there; read it defensively so a load-order change can never
    // take the whole panel build down.
    const hex = (typeof PLAYER_HEX === 'object' && PLAYER_HEX)
      ? PLAYER_HEX
      : (typeof window !== 'undefined' && window.PLAYER_HEX) || null;
    if (typeof pieceSVG === 'function' && hex && hex[color]) {
      return pieceSVG('K', hex[color], { skin: settings.pieceStyle || 'staunton' });
    }
  } catch (e) { /* fall through to the glyph */ }
  return '<span class="cap-glyph" aria-hidden="true">♚</span>';
}

/**
 * Build (or rebuild) the four player panels.
 *
 * Markup mirrors the reference screenshot: a dark identity bar (colour dot ·
 * compact clock · avatar chip) above a saturated, player-coloured timer pill
 * with a white clock icon and a large white countdown.
 *
 * IDs that other modules and the test-suite rely on are preserved verbatim:
 *   #timer-<colour>, #meta-<colour>, #panel-<colour> (+ onclick rotate).
 */
function buildPanels() {
  CHESS_CONST.PLAYERS.forEach(color => {
    const el = document.getElementById('panel-' + color);
    if (!el) return;
    const seat = G.seats[color];
    const gone = !G.engine.isActive(color);
    const turn = G.engine.status === 'active' && G.engine.currentPlayer() === color;
    const timeText = G.clocks ? ChessClocks.format(G.clocks.msLeft(color)) : '--:--';
    el.className = 'panel p-' + color + (gone ? ' eliminated' : '') +
      (turn ? ' is-active turn-ring' : '');
    el.setAttribute('aria-label', `${PLAYER_LABEL[color]} player timer`);
    el.innerHTML = `
      <div class="p-id">
        <span class="p-lead">
          <span class="p-dot c-${color}" aria-hidden="true"></span>
          <span class="p-mini" aria-hidden="true">${timeText}</span>
        </span>
        <span class="player-avatar" aria-hidden="true">${panelAvatarSVG(color)}</span>
      </div>
      <div class="p-name">${seat ? seat.name : '—'} <small class="c-${color}">${PLAYER_LABEL[color]}</small></div>
      <div class="p-clock" id="clock-${color}">
        <span class="p-clock-ico" aria-hidden="true">${CLOCK_ICON_SVG}</span>
        <span class="p-timer" id="timer-${color}">${timeText}</span>
      </div>
      <div class="p-meta" id="meta-${color}"></div>`;
    // Tapping any timer rotates the board so that army faces you — the same
    // behaviour the panels have always had on desktop.
    el.onclick = () => {
      if (G.orientation !== color) {
        G.orientation = color;
        G.board.setOrientation(color);
        applyPanelOrientation(color);
        ArenaFit.recalc();
      }
    };
  });
  applyPanelOrientation(G.orientation);
  // The panels are sized from measured board geometry — recalculate after
  // the new markup has been laid out, not before.
  requestAnimationFrame(() => ArenaFit.recalc());
}

function updateTimerUI(player, ms) {
  const text = ChessClocks.format(ms);
  const el = document.getElementById('timer-' + player);
  if (el) el.textContent = text;
  const mini = document.querySelector('#panel-' + player + ' .p-mini');
  if (mini) mini.textContent = text;
  const panel = document.getElementById('panel-' + player);
  if (panel) {
    const warn = (settings.timerWarningSec || 20) * 1000;
    panel.classList.toggle('low-time', ms < warn && ms > 10000);
    panel.classList.toggle('critical-time', ms <= 10000);
    const clock = document.getElementById('clock-' + player);
    if (clock) clock.classList.toggle('critical-time', ms <= 10000);
  }
}

function updatePanels() {
  CHESS_CONST.PLAYERS.forEach(color => {
    const panel = document.getElementById('panel-' + color);
    if (!panel) return;
    const gone = !G.engine.isActive(color);
    panel.classList.toggle('eliminated', gone);
    const turn = G.engine.status === 'active' && G.engine.currentPlayer() === color;
    panel.classList.toggle('is-active', turn);
    panel.classList.toggle('turn-ring', turn);
    const meta = document.getElementById('meta-' + color);
    if (meta) {
      const capturedBy = G.engine.capturedPieces[color] || [];
      meta.textContent = gone ? 'out of the game' : `captured ${capturedBy.length}`;
    }
    const text = G.clocks ? ChessClocks.format(G.clocks.msLeft(color)) : '--:--';
    const timer = document.getElementById('timer-' + color);
    if (timer) timer.textContent = text;
    const mini = panel.querySelector('.p-mini');
    if (mini) mini.textContent = text;
  });
}

function renderMoveHistory() {
  const host = $('#move-history');
  if (!host) return;
  host.innerHTML = G.history.map((rec, i) => {
    const num = Math.floor(i / 4) + 1;
    return `<div class="move-row ${rec.player}"><b>${num}.</b> <span class="c-${rec.player}">${PLAYER_LABEL[rec.player]}</span> ${rec.notation}</div>`;
  }).join('');
  host.scrollTop = host.scrollHeight;
}

function updateControlsState() {
  const running = G.engine && !G.over && !G.isPuzzle;
  $('#ctrl-undo').disabled = !running || !G.undoStack.length;
  $('#ctrl-redo').disabled = !running || !G.redoStack.length;
  $('#ctrl-hint').disabled = !running;
  $('#ctrl-draw').disabled = !running;
  $('#ctrl-resign').disabled = !running;
}

// ---------------------------------------------------------------------------
// hint
// ---------------------------------------------------------------------------
function requestHint() {
  if (!G.engine || G.over || G.paused || G.isPuzzle) return;
  const player = G.engine.currentPlayer();
  const seat = G.seats[player];
  if (!seat || seat.type !== 'human') { showToast('Hints are for human turns.'); return; }
  const ai = new ChessAI(Math.max(3, G.config.level || 3));
  const analysis = ai.analyze(G.engine, player);
  if (!analysis || !analysis.move) { showToast('No move found.'); return; }
  G.hintsUsed++;
  const m = analysis.move;
  G.board.highlightSquares([m.from, m.to]);
  showToast('Hint: ' + (analysis.reason || squareName(m.from[0], m.from[1]) + ' → ' + squareName(m.to[0], m.to[1])));
  sound.play('click');
  setTimeout(() => G.board.highlightSquares([]), 3200);
  autosave();
}

// ---------------------------------------------------------------------------
// game controls wiring (registered exactly once)
// ---------------------------------------------------------------------------
function bindGameControls() {
  $('#ctrl-new').addEventListener('click', restartGame);
  $('#ctrl-flip').addEventListener('click', () => {
    const order = ['red', 'green', 'yellow', 'blue'];
    const idx = order.indexOf(G.orientation);
    G.orientation = order[(idx + 1) % order.length];
    G.board.setOrientation(G.orientation);
    applyPanelOrientation(G.orientation);
    ArenaFit.recalc();
    sound.play('click');
  });
  $('#ctrl-undo').addEventListener('click', undoMove);
  $('#ctrl-redo').addEventListener('click', redoMove);
  $('#ctrl-hint').addEventListener('click', requestHint);
  $('#ctrl-pause').addEventListener('click', pauseGame);
  $('#resume-btn').addEventListener('click', resumeGame);
  $('#ctrl-sound').addEventListener('click', () => {
    settings = Storage.saveSettings({ sound: !settings.sound });
    applySettings();
  });
  $('#ctrl-resign').addEventListener('click', () => {
    const humans = CHESS_CONST.PLAYERS.filter(p =>
      G.engine && G.engine.isActive(p) && G.seats[p] && G.seats[p].type === 'human');
    if (!humans.length) { showToast('Only human seats can resign.'); return; }
    openChoiceModal({
      title: 'Resign',
      text: humans.length > 1 ? 'Which seat resigns?' : `Resign with ${PLAYER_LABEL[humans[0]]}?`,
      choices: humans.map(color => ({
        label: 'Resign ' + PLAYER_LABEL[color],
        primary: true,
        onClick: () => resignSeat(color),
      })).concat([{ label: 'Cancel', onClick: () => {} }]),
    });
  });
  $('#ctrl-draw').addEventListener('click', offerDraw);
  $('#ctrl-invite').addEventListener('click', showInvite);
  $('#result-rematch').addEventListener('click', () => {
    $('#result-overlay').style.display = 'none';
    startGame(G.config);
  });
  const histToggle = $('#history-toggle');
  if (histToggle) {
    histToggle.addEventListener('click', () => {
      $('#history-panel').classList.toggle('open');
    });
  }
  bindControlSheet();
}

// ---------------------------------------------------------------------------
// responsive controls
// ---------------------------------------------------------------------------
/**
 * On phones the game needs ~5 primary buttons and everything else has to live
 * in a sheet. The REAL control nodes (#ctrl-pause, #ctrl-sound, #ctrl-resign,
 * #ctrl-draw, #ctrl-invite) and the REAL #history-panel are MOVED between the
 * desktop bar and the mobile sheet instead of being duplicated, so every ID,
 * selector and event handler keeps working and nothing is bound twice.
 */
let controlsInSheet = null;
let controlsHome = null;   // where each node belongs on the desktop layout

function rememberControlHomes() {
  if (controlsHome) return;
  const secondary = $('#secondary-controls');
  const historyPanel = $('#history-panel');
  if (!secondary || !historyPanel) return;
  controlsHome = {
    secondaryParent: secondary.parentNode,
    secondaryNext: secondary.nextSibling,
    historyParent: historyPanel.parentNode,
    historyNext: historyPanel.nextSibling,
  };
}

function placeGameControls(compact) {
  const sheetGrid = $('#ctrl-sheet-grid');
  const historySlot = $('#ctrl-sheet-history-slot');
  const secondary = $('#secondary-controls');
  const historyPanel = $('#history-panel');
  if (!sheetGrid || !secondary || !historyPanel) return;
  rememberControlHomes();
  if (!controlsHome) return;
  if (controlsInSheet === compact) return;
  controlsInSheet = compact;

  const META = {
    'ctrl-pause':  { icon: '⏸', label: 'Pause' },
    'ctrl-sound':  { icon: settings.sound ? '🔊' : '🔇', label: 'Sound' },
    'ctrl-resign': { icon: '🏳', label: 'Resign' },
    'ctrl-draw':   { icon: '🤝', label: 'Draw' },
    'ctrl-invite': { icon: '✉', label: 'Invite' },
  };

  if (compact) {
    sheetGrid.innerHTML = '';
    secondary.querySelectorAll('.ctrl-btn').forEach(btn => {
      const meta = META[btn.id] || { icon: '•', label: btn.textContent.trim() };
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ctrl-btn' + (btn.classList.contains('danger') ? ' danger' : '');
      chip.id = btn.id + '-sheet';
      chip.setAttribute('aria-label', meta.label);
      chip.innerHTML = `<span class="sheet-ico">${meta.icon}</span><span>${meta.label}</span>`;
      // Delegate to the real control — a single source of truth for behaviour.
      chip.addEventListener('click', () => {
        btn.click();
        if (btn.id === 'ctrl-sound') {
          const ico = chip.querySelector('.sheet-ico');
          if (ico) ico.textContent = settings.sound ? '🔊' : '🔇';
          return; // keep the sheet open for a quick mute/unmute
        }
        closeControlSheet();
      });
      sheetGrid.appendChild(chip);
    });
    historySlot.appendChild(historyPanel);
    historyPanel.classList.add('in-sheet');
  } else {
    if (controlsHome.secondaryParent) {
      controlsHome.secondaryParent.insertBefore(secondary, controlsHome.secondaryNext);
    }
    if (controlsHome.historyParent) {
      controlsHome.historyParent.insertBefore(historyPanel, controlsHome.historyNext);
    }
    historyPanel.classList.remove('in-sheet');
    sheetGrid.innerHTML = '';
  }
}

function openControlSheet() {
  const sheet = $('#ctrl-sheet');
  if (!sheet) return;
  sheet.classList.add('open');
  sheet.setAttribute('aria-hidden', 'false');
  ['#ctrl-more', '#ctrl-more-bar'].forEach(sel => {
    const b = $(sel);
    if (b) b.setAttribute('aria-expanded', 'true');
  });
  sound.play('click');
}

function closeControlSheet() {
  const sheet = $('#ctrl-sheet');
  if (!sheet) return;
  sheet.classList.remove('open');
  sheet.setAttribute('aria-hidden', 'true');
  ['#ctrl-more', '#ctrl-more-bar'].forEach(sel => {
    const b = $(sel);
    if (b) b.setAttribute('aria-expanded', 'false');
  });
}

function toggleControlSheet() {
  const sheet = $('#ctrl-sheet');
  if (!sheet) return;
  if (sheet.classList.contains('open')) closeControlSheet();
  else openControlSheet();
}

function bindControlSheet() {
  const sheet = $('#ctrl-sheet');
  if (!sheet) return;
  const moreBtns = ['#ctrl-more', '#ctrl-more-bar'];
  moreBtns.forEach(sel => {
    const b = $(sel);
    if (b) b.addEventListener('click', toggleControlSheet);
  });
  const closeBtn = $('#ctrl-sheet-close');
  if (closeBtn) closeBtn.addEventListener('click', closeControlSheet);
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) closeControlSheet();
  });
  const syncLayout = () => {
    // Short landscape phones also hide the wide secondary bar (see
    // css/arena-mobile.css), so they need the sheet too.
    const compact = ArenaFit.useCompactChrome();
    placeGameControls(compact);
    ArenaFit.recalc();
    if (!compact) closeControlSheet();
  };
  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(max-width: 767px)');
    if (mq.addEventListener) mq.addEventListener('change', syncLayout);
    else if (mq.addListener) mq.addListener(syncLayout);
  }
  window.addEventListener('orientationchange', () => setTimeout(syncLayout, 140));
  syncLayout();
}

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------
function applySettings() {
  document.body.classList.toggle('light', settings.theme === 'light');
  sound.setSoundEnabled(settings.sound);
  sound.setMusicEnabled(settings.music !== false);
  sound.setMasterVolume((settings.volMaster != null ? settings.volMaster : 80) / 100);
  sound.setMusicVolume((settings.volMusic != null ? settings.volMusic : 55) / 100);
  sound.setSfxVolume((settings.volSfx != null ? settings.volSfx : 85) / 100);
  if (G.board) {
    G.board.setSkin(settings.pieceStyle);
    G.board.setTheme(settings.boardTheme);
    G.board.setAnimations(settings.animations);
    G.board.setTilt(settings.tilt3d);
  }
  const soundBtn = $('#ctrl-sound');
  if (soundBtn) soundBtn.textContent = settings.sound ? '🔊' : '🔇';
  const soundChip = $('#ctrl-sound-sheet .sheet-ico');
  if (soundChip) soundChip.textContent = settings.sound ? '🔊' : '🔇';
  if (!settings.music) sound.stopMusic();
}

function bindSettingsControls() {
  const bind = (id, key, fn) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('change', () => {
      const val = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
      settings = Storage.saveSettings({ [key]: val });
      applySettings();
      if (fn) fn(val);
    });
    if (el.type === 'range') {
      el.addEventListener('input', () => {
        settings = Storage.saveSettings({ [key]: +el.value });
        applySettings();
      });
    }
  };
  bind('#set-theme', 'theme');
  bind('#set-board-theme', 'boardTheme');
  bind('#set-piece-style', 'pieceStyle');
  bind('#set-sound', 'sound');
  bind('#set-music', 'music');
  bind('#set-vol-master', 'volMaster');
  bind('#set-vol-music', 'volMusic');
  bind('#set-vol-sfx', 'volSfx');
  bind('#set-animations', 'animations');
  bind('#set-tilt', 'tilt3d');
  bind('#set-legal', 'showLegalMoves');
  bind('#set-coords', 'showCoordinates');
  bind('#set-confirm', 'moveConfirmation');
  bind('#set-warning', 'timerWarningSec', (v) => { settings.timerWarningSec = +v; });
  bind('#set-hints', 'hintsAllowed');
  syncSettingsUI();
}

function syncSettingsUI() {
  const set = (id, v) => { const el = $(id); if (el) el.value = v; };
  const setChk = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
  set('#set-theme', settings.theme);
  set('#set-board-theme', settings.boardTheme);
  set('#set-piece-style', settings.pieceStyle);
  setChk('#set-sound', settings.sound);
  setChk('#set-music', settings.music !== false);
  set('#set-vol-master', settings.volMaster != null ? settings.volMaster : 80);
  set('#set-vol-music', settings.volMusic != null ? settings.volMusic : 55);
  set('#set-vol-sfx', settings.volSfx != null ? settings.volSfx : 85);
  setChk('#set-animations', settings.animations);
  setChk('#set-tilt', settings.tilt3d);
  setChk('#set-legal', settings.showLegalMoves);
  setChk('#set-coords', settings.showCoordinates);
  setChk('#set-confirm', settings.moveConfirmation);
  set('#set-warning', settings.timerWarningSec || 20);
  setChk('#set-hints', settings.hintsAllowed !== false);
}

// ---------------------------------------------------------------------------
// audio unlock (no autoplay before a gesture)
// ---------------------------------------------------------------------------
function bindAudioUnlock() {
  const unlock = () => {
    sound.unlock();
    if (settings.sound && settings.music !== false) sound.startMusic('lobby');
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

// ---------------------------------------------------------------------------
// keyboard shortcuts (game screen)
// ---------------------------------------------------------------------------
function bindKeyboardShortcuts() {
  window.addEventListener('keydown', (e) => {
    if ($('#screen-game').classList.contains('active') === false) return;
    if (e.target.matches('input, textarea, select')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'u' && e.shiftKey) { e.preventDefault(); redoMove(); }
    else if (k === 'u') { e.preventDefault(); undoMove(); }
    else if (k === 'h') { e.preventDefault(); requestHint(); }
    else if (k === 'p') { e.preventDefault(); G.paused ? resumeGame() : pauseGame(); }
    else if (k === 'r') { e.preventDefault(); $('#ctrl-flip').click(); }
    else if (k === 'm') {
      e.preventDefault();
      settings = Storage.saveSettings({ sound: !settings.sound });
      applySettings();
    }
  });
}

// ---------------------------------------------------------------------------
// save / resume
// ---------------------------------------------------------------------------
function autosave() {
  if (!G.engine || G.isPuzzle || G.over) return;
  Storage._set(SAVE_KEY, {
    config: G.config,
    engineState: G.engine.serialize(),
    clockMs: G.clocks ? { ...G.clocks.times } : null,
    history: G.history,
    knownGone: [...G.knownGone],
    orientation: G.orientation,
    hintsUsed: G.hintsUsed,
    startedAt: G.startedAt,
  });
  refreshResumeButton();
}

function clearSave() {
  Storage._set(SAVE_KEY, null);
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  refreshResumeButton();
}

function refreshResumeButton() {
  const btn = $('#resume-btn-home');
  if (btn) btn.style.display = Storage._get(SAVE_KEY, null) ? 'inline-block' : 'none';
}

function resumeSavedGame() {
  const save = Storage._get(SAVE_KEY, null);
  if (!save) { showToast('No saved game.'); return; }
  startGame(save.config);
  clearTimeout(G.aiTimer);
  G.engine.restore(save.engineState);
  G.history = save.history || [];
  G.knownGone = new Set(save.knownGone || []);
  G.orientation = save.orientation || 'red';
  G.hintsUsed = save.hintsUsed || 0;
  G.startedAt = save.startedAt || Date.now();
  if (G.clocks && save.clockMs) {
    CHESS_CONST.PLAYERS.forEach(p => { G.clocks.times[p] = save.clockMs[p]; });
  }
  if (G.engine.status !== 'active') {
    endGame();
    return;
  }
  if (G.clocks) {
    G.clocks.setActive(G.engine.currentPlayer());
    G.clocks.resume();
  }
  G.board.setOrientation(G.orientation);
  applyPanelOrientation(G.orientation);
  G.board.render(G.engine);
  renderMoveHistory();
  updatePanels();
  updateControlsState();
  showScreen('game');
  showToast('Saved game resumed.');
  const next = G.engine.currentPlayer();
  if (G.seats[next] && G.seats[next].type === 'ai') scheduleAIMove();
}

// ---------------------------------------------------------------------------
// invite modal
// ---------------------------------------------------------------------------
function bindInvite() {
  $('#hero-invite-btn').addEventListener('click', showInvite);
  $('#invite-copy').addEventListener('click', () => {
    const code = $('#room-code').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(
      () => showToast('Room code copied.'), () => showToast('Copy failed — code: ' + code));
    else showToast('Code: ' + code);
  });
  $('#invite-share').addEventListener('click', () => {
    const code = $('#room-code').textContent;
    if (navigator.share) {
      navigator.share({ title: 'Four Kings Arena', text: 'Join my 4-player chess room: ' + code }).catch(() => {});
    } else {
      showToast('Sharing is not available here — code: ' + code);
    }
  });
}

function showInvite() {
  const code = 'FK-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  $('#room-code').textContent = code;
  $('#invite-overlay').style.display = 'flex';
  sound.play('click');
}

// ---------------------------------------------------------------------------
// home / history / stats screens
// ---------------------------------------------------------------------------
function renderHome() {
  const profile = Storage.getProfile();
  const stats = $('#home-stats-cards');
  if (stats) {
    stats.innerHTML = `
      <div class="stat-card"><b>${profile.rating}</b><span>Rating</span></div>
      <div class="stat-card"><b>${profile.wins}</b><span>Wins</span></div>
      <div class="stat-card"><b>${profile.gamesPlayed}</b><span>Games</span></div>
      <div class="stat-card"><b>${profile.currentStreak}</b><span>Streak</span></div>`;
  }
  const recent = $('#home-recent-list');
  if (recent) {
    const list = Storage.getHistory().slice(0, 5);
    recent.innerHTML = list.length
      ? list.map(g => `
        <div class="recent-row">
          <b>${g.result === 'win' ? (g.winner ? PLAYER_LABEL[g.winner] + ' won' : 'Win') : 'Draw'}</b>
          <span>${g.moves} moves · ${g.mode} · ${new Date(g.date).toLocaleDateString()}</span>
        </div>`).join('')
      : '<p class="hint">No games yet — start your first battle!</p>';
  }
  const achCount = $('#quick-ach-count');
  if (achCount) {
    const unlocked = ACHIEVEMENTS.filter(a => a.check(getAchievementState())).length;
    achCount.textContent = `${unlocked} / ${ACHIEVEMENTS.length}`;
  }
}

function renderHistoryScreen() {
  const host = $('#history-list');
  if (!host) return;
  const list = Storage.getHistory();
  host.innerHTML = list.length ? list.map(g => `
    <div class="history-row">
      <div>
        <b>${g.result === 'win' ? (g.winner ? PLAYER_LABEL[g.winner] + ' won' : 'Win') : 'Draw'}</b>
        <div class="hint">${g.mode} · level ${g.level} · ${g.minutes}+${g.increment} · ${g.moves} moves · ${new Date(g.date).toLocaleString()}</div>
      </div>
      <button class="btn btn-secondary history-delete" data-id="${g.id}">Delete</button>
    </div>`).join('') : '<p class="hint">No games recorded yet.</p>';
  host.querySelectorAll('.history-delete').forEach(b => {
    b.addEventListener('click', () => {
      Storage.deleteHistoryEntry(b.dataset.id);
      renderHistoryScreen();
      renderHome();
    });
  });
}

function ratingCategory(r) {
  if (r >= 2200) return 'Grandmaster';
  if (r >= 1800) return 'Expert';
  if (r >= 1400) return 'Club player';
  if (r >= 1100) return 'Amateur';
  return 'Beginner';
}

function renderStatsScreen() {
  const profile = Storage.getProfile();
  const nameEl = $('#profile-name');
  if (nameEl && document.activeElement !== nameEl) nameEl.value = profile.name;
  $('#profile-rating').textContent = profile.rating;
  $('#profile-category').textContent = ratingCategory(profile.rating);
  const grid = $('#stats-grid');
  if (grid) {
    grid.innerHTML = `
      <div class="stat-card"><b>${profile.gamesPlayed}</b><span>Games</span></div>
      <div class="stat-card"><b>${profile.wins}</b><span>Wins</span></div>
      <div class="stat-card"><b>${profile.losses}</b><span>Losses</span></div>
      <div class="stat-card"><b>${profile.draws}</b><span>Draws</span></div>
      <div class="stat-card"><b>${profile.bestRating}</b><span>Best rating</span></div>
      <div class="stat-card"><b>${profile.currentStreak}</b><span>Win streak</span></div>`;
  }
  drawStatsChart(profile);
  if (!nameEl.dataset.bound) {
    nameEl.dataset.bound = '1';
    nameEl.addEventListener('change', () => {
      Storage.saveProfile({ name: nameEl.value.trim() || 'Player' });
      showToast('Profile updated.');
    });
  }
}

function drawStatsChart(profile) {
  const svg = $('#stats-chart');
  if (!svg) return;
  const total = Math.max(1, profile.wins + profile.losses + profile.draws);
  const parts = [
    { v: profile.wins, color: '#4de27a', label: 'Wins' },
    { v: profile.losses, color: '#e2564d', label: 'Losses' },
    { v: profile.draws, color: '#c9a227', label: 'Draws' },
  ];
  let x = 0;
  let html = '';
  parts.forEach(p => {
    const w = (p.v / total) * 300;
    html += `<rect x="${x}" y="30" width="${Math.max(0, w)}" height="40" fill="${p.color}"/>`;
    x += w;
  });
  parts.forEach((p, i) => {
    html += `<rect x="${10 + i * 100}" y="92" width="12" height="12" fill="${p.color}"/>` +
      `<text x="${27 + i * 100}" y="102" fill="#999" font-size="12">${p.label} ${p.v}</text>`;
  });
  svg.innerHTML = html;
}

// ---------------------------------------------------------------------------
// help tabs
// ---------------------------------------------------------------------------
function bindHelpTabs() {
  $$('.help-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.help-tab').forEach(t => t.classList.remove('active'));
      $$('.help-pane').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      const pane = document.getElementById('helptab-' + tab.dataset.helptab);
      if (pane) pane.classList.add('active');
      sound.play('click');
    });
  });
}

// ---------------------------------------------------------------------------
// tutorial + puzzles (training.js integration)
// ---------------------------------------------------------------------------
function renderTutorialScreen() {
  const host = $('#tutorial-list');
  if (!host) return;
  host.innerHTML = TRAINING.TUTORIAL.map((t, i) => `
    <div class="tutorial-step">
      <div class="t-num">${i + 1}</div>
      <div class="t-body"><b>${t.title}</b><small>${t.hint || t.theme}</small></div>
      <button class="btn btn-secondary" data-tutorial="${i}">Play</button>
    </div>`).join('');
  host.querySelectorAll('[data-tutorial]').forEach(b => {
    b.addEventListener('click', () => startPuzzle(TRAINING.TUTORIAL[+b.dataset.tutorial], true));
  });
}

function renderPuzzleScreen() {
  const host = $('#puzzle-grid');
  if (!host) return;
  const solved = getSolvedPuzzles();
  host.innerHTML = TRAINING.PUZZLES.map(p => `
    <div class="puzzle-card ${solved.includes(p.id) ? 'solved' : ''}">
      <span class="p-theme">${p.theme} · ${PLAYER_LABEL[p.side]}</span>
      <b>${p.title}</b>
      <div class="p-foot">
        <span class="p-status">${solved.includes(p.id) ? '✓ solved' : (p.goal === 'mate2' ? 'Mate in 2' : p.goal.replace('-', ' '))}</span>
        <button class="btn btn-secondary" data-puzzle="${p.id}">Play</button>
      </div>
    </div>`).join('');
  host.querySelectorAll('[data-puzzle]').forEach(b => {
    b.addEventListener('click', () => {
      const pz = TRAINING.PUZZLES.find(p => p.id === b.dataset.puzzle);
      if (pz) startPuzzle(pz, false);
    });
  });

  const dailyIdx = TRAINING.dailyPuzzleIndex(new Date());
  const daily = TRAINING.PUZZLES[dailyIdx];
  $('#daily-desc').textContent = `Today's study: “${daily.title}” — ${daily.theme}.`;
  $('#daily-btn').onclick = () => startPuzzle(daily, false);
}

function startPuzzle(pz, isTutorial) {
  clearTimeout(G.aiTimer);
  G.isPuzzle = true;
  G.puzzle = pz;
  G.puzzleStep = 0;
  G.over = false;
  G.paused = false;
  G.config = { autoQueen: true, level: 4, preset: 'puzzle', houseRules: { castling: true, enPassant: true }, minutes: 0, incrementSec: 0 };
  G.engine = TRAINING.setupEngine(pz);
  G.seats = {};
  CHESS_CONST.PLAYERS.forEach(c => {
    G.seats[c] = c === pz.side ? { type: 'human', name: 'You' } : { type: 'off', name: '—' };
  });
  G.history = [];
  G.knownGone = new Set();
  G.undoStack = [];
  G.redoStack = [];
  G.clocks = null;
  G.orientation = pz.side;
  G.startedAt = Date.now();

  buildBoard(true);
  buildPanels();
  renderMoveHistory();
  updatePanels();
  $('#result-overlay').style.display = 'none';
  showScreen('game');
  showToast((isTutorial ? 'Tutorial: ' : 'Puzzle: ') + pz.title + ' — ' + pz.hint);
}

function handlePuzzleMove(move, promo) {
  const pz = G.puzzle;
  const res = TRAINING.checkMove(G.engine, pz, move, G.puzzleStep);
  if (res.status === 'wrong') {
    sound.play('illegal');
    showToast(res.message);
    return;
  }
  G.history.push(G.engine.moveHistory[G.engine.moveHistory.length - 1]);
  G.board.animateMove(move.from, move.to, () => G.board.sync(G.engine));
  sound.play(move.capture ? 'capture' : 'move');
  renderMoveHistory();

  if (res.status === 'solved') {
    sound.play('victory');
    markPuzzleSolved(pz.id);
    showToast(res.message || 'Solved! Well played.');
    openChoiceModal({
      title: '🎉 Solved!',
      text: res.message || 'You found the solution.',
      choices: [
        { label: 'Next puzzle', primary: true, onClick: () => { showScreen('puzzles'); } },
        { label: 'Replay', onClick: () => startPuzzle(pz, false) },
      ],
    });
    return;
  }
  // 'continue' — mate2 first move played; let the defence reply, then step 2
  G.puzzleStep = 1;
  const defence = TRAINING.defenceMove(G.engine, pz);
  if (defence) {
    setTimeout(() => {
      if (!G.isPuzzle || G.puzzle !== pz) return;
      G.engine.makeMove(defence, defence.promotes ? 'Q' : null);
      G.history.push(G.engine.moveHistory[G.engine.moveHistory.length - 1]);
      G.board.animateMove(defence.from, defence.to, () => G.board.sync(G.engine));
      sound.play('move');
      renderMoveHistory();
      if (!G.engine.isActive(pz.target)) {
        // target eliminated by the forced reply (ruleset: stalemate eliminates)
        markPuzzleSolved(pz.id);
        showToast('The forced reply was fatal — target eliminated. Solved!');
      } else {
        showToast(res.message || pz.midHint || 'Continue — finish it.');
      }
    }, 550);
  } else {
    showToast(res.message || 'Continue — find the next move.');
  }
}

function getSolvedPuzzles() {
  return Storage._get(PUZZLES_KEY, []) || [];
}

function markPuzzleSolved(id) {
  const list = getSolvedPuzzles();
  if (!list.includes(id)) {
    list.push(id);
    Storage._set(PUZZLES_KEY, list);
    const st = getAchievementState();
    st.puzzlesSolved = TRAINING.PUZZLES.filter(p => list.includes(p.id)).length;
    if (TRAINING.PUZZLES.every(p => list.includes(p.id))) st.allPuzzles = true;
    saveAchievementState(st);
    renderAchievementsScreen();
    renderPuzzleScreen();
  }
}

// ---------------------------------------------------------------------------
// achievements
// ---------------------------------------------------------------------------
function getAchievementState() {
  return Storage._get('fka:ach', {}) || {};
}
function saveAchievementState(st) {
  Storage._set('fka:ach', st);
}

const ACHIEVEMENTS = [
  { id: 'first_win', icon: '🥇', name: 'First Victory', desc: 'Win your first game', check: s => (s.wins || 0) >= 1 },
  { id: 'hat_trick', icon: '🎩', name: 'Hat Trick', desc: 'Win 3 games', check: s => (s.wins || 0) >= 3 },
  { id: 'conqueror', icon: '👑', name: 'Conqueror', desc: 'Win 10 games', check: s => (s.wins || 0) >= 10 },
  { id: 'veteran', icon: '🛡️', name: 'Veteran', desc: 'Play 25 games', check: s => (s.games || 0) >= 25 },
  { id: 'puzzle_5', icon: '🔍', name: 'Sharp Eye', desc: 'Solve 5 puzzles', check: s => (s.puzzlesSolved || 0) >= 5 },
  { id: 'puzzle_all', icon: '🧠', name: 'Tactical Genius', desc: 'Solve all 15 puzzles', check: s => !!s.allPuzzles },
  { id: 'student', icon: '🎓', name: 'Diligent Student', desc: 'Solve any tutorial step', check: s => (s.puzzlesSolved || 0) >= 1 },
  { id: 'no_hints', icon: '💡', name: 'Self-Reliant', desc: 'Win a game without hints', check: s => (s.hintFreeWins || 0) >= 1 },
  { id: 'blitz', icon: '⚡', name: 'Lightning Victory', desc: 'Win in under 24 moves', check: s => (s.fastWins || 0) >= 1 },
  { id: 'streak_5', icon: '🔥', name: 'On Fire', desc: '5-game win streak', check: s => (s.bestStreak || 0) >= 5 },
  { id: 'diplomat', icon: '🤝', name: 'Diplomat', desc: 'Finish a drawn game', check: s => (s.draws || 0) >= 1 },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'Play 4 different modes', check: s => (s.modesPlayed || []).length >= 4 },
];

function renderAchievementsScreen() {
  const host = $('#ach-grid');
  if (!host) return;
  const st = getAchievementState();
  const unlocked = ACHIEVEMENTS.filter(a => a.check(st)).length;
  $('#ach-summary').textContent = `${unlocked} of ${ACHIEVEMENTS.length} unlocked.`;
  host.innerHTML = ACHIEVEMENTS.map(a => {
    const got = a.check(st);
    return `<div class="ach-card ${got ? 'unlocked' : ''}">
      <div class="a-icon">${a.icon}</div>
      <div><b>${a.name}</b><small>${a.desc}</small></div>
    </div>`;
  }).join('');
}

// ---------------------------------------------------------------------------
// ranking
// ---------------------------------------------------------------------------
function renderRankingScreen() {
  const host = $('#rank-list');
  if (!host) return;
  const profile = Storage.getProfile();
  const rows = [
    ...ARENA_CHAMPIONS.map(a => ({ name: a.name, sub: PLAYER_LABEL[a.color] + ' champion', rating: a.rating, me: false })),
    { name: profile.name, sub: 'You', rating: profile.rating, me: true },
  ].sort((a, b) => b.rating - a.rating);
  host.innerHTML = rows.map((r, i) => `
    <div class="rank-row ${r.me ? 'me' : ''}">
      <div class="r-pos">${i === 0 ? '👑' : i + 1}</div>
      <div class="r-name"><b>${r.name}</b><div class="hint">${r.sub}</div></div>
      <div class="r-rating">${r.rating}</div>
    </div>`).join('');
}

// ---------------------------------------------------------------------------
// PWA: service worker, install prompt, app-mode flags, Android back button
// ---------------------------------------------------------------------------

let deferredInstallPrompt = null;

function isStandalone() {
  return (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches) ||
    (typeof navigator !== 'undefined' && navigator.standalone === true);
}

function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // file:// (opened straight from disk) cannot host a worker — skip quietly.
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js', { scope: './' }).catch(() => { /* offline install unavailable */ });
  });
}

function bindInstallPrompt() {
  const card = $('#install-card');
  const btn = $('#install-btn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (card) card.classList.add('show');
  });
  if (btn) {
    btn.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        try { await deferredInstallPrompt.userChoice; } catch (err) { /* dismissed */ }
        deferredInstallPrompt = null;
        if (card) card.classList.remove('show');
        return;
      }
      // iOS Safari and browsers without the prompt: explain the manual route.
      const hint = $('#install-hint');
      if (hint) {
        hint.textContent = /iPhone|iPad|iPod/i.test(navigator.userAgent)
          ? 'Tap Share ➜ “Add to Home Screen” to install.'
          : 'Open the browser menu ➜ “Install app” / “Add to Home screen”.';
      }
      showToast('Use your browser menu to install this app.');
    });
  }
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (card) card.classList.remove('show');
    showToast('Four Kings Arena installed.');
  });
  // iOS has no prompt event: show the card so the user can follow the hint.
  if (card && /iPhone|iPad|iPod/i.test(navigator.userAgent) && !isStandalone()) {
    card.classList.add('show');
  }
}

/**
 * Android hardware back button / browser history. Every in-app navigation
 * pushes one history entry, so BACK always means "go up one level" instead of
 * closing the installed app: overlays close first, then the game returns to
 * the menu, and only the home screen lets the app exit.
 */
function bindBackNavigation() {
  if (typeof history === 'undefined' || !history.pushState) return;
  try {
    history.replaceState({ fka: 'home' }, '');
  } catch (e) { return; }

  const overlayOpen = () => $$('.modal-overlay').some(o => o.style.display === 'flex');
  const sheetOpen = () => {
    const sh = $('#ctrl-sheet');
    return !!(sh && sh.classList.contains('open'));
  };
  const closeTopOverlay = () => {
    const open = $$('.modal-overlay').filter(o => o.style.display === 'flex');
    if (!open.length) return false;
    const top = open[open.length - 1];
    top.style.display = 'none';
    if (top.id === 'pause-overlay' && G.paused && G.engine && !G.over) resumeGame();
    return true;
  };

  // Android only ever needs ONE guard entry: BACK is handled locally (close
  // the top overlay / sheet, then leave the game, then the lobby) and the
  // guard is re-armed whenever the app returns to a rest state. Pushing on
  // every DOM change would fight MutationObservers and trap the user.
  let guardArmed = false;
  const arm = () => {
    if (guardArmed) return;
    try {
      history.pushState({ fka: 'guard' }, '');
      guardArmed = true;
    } catch (e) { /* ignore */ }
  };
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-nav], .modal-overlay, #ctrl-sheet')) arm();
  }, true);

  window.addEventListener('popstate', () => {
    guardArmed = false;
    if (sheetOpen()) { closeControlSheet(); arm(); return; }
    if (closeTopOverlay()) { arm(); return; }
    const gameActive = $('#screen-game').classList.contains('active');
    if (gameActive) {
      if (G.engine && !G.over && !G.isPuzzle) pauseGame();
      showScreen('home');
      arm();
      return;
    }
    // Any other screen: BACK returns to the lobby rather than exiting.
    if (!$('#screen-home').classList.contains('active')) {
      showScreen('home');
      arm();
    }
  });
}

// ---------------------------------------------------------------------------
// go
// ---------------------------------------------------------------------------
if (typeof window !== 'undefined') {
  // Small debug/test handle (read-only references) — handy for QA tooling.
  window.FKA = {
    get G() { return G; },
    get sound() { return sound; },
    get settings() { return settings; },
    PRESETS,
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
