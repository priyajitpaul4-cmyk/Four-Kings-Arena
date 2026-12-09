/**
 * tests/engine.test.js — FOUR KINGS ARENA engine tests (run with node).
 * Covers board geometry, starting armies, movement rules, captures,
 * castling, en passant, promotion, check/mate/stalemate, elimination,
 * draws, serialization, and turn order.
 */
'use strict';
const { ChessEngine, CHESS_CONST } = require('../js/chess-engine.js');

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; }
  else { failed++; console.error('FAIL:', name); }
}
function eq(a, b, name) {
  const s = JSON.stringify(a), t = JSON.stringify(b);
  if (s === t) { passed++; }
  else { failed++; console.error('FAIL:', name, '\n  got:', s, '\n  want:', t); }
}
function findPiece(engine, player, type, nth = 0) {
  let seen = 0;
  for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) {
    const p = engine.grid[r][c];
    if (p && p.player === player && p.type === type) {
      if (seen === nth) return [r, c];
      seen++;
    }
  }
  return null;
}

// ---------------------------------------------------------------- geometry
{
  let count = 0;
  for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) if (CHESS_CONST.isValidCell(r, c)) count++;
  ok(count === 160, 'board has exactly 160 valid squares');
  ok(!CHESS_CONST.isValidCell(0, 0) && !CHESS_CONST.isValidCell(2, 2), 'top-left 3x3 corner removed');
  ok(!CHESS_CONST.isValidCell(0, 13) && !CHESS_CONST.isValidCell(2, 11), 'top-right corner removed');
  ok(!CHESS_CONST.isValidCell(13, 0) && !CHESS_CONST.isValidCell(11, 2), 'bottom-left corner removed');
  ok(!CHESS_CONST.isValidCell(13, 13) && !CHESS_CONST.isValidCell(11, 11), 'bottom-right corner removed');
  ok(CHESS_CONST.isValidCell(0, 3) && CHESS_CONST.isValidCell(13, 10) && CHESS_CONST.isValidCell(3, 0) && CHESS_CONST.isValidCell(10, 13), 'arm tips valid');
  ok(CHESS_CONST.isValidCell(7, 7) && CHESS_CONST.isValidCell(6, 6), 'center valid');
}

// ---------------------------------------------------------------- starting position
{
  const e = new ChessEngine();
  let total = 0;
  const per = { red: {}, blue: {}, yellow: {}, green: {} };
  for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) {
    const p = e.grid[r][c];
    if (!p) continue;
    total++;
    per[p.player][p.type] = (per[p.player][p.type] || 0) + 1;
    ok(CHESS_CONST.isValidCell(r, c), `piece on valid cell ${r},${c}`);
  }
  ok(total === 64, 'exactly 64 pieces at start');
  for (const pl of CHESS_CONST.PLAYERS) {
    const comp = per[pl];
    ok(comp.R === 2 && comp.N === 2 && comp.B === 2 && comp.Q === 1 && comp.K === 1 && comp.P === 8,
      `${pl} army composition: ${JSON.stringify(comp)}`);
    ok(comp.R + comp.N + comp.B + comp.Q + comp.K + comp.P === 16, `${pl} has 16 pieces`);
  }
  // Reference arrangement (verified against the reference screenshot).
  eq([...Array(8)].map((_, i) => e.grid[0][3 + i].type).join(''), 'RNBKQBNR', 'yellow back rank viewer L-R');
  eq([...Array(8)].map((_, i) => e.grid[13][3 + i].type).join(''), 'RNBQKBNR', 'red back rank viewer L-R');
  eq([...Array(8)].map((_, i) => e.grid[3 + i][0].type).join(''), 'RNBQKBNR', 'blue back rank viewer T-B');
  eq([...Array(8)].map((_, i) => e.grid[3 + i][13].type).join(''), 'RNBQKBNR', 'green back rank viewer T-B');
  for (let c = 3; c <= 10; c++) {
    ok(e.grid[1][c].type === 'P' && e.grid[1][c].player === 'yellow', 'yellow pawns on row 1');
    ok(e.grid[12][c].type === 'P' && e.grid[12][c].player === 'red', 'red pawns on row 12');
  }
  for (let r = 3; r <= 10; r++) {
    ok(e.grid[r][1].type === 'P' && e.grid[r][1].player === 'blue', 'blue pawns on col 1');
    ok(e.grid[r][12].type === 'P' && e.grid[r][12].player === 'green', 'green pawns on col 12');
  }
  ok(e.currentPlayer() === 'red', 'red moves first');
}

