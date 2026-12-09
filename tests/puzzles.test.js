/**
 * tests/puzzles.test.js — verifies every puzzle and tutorial step in
 * js/training.js against the real rules engine. Nothing ships as a
 * "solution" unless the engine proves it works.
 */
'use strict';
const { ChessEngine, CHESS_CONST } = require('../js/chess-engine.js');
const { TRAINING } = require('../js/training.js');

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; console.error('FAIL:', name); }
}

function boardSane(engine, label) {
  let kings = { red: 0, blue: 0, yellow: 0, green: 0 };
  for (let r = 0; r < 14; r++) {
    for (let c = 0; c < 14; c++) {
      const p = engine.grid[r][c];
      if (!p) continue;
      ok(CHESS_CONST.isValidCell(r, c), `${label}: piece on valid cell (${r},${c})`);
      if (p.type === 'K') kings[p.player]++;
    }
  }
  for (const pl of CHESS_CONST.PLAYERS) {
    ok(kings[pl] === 1, `${label}: exactly one ${pl} king`);
  }
}

function legalContains(engine, player, move) {
  return engine.allLegalMoves(player).some(m =>
    m.from[0] === move.from[0] && m.from[1] === move.from[1] &&
    m.to[0] === move.to[0] && m.to[1] === move.to[1]);
}

/** Resolve a data-coordinate move to the engine's real move object. */
function findRealMove(engine, player, arr) {
  return engine.allLegalMoves(player).find(m => TRAINING.sameMove(m, arr)) || null;
}

let mate1Count = 0, mate2Count = 0, winQueenCount = 0, promoteCount = 0, defenseCount = 0;

for (const pz of TRAINING.PUZZLES) {
  const e = TRAINING.setupEngine(pz);
  boardSane(e, pz.id);
  ok(e.currentPlayer() === pz.side, `${pz.id}: side to move is ${pz.side}`);
  ok(e.status === 'active', `${pz.id}: game active at start`);

  const sol = pz.solution[0];
  const solMove = findRealMove(e, pz.side, sol);
  ok(!!solMove, `${pz.id}: solution move is legal`);

  if (pz.goal === 'mate1') {
    mate1Count++;
    const undo = e._applyRaw(solMove);
    const givesCheck = e.isInCheck(pz.target);
    const noMoves = e.allLegalMoves(pz.target).length === 0;
    e._undoRaw(undo);
    ok(givesCheck && noMoves, `${pz.id}: solution is CHECKMATE (check=${givesCheck}, noMoves=${noMoves})`);
    const res = TRAINING.checkMove(e, pz, solMove, 0);
    ok(res.status === 'solved', `${pz.id}: checkMove accepts the mate (${res.status}: ${res.message})`);
  } else if (pz.goal === 'mate2') {
    mate2Count++;
    // Key move accepted?
    const res1 = TRAINING.checkMove(e, pz, solMove, 0);
    ok(res1.status === 'continue', `${pz.id}: key move accepted (${res1.status})`);
    // EVERY legal defence must allow a mate-in-1.
    const replies = e.allLegalMoves(pz.target);
    ok(replies.length > 0, `${pz.id}: target has a defence to consider`);
    let allMated = true;
    for (const rm of replies) {
      const u2 = e._applyRaw(rm);
      if (!TRAINING.matesTarget(e, pz.side, pz.target)) allMated = false;
      e._undoRaw(u2);
    }
    ok(allMated, `${pz.id}: every defence allows mate (forced mate in 2)`);
    // The written second move mates after the strongest defence.
    const def = TRAINING.defenceMove(e, pz);
    ok(def && legalContains(e, pz.target, def), `${pz.id}: defence move is legal`);
    e.makeMove(def, def.promotion);
    const sol2 = pz.solution[1];
    const fin = findRealMove(e, pz.side, sol2) ||
      { from: [sol2[0], sol2[1]], to: [sol2[2], sol2[3]], promotion: sol2[4] };
    const res2 = TRAINING.checkMove(e, pz, fin, 1);
    ok(res2.status === 'solved', `${pz.id}: finishing move mates (${res2.status}: ${res2.message})`);
  } else if (pz.goal === 'win-queen') {
    winQueenCount++;
    const res = TRAINING.checkMove(e, pz, solMove, 0);
    ok(res.status === 'solved', `${pz.id}: fork/skewer wins the queen (${res.status})`);
  } else if (pz.goal === 'promote') {
    promoteCount++;
    ok(e.isPromotion(solMove), `${pz.id}: solution is a promotion`);
    const res = TRAINING.checkMove(e, pz, solMove, 0);
    ok(res.status === 'solved', `${pz.id}: promotion accepted (${res.status})`);
  } else if (pz.goal === 'defense') {
    defenseCount++;
    const res = TRAINING.checkMove(e, pz, solMove, 0);
    ok(res.status === 'solved', `${pz.id}: defence accepted (${res.status}: ${res.message})`);
  }
}

ok(mate1Count >= 4, `at least 4 mate-in-1 puzzles (${mate1Count})`);
ok(mate2Count >= 3, `at least 3 mate-in-2 puzzles (${mate2Count})`);
ok(winQueenCount >= 3, `at least 3 win-the-queen puzzles (${winQueenCount})`);
ok(promoteCount >= 2, `at least 2 promotion puzzles (${promoteCount})`);
ok(defenseCount >= 1, `at least 1 defence puzzle (${defenseCount})`);

// ---------------------------------------------------------------- tutorial
{
  let exact = 0, taught = 0;
  for (const step of TRAINING.TUTORIAL) {
    const e = TRAINING.setupEngine(step);
    boardSane(e, step.id);
    ok(step.text && step.text.length > 40, `${step.id}: has real teaching text`);
    const sol = step.solution[0];
    const solMove = findRealMove(e, step.side, sol);
    ok(!!solMove, `${step.id}: solution move is legal`);
    const res = TRAINING.checkMove(e, step, solMove, 0);
    ok(res.status === 'solved', `${step.id}: step completes (${res.status}: ${res.message})`);
    if (step.goal === 'exact') exact++;
    taught++;
  }
  ok(taught >= 8, `tutorial has at least 8 steps (${taught})`);
  ok(exact >= 4, `tutorial includes mechanic drills (${exact})`);
  // Wrong moves are rejected, not silently accepted.
  const e = TRAINING.setupEngine(TRAINING.TUTORIAL[0]);
  const bad = TRAINING.checkMove(e, TRAINING.TUTORIAL[0], { from: [13, 3], to: [13, 4] }, 0);
  ok(bad.status === 'wrong', 'tutorial rejects the wrong move');
}

// ---------------------------------------------------------------- daily challenge
{
  const a = TRAINING.dailyPuzzleIndex(new Date('2026-12-09T10:00:00Z'));
  const b = TRAINING.dailyPuzzleIndex(new Date('2026-12-09T22:30:00Z'));
  ok(a === b, 'daily puzzle is stable within a day');
  const c = TRAINING.dailyPuzzleIndex(new Date('2026-12-10T10:00:00Z'));
  ok(Number.isInteger(a) && a >= 0 && a < TRAINING.PUZZLES.length, 'daily index in range');
  ok(a !== c || TRAINING.PUZZLES.length === 1, 'daily puzzle advances across days');
}

console.log(`\npuzzle tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
