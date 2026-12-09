/**
 * tests/ai.test.js — AI legality + behaviour tests (run with node).
 */
'use strict';
const { ChessEngine, CHESS_CONST } = require('../js/chess-engine.js');
const { ChessAI, AI_LEVELS } = require('../js/ai.js');

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error('FAIL:', name); }
}

function legalContains(engine, player, move) {
  return engine.allLegalMoves(player).some(m =>
    m.from[0] === move.from[0] && m.from[1] === move.from[1] &&
    m.to[0] === move.to[0] && m.to[1] === move.to[1]);
}

// 1. Four levels exist with the requested names.
eqNames();
function eqNames() {
  ok(AI_LEVELS.length === 4, 'exactly 4 AI levels');
  ok(AI_LEVELS.map(l => l.name).join(',') === 'Beginner,Easy,Medium,Expert',
    'levels named Beginner/Easy/Medium/Expert');
}

// 2. Every level returns a legal move from the start position.
for (const lvl of [1, 2, 3, 4]) {
  const e = new ChessEngine();
  const ai = new ChessAI(lvl);
  const mv = ai.chooseMove(e, 'red');
  ok(mv && legalContains(e, 'red', mv), `level ${lvl} chooses a legal opening move`);
}

// 3. Every level stays legal through a mixed-AI game (60 plies).
{
  const e = new ChessEngine();
  const ais = { red: new ChessAI(4), blue: new ChessAI(2), yellow: new ChessAI(3), green: new ChessAI(1) };
  let plies = 0, illegal = 0, crashes = 0;
  while (e.status === 'active' && plies < 60) {
    const p = e.currentPlayer();
    let mv = null;
    try { mv = ais[p].chooseMove(e, p); } catch (err) { crashes++; console.error(err); break; }
    if (!mv) break;
    if (!legalContains(e, p, mv)) { illegal++; break; }
    e.makeMove(mv, mv.promotion);
    plies++;
  }
  ok(crashes === 0, 'mixed-AI game: no exceptions');
  ok(illegal === 0, 'mixed-AI game: every chosen move was legal');
  ok(plies >= 25 || e.status === 'finished', `mixed-AI game sustained ${plies} plies (status ${e.status})`);
}

// 4. Easy/Medium/Expert grab a free queen; Expert delivers mate-in-1.
{
  // Free queen: yellow queen at (5,5) en prise to red rook at (5,8)? path clear.
  const setup = () => {
    const e = new ChessEngine();
    e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
    e.grid[5][5] = { type: 'Q', player: 'yellow', moved: true, id: 1 };
    e.grid[5][8] = { type: 'R', player: 'red', moved: true, id: 2 };
    e.grid[13][3] = { type: 'K', player: 'red', moved: true, id: 3 };
    e.grid[0][10] = { type: 'K', player: 'yellow', moved: true, id: 4 };
    e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 5 };
    e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
    e.turnIndex = 0;
    return e;
  };
  for (const lvl of [2, 3, 4]) {
    const e = setup();
    const mv = new ChessAI(lvl).chooseMove(e, 'red');
    ok(mv && mv.to[0] === 5 && mv.to[1] === 5, `level ${lvl} captures the hanging queen`);
  }
  // Beginner with the same chance semantics: run a few trials, expect >50% capture over trials.
  let took = 0;
  for (let i = 0; i < 12; i++) {
    const e = setup();
    const mv = new ChessAI(1).chooseMove(e, 'red');
    if (mv && mv.to[0] === 5 && mv.to[1] === 5) took++;
  }
  ok(took >= 6, `Beginner takes the free queen often (${took}/12)`);
}

// 5. Expert finds the mate-in-1.
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[3][5] = { type: 'K', player: 'yellow', moved: true, id: 1 };
  e.grid[2][10] = { type: 'R', player: 'red', moved: true, id: 7 };
  e.grid[4][10] = { type: 'R', player: 'red', moved: true, id: 8 };
  e.grid[6][4] = { type: 'R', player: 'red', moved: true, id: 10 };
  e.grid[6][8] = { type: 'R', player: 'red', moved: true, id: 9 };
  e.grid[13][3] = { type: 'K', player: 'red', moved: true, id: 4 };
  e.grid[8][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  e.turnIndex = 0;
  const mv = new ChessAI(4).chooseMove(e, 'red');
  ok(mv && mv.from[0] === 6 && mv.from[1] === 8 && mv.to[0] === 3 && mv.to[1] === 8,
    'Expert finds the mating rook lift');
  const rec = e.makeMove(mv);
  ok(rec && e.eliminated.has('yellow'), 'Expert move actually mates');
}

// 6. AI responds to check: move the king out.
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[7][7] = { type: 'K', player: 'red', moved: true, id: 1 };
  e.grid[7][11] = { type: 'R', player: 'yellow', moved: true, id: 2 };
  e.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e.turnIndex = 0;
  ok(e.isInCheck('red'), 'red is in check');
  for (const lvl of [1, 2, 3, 4]) {
    const mv = new ChessAI(lvl).chooseMove(e, 'red');
    ok(mv && mv.from[0] === 7 && mv.from[1] === 7, `level ${lvl} answers check with the king`);
    const undo = e._applyRaw(mv);
    ok(!e.isInCheck('red'), `level ${lvl} escapes check`);
    e._undoRaw(undo);
  }
}

// 7. Promotion: AI returns a promotion choice.
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[7][4] = { type: 'P', player: 'red', moved: true, id: 1 };
  e.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e.turnIndex = 0;
  const mv = new ChessAI(3).chooseMove(e, 'red');
  ok(mv && mv.promotion && ['Q', 'R', 'B', 'N'].includes(mv.promotion), 'AI picks a promotion piece');
  const rec = e.makeMove(mv, mv.promotion);
  ok(rec && rec.promoted, 'AI promotion applied');
}

// 8. Hint analysis returns a move + reason.
{
  const e = new ChessEngine();
  const ai = new ChessAI(3);
  const hint = ai.analyze(e, 'red');
  ok(hint && hint.move && typeof hint.reason === 'string' && hint.reason.length > 4, 'analyze() gives move + reason');
  ok(legalContains(e, 'red', hint.move), 'hint move is legal');
}

// 9. No legal moves → null (never throws).
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[3][5] = { type: 'K', player: 'yellow', moved: true, id: 1 };
  e.grid[2][4] = { type: 'R', player: 'red', moved: true, id: 2 };
  e.grid[4][4] = { type: 'R', player: 'red', moved: true, id: 3 };
  e.grid[2][6] = { type: 'R', player: 'red', moved: true, id: 4 };
  e.grid[4][6] = { type: 'R', player: 'red', moved: true, id: 5 };
  e.grid[5][4] = { type: 'R', player: 'red', moved: true, id: 6 };
  e.grid[5][6] = { type: 'R', player: 'red', moved: true, id: 7 };
  e.grid[13][3] = { type: 'K', player: 'red', moved: true, id: 8 };
  e.grid[8][13] = { type: 'K', player: 'green', moved: true, id: 9 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 10 };
  e.turnIndex = 2;
  ok(e.allLegalMoves('yellow').length === 0, 'yellow has no moves in the net');
  ok(new ChessAI(4).chooseMove(e, 'yellow') === null, 'AI returns null with no legal moves');
}

console.log(`\nai tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