// ---------------------------------------------------------------- turn order
{
  const e = new ChessEngine();
  const order = [];
  for (let i = 0; i < 8; i++) {
    order.push(e.currentPlayer());
    const moves = e.allLegalMoves(e.currentPlayer());
    e.makeMove(moves[0]);
  }
  eq(order, ['red', 'blue', 'yellow', 'green', 'red', 'blue', 'yellow', 'green'], 'turn order clockwise');
}

// ---------------------------------------------------------------- pawn movement
{
  const e = new ChessEngine();
  // Red pawn d2 (12,6): forward is up.
  let moves = e.legalMovesForPiece(12, 6);
  eq(moves.map(m => m.to).sort(), [[10, 6], [11, 6]].sort(), 'red pawn single + double step');
  // Move red pawn up one, then blue, etc. Test captures on a crafted board.
  const e2 = new ChessEngine();
  e2.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e2.grid[8][5] = { type: 'P', player: 'red', moved: true, id: 900 };
  e2.grid[7][4] = { type: 'P', player: 'blue', moved: true, id: 901 };
  e2.grid[7][6] = { type: 'N', player: 'green', moved: true, id: 902 };
  e2.grid[13][3] = { type: 'K', player: 'red', moved: true, id: 903 };
  e2.grid[0][10] = { type: 'K', player: 'yellow', moved: true, id: 904 };
  e2.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 905 };
  e2.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 906 };
  moves = e2.legalMovesForPiece(8, 5);
  const tos = moves.map(m => `${m.to[0]},${m.to[1]}${m.capture ? 'x' : ''}`);
  ok(tos.includes('7,4x') && tos.includes('7,6x') && tos.includes('7,5'), 'red pawn captures diagonally forward only');
  // Blue pawn advances +col.
  const e3 = new ChessEngine();
  moves = e3.legalMovesForPiece(6, 1);
  eq(moves.map(m => m.to).sort(), [[6, 2], [6, 3]].sort(), 'blue pawn steps +col incl. double');
}

// ---------------------------------------------------------------- knight / sliders / king
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[5][5] = { type: 'N', player: 'red', moved: true, id: 1 };
  e.grid[13][3] = { type: 'K', player: 'red', moved: true, id: 2 };
  e.grid[0][10] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  let moves = e.legalMovesForPiece(5, 5);
  eq(moves.length, 8, 'knight at (5,5) has 8 moves');
  // Knight jumping the corner void: knight at (4,2) can reach (2,1)? (2,1) invalid; (3,0) valid — jumps over void.
  e.grid[5][5] = null;
  e.grid[4][2] = { type: 'N', player: 'red', moved: true, id: 6 };
  moves = e.legalMovesForPiece(4, 2);
  ok(moves.some(m => m.to[0] === 3 && m.to[1] === 0), 'knight leaps over removed corner onto (3,0)');
  ok(moves.every(m => CHESS_CONST.isValidCell(m.to[0], m.to[1])), 'knight never lands on removed squares');
  // Bishop path through the cross: from (4,4) diagonal toward (0,0) stops at (3,3)... (2,2) is invalid so path blocked.
  e.grid[4][2] = null;
  e.grid[4][4] = { type: 'B', player: 'red', moved: true, id: 7 };
  moves = e.legalMovesForPiece(4, 4);
  ok(!moves.some(m => m.to[0] === 1 && m.to[1] === 1), 'bishop cannot slide through removed corner');
  ok(moves.some(m => m.to[0] === 3 && m.to[1] === 3), 'bishop stops at last valid diagonal square');
  // Rook slides along rows/cols until blocked.
  e.grid[4][4] = { type: 'R', player: 'red', moved: true, id: 8 };
  e.grid[4][8] = { type: 'P', player: 'blue', moved: true, id: 9 };
  moves = e.legalMovesForPiece(4, 4);
  ok(moves.some(m => m.to[0] === 4 && m.to[1] === 8 && m.capture), 'rook captures first blocker');
  ok(!moves.some(m => m.to[0] === 4 && m.to[1] === 9), 'rook cannot jump over blocker');
  // King single steps.
  e.grid[4][4] = { type: 'K', player: 'red', moved: true, id: 10 };
  e.grid[13][3] = null;
  moves = e.legalMovesForPiece(4, 4);
  eq(moves.length, 8, 'king at (4,4) has 8 moves');
}

// ---------------------------------------------------------------- check / self-check prevention
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[7][7] = { type: 'K', player: 'red', moved: true, id: 1 };
  e.grid[7][10] = { type: 'R', player: 'yellow', moved: true, id: 2 };
  e.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e.turnIndex = 0;
  ok(e.isInCheck('red'), 'red in check from yellow rook');
  // Any move leaving the king on the file is illegal; blocking or moving king is fine.
  const moves = e.allLegalMoves('red');
  ok(moves.length > 0, 'red has legal moves in check');
  ok(moves.every(m => m.from[0] === 7 && m.from[1] === 7), 'only king moves legal when alone in check');
  // Pinned piece cannot move off the line.
  e.grid[7][7] = { type: 'K', player: 'red', moved: true, id: 1 };
  e.grid[7][8] = { type: 'P', player: 'red', moved: true, id: 6 };
  e.grid[7][10] = { type: 'R', player: 'yellow', moved: true, id: 2 };
  const pawnMoves = e.legalMovesForPiece(7, 8);
  eq(pawnMoves, [], 'pinned pawn has no legal moves');
}

// ---------------------------------------------------------------- checkmate & elimination
{
  // Crafted mate: yellow king (3,5). Red rooks cover rows 2 & 4 from
  // (2,10)/(4,10) and col 4 from (6,4). A final rook slide (6,8)->(3,8)
  // gives check along row 3 and closes the only escape (3,6).
  const e2 = new ChessEngine();
  e2.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e2.grid[3][5] = { type: 'K', player: 'yellow', moved: true, id: 1 };
  e2.grid[2][10] = { type: 'R', player: 'red', moved: true, id: 7 };
  e2.grid[4][10] = { type: 'R', player: 'red', moved: true, id: 8 };
  e2.grid[6][4] = { type: 'R', player: 'red', moved: true, id: 10 };
  e2.grid[6][8] = { type: 'R', player: 'red', moved: true, id: 9 };
  e2.grid[13][3] = { type: 'K', player: 'red', moved: true, id: 4 };
  e2.grid[8][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e2.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  e2.turnIndex = 0;
  ok(!e2.isInCheck('yellow'), 'yellow not in check before the final move');
  ok(e2.allLegalMoves('yellow').length > 0, 'yellow not yet mated (can escape to (3,6))');
  const rec = e2.makeMove({ from: [6, 8], to: [3, 8] });
  ok(rec && rec.piece === 'R', 'red plays the mating move');
  ok(e2.eliminated.has('yellow'), 'mated yellow eliminated');
  ok(e2.resigned.size === 0, 'elimination reason is checkmate not resign');
  ok(e2.status === 'active', 'game continues after one elimination (3 players left)');
  ok(e2.findKing('yellow') !== null, 'dead king remains on board');
  ok(!e2.isActive('yellow'), 'yellow inactive');
  // Dead army is inert: pieces do not attack.
  ok(!e2.isSquareAttacked(3, 4, 'yellow'), 'dead army pieces do not attack');
  // Last player standing wins.
  e2.makeMove(e2.allLegalMoves(e2.currentPlayer())[0]);
  e2.resign('blue');
  e2.resign('green');
  ok(e2.status === 'finished' && e2.winner === 'red', 'last active player wins');
}

// ---------------------------------------------------------------- stalemate eliminates
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  // Yellow king (3,5) stalemated: not in check, but every square covered.
  e.grid[3][5] = { type: 'K', player: 'yellow', moved: true, id: 1 };
  e.grid[2][5] = { type: 'R', player: 'red', moved: true, id: 2 };   // row 2
  e.grid[4][5] = { type: 'R', player: 'red', moved: true, id: 3 };   // row 4
  e.grid[5][4] = { type: 'R', player: 'red', moved: true, id: 4 };   // col 4
  e.grid[5][6] = { type: 'R', player: 'red', moved: true, id: 5 };   // col 6
  e.grid[13][3] = { type: 'K', player: 'red', moved: true, id: 6 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 7 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 8 };
  // King at (3,5): attacked? rows 2,4 attack cols... (2,5) attacks row 2 and col 5. Hmm (2,5) covers (3,5) via col 5!
  // Move rooks off col 5: use (2,3) covering row 2? That doesn't cover (2,4)... let me use bishops-free simple net:
  e.grid[2][5] = null; e.grid[4][5] = null;
  e.grid[2][4] = { type: 'R', player: 'red', moved: true, id: 9 };  // covers row 2 and col 4
  e.grid[4][4] = { type: 'R', player: 'red', moved: true, id: 10 }; // covers row 4 and col 4 — wait this covers (3,4) twice ok
  e.grid[2][6] = { type: 'R', player: 'red', moved: true, id: 11 }; // covers row 2 and col 6
  e.grid[4][6] = { type: 'R', player: 'red', moved: true, id: 12 }; // covers row 4 and col 6
  // Now: (3,5) attacked? col 5 by nothing (rooks on 4 and 6), row 3 by nothing. NOT in check ✓.
  // (2,4) covered(row 2 ✓), (2,5) row 2 ✓, (2,6) row 2 ✓ (and occupied... it's red's rook — capturable? (2,6) red rook: king could capture it if not defended — defended by (4,6)? col 6 ✓ defended), (3,4) col 4 ✓, (3,6) col 6 ✓, (4,4) row 4 ✓ defended by (2,4) col 4, (4,5) row 4 ✓, (4,6) row 4 ✓ defended by (2,6).
  ok(!e.isInCheck('yellow'), 'yellow not in check (stalemate setup)');
  eq(e.allLegalMoves('yellow'), [], 'yellow stalemated');
  e.turnIndex = 2;
  const rec = e.makeMove({ from: [13, 3], to: [13, 4] }); // red king shuffle to pass turn
  void rec;
  ok(e.eliminated.has('yellow'), 'stalemated player eliminated');
}

// ---------------------------------------------------------------- castling
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[13][7] = { type: 'K', player: 'red', moved: false, id: 1 };
  e.grid[13][3] = { type: 'R', player: 'red', moved: false, id: 2 };
  e.grid[13][10] = { type: 'R', player: 'red', moved: false, id: 3 };
  e.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 4 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  e.turnIndex = 0;
  const moves = e.legalMovesForPiece(13, 7);
  const castles = moves.filter(m => m.castle);
  eq(castles.map(m => m.castle).sort(), ['K', 'Q'], 'red can castle both wings');
  // Short wing: king col 7 -> 9, rook col 10 -> 8.
  const kk = castles.find(m => m.castle === 'K');
  eq(kk.to, [13, 9], 'O-O king destination');
  e.makeMove(kk);
  eq(e.grid[13][9] && e.grid[13][9].type, 'K', 'king landed after O-O');
  eq(e.grid[13][8] && e.grid[13][8].type, 'R', 'rook hopped beside king after O-O');
  ok(e.grid[13][10] === null, 'old rook square empty');
  // Castling right lost after king moved.
  ok(!e.legalMovesForPiece(13, 9).some(m => m.castle), 'no castling after king has moved');
  // Cannot castle through check.
  const e2 = new ChessEngine();
  e2.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e2.grid[13][7] = { type: 'K', player: 'red', moved: false, id: 1 };
  e2.grid[13][10] = { type: 'R', player: 'red', moved: false, id: 3 };
  e2.grid[11][8] = { type: 'R', player: 'yellow', moved: true, id: 7 }; // attacks (13,8) transit square
  e2.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 4 };
  e2.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e2.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  e2.turnIndex = 0;
  ok(!e2.legalMovesForPiece(13, 7).some(m => m.castle === 'K'), 'cannot castle through attacked square');
  // House rule off.
  const e3 = new ChessEngine({ houseRules: { castling: false, enPassant: true } });
  e3.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e3.grid[13][7] = { type: 'K', player: 'red', moved: false, id: 1 };
  e3.grid[13][10] = { type: 'R', player: 'red', moved: false, id: 3 };
  e3.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 4 };
  e3.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e3.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  eq(e3.legalMovesForPiece(13, 7).filter(m => m.castle), [], 'castling disabled by house rule');
}

// ---------------------------------------------------------------- en passant
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[10][5] = { type: 'P', player: 'red', moved: true, id: 1 };
  e.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e.grid[1][5] = { type: 'P', player: 'yellow', moved: true, id: 3 };
  e.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 4 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  e.turnIndex = 2;
  // Yellow double-steps its pawn from (1,5) to (3,5).
  const m = e.allLegalMoves('yellow').find(x => x.double && x.to[0] === 3 && x.to[1] === 5);
  ok(!!m, 'yellow pawn can double-step');
  e.makeMove(m);
  ok(!!e.enPassant, 'en passant right set after double step');
  // Red's pawn at (3,5) is adjacent to the skipped square. Craft anew:
  const e2 = new ChessEngine();
  e2.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e2.grid[3][5] = { type: 'P', player: 'red', moved: true, id: 1 };
  e2.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e2.grid[1][6] = { type: 'P', player: 'yellow', moved: false, id: 3 };
  e2.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 4 };
  e2.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e2.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  e2.turnIndex = 2;
  const dm = e2.allLegalMoves('yellow').find(x => x.double && x.to[0] === 3 && x.to[1] === 6);
  ok(!!dm, 'yellow pawn double-steps beside red pawn');
  e2.makeMove(dm);
  ok(!!e2.enPassant && e2.enPassant.target[0] === 2 && e2.enPassant.target[1] === 6, 'ep target is skipped square');
  // Green and blue could also take; red (next-ish) can take now.
  const ep = e2.allLegalMoves('red').find(x => x.enPassant);
  ok(!!ep && ep.to[0] === 2 && ep.to[1] === 6, 'red can capture en passant onto (2,6)');
  e2.makeMove(ep);
  ok(e2.grid[3][6] === null, 'ep victim removed from its square');
  ok(e2.grid[2][6] && e2.grid[2][6].player === 'red', 'red pawn landed on skipped square');
  ok(e2.capturedPieces.red.includes('P:yellow'), 'ep capture recorded');
  // Right expires one full round later (when the double-mover is next to move).
  const e3 = new ChessEngine();
  e3.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e3.grid[3][5] = { type: 'P', player: 'red', moved: true, id: 1 };
  e3.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e3.grid[1][6] = { type: 'P', player: 'yellow', moved: false, id: 3 };
  e3.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 4 };
  e3.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 5 };
  e3.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 6 };
  e3.turnIndex = 2;
  e3.makeMove(e3.allLegalMoves('yellow').find(x => x.double && x.to[0] === 3 && x.to[1] === 6));
  // Turn order after yellow is green, red, blue, then yellow again.
  e3.makeMove({ from: [3, 13], to: [4, 13] }); // green king
  ok(!!e3.enPassant, 'ep right alive on green\'s turn');
  e3.makeMove({ from: [13, 7], to: [13, 8] }); // red king
  ok(!!e3.enPassant, 'ep right alive on red\'s turn');
  e3.makeMove({ from: [10, 0], to: [9, 0] });  // blue king
  ok(e3.enPassant === null, 'ep right expires when the double-mover is to move again');
}

// ---------------------------------------------------------------- promotion
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[7][4] = { type: 'P', player: 'red', moved: true, id: 1 }; // one step from rank-8 line (row 6)
  e.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e.turnIndex = 0;
  ok(e.isPromotion({ from: [7, 4], to: [6, 4] }), 'red pawn promotes on row 6');
  e.makeMove({ from: [7, 4], to: [6, 4] }, 'N');
  eq(e.grid[6][4].type, 'N', 'underpromotion to knight works');
  ok(e.moveHistory[e.moveHistory.length - 1].promoted, 'record marked promoted');
  eq(e.moveHistory[e.moveHistory.length - 1].notation, 'e7-e8=N', 'promotion notation');
  // Blue promotes on col 7.
  const e2 = new ChessEngine();
  e2.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e2.grid[5][6] = { type: 'P', player: 'blue', moved: true, id: 1 };
  e2.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e2.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e2.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e2.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e2.turnIndex = 1;
  ok(e2.isPromotion({ from: [5, 6], to: [5, 7] }), 'blue pawn promotes on col 7');
  e2.makeMove({ from: [5, 6], to: [5, 7] }, 'R');
  eq(e2.grid[5][7].type, 'R', 'underpromotion to rook works');
  // Yellow promotes on row 7, green on col 6.
  const e3 = new ChessEngine();
  e3.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e3.grid[8][3] = { type: 'P', player: 'yellow', moved: true, id: 1 };
  e3.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e3.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e3.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e3.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e3.turnIndex = 2;
  ok(e3.isPromotion({ from: [8, 3], to: [7, 3] }), 'yellow pawn promotes on row 7');
  const e4 = new ChessEngine();
  e4.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e4.grid[3][7] = { type: 'P', player: 'green', moved: true, id: 1 };
  e4.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 2 };
  e4.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 3 };
  e4.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e4.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e4.turnIndex = 3;
  ok(e4.isPromotion({ from: [3, 7], to: [3, 6] }), 'green pawn promotes on col 6');
}

// ---------------------------------------------------------------- king capture safety net
{
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[7][7] = { type: 'K', player: 'yellow', moved: true, id: 1 };
  e.grid[7][8] = { type: 'Q', player: 'red', moved: true, id: 2 }; // adjacent — pseudo-legal capture of king exists
  e.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 3 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 4 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 5 };
  e.turnIndex = 0;
  // Capture the king directly.
  e.makeMove({ from: [7, 8], to: [7, 7] });
  ok(e.eliminated.has('yellow'), 'captured king eliminates its owner');
}

// ---------------------------------------------------------------- draws
{
  // Threefold repetition via shuffling kings (extra bishop keeps material
  // on the board so the insufficient-material draw can't fire first).
  const e = new ChessEngine();
  e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 1 };
  e.grid[8][8] = { type: 'B', player: 'red', moved: true, id: 5 };
  e.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 2 };
  e.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 3 };
  e.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 4 };
  e.turnIndex = 0;
  e.positionCounts = {};
  e._countPosition();
  for (let i = 0; i < 3; i++) {
    e.makeMove({ from: [13, 7], to: [13, 8] }); // red K
    e.makeMove({ from: [10, 0], to: [9, 0] });  // blue K
    e.makeMove({ from: [0, 3], to: [0, 4] });   // yellow K
    e.makeMove({ from: [3, 13], to: [4, 13] }); // green K
    if (e.status === 'finished') break;
    e.makeMove({ from: [13, 8], to: [13, 7] });
    e.makeMove({ from: [9, 0], to: [10, 0] });
    e.makeMove({ from: [0, 4], to: [0, 3] });
    e.makeMove({ from: [4, 13], to: [3, 13] });
    if (e.status === 'finished') break;
  }
  ok(e.status === 'finished' && e.result && e.result.type === 'draw' && e.result.reason === 'repetition', 'threefold repetition draw');
  // Insufficient material: kings only.
  const e2 = new ChessEngine();
  e2.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
  e2.grid[13][7] = { type: 'K', player: 'red', moved: true, id: 1 };
  e2.grid[0][3] = { type: 'K', player: 'yellow', moved: true, id: 2 };
  e2.grid[3][13] = { type: 'K', player: 'green', moved: true, id: 3 };
  e2.grid[10][0] = { type: 'K', player: 'blue', moved: true, id: 4 };
  e2.turnIndex = 0;
  e2.moveHistory = [{ fake: true }];
  e2._countPosition();
  ok(e2.status === 'finished' && e2.result.reason === 'insufficient-material', 'kings-only draw');
  // Force draw.
  const e3 = new ChessEngine();
  e3.forceDraw('agreement');
  ok(e3.result.type === 'draw' && e3.result.reason === 'agreement', 'agreement draw');
}

// ---------------------------------------------------------------- serialization round-trip
{
  const e = new ChessEngine();
  e.makeMove({ from: [12, 6], to: [10, 6] });
  const snap = e.serialize();
  const e2 = new ChessEngine();
  e2.restore(snap);
  eq(e2.grid, e.grid, 'restore keeps the grid');
  eq(e2.moveHistory, e.moveHistory, 'restore keeps history');
  eq(e2.turnIndex, e.turnIndex, 'restore keeps turn');
  eq(e2.currentPlayer(), e.currentPlayer(), 'restore keeps current player');
  // Undo via snapshot: restoring an earlier state returns the position.
  const e3 = new ChessEngine();
  const before = e3.serialize();
  e3.makeMove({ from: [12, 6], to: [10, 6] });
  e3.restore(before);
  eq(e3.grid[12][6].type, 'P', 'snapshot restore undoes the move');
  ok(e3.moveHistory.length === 0, 'history restored');
}

// ---------------------------------------------------------------- notation
{
  const e = new ChessEngine();
  const rec = e.makeMove({ from: [12, 6], to: [10, 6] });
  eq(rec.notation, 'g2-g4', 'pawn double-step notation (g-file at col 6)');
  const rec2 = e.makeMove({ from: [12, 3], to: [10, 3] });
  eq(rec2.notation, 'd2-d4', 'pawn double-step notation (d-file at col 3)');  eq(CHESS_CONST.squareName(13, 3), 'd1', 'square naming: (13,3) is d1');
  eq(CHESS_CONST.squareName(0, 10), 'k14', 'square naming: (0,10) is k14');
}

console.log(`\nengine tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
