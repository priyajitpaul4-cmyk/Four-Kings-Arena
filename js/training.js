/**
 * training.js — FOUR KINGS ARENA puzzles, tutorial & daily challenge
 * -----------------------------------------------------------------------
 * Every puzzle is a REAL position on the real 4-player board, and every
 * solution is verified programmatically against the rules engine
 * (tests/puzzles.test.js). Goals are checked by the engine itself, so the
 * player can win with any move that achieves the goal — not just with a
 * memorised line.
 *
 * Goal types:
 *   mate1     — deliver checkmate in one move (target is eliminated).
 *   mate2     — a two-move forced mate: play the key move, then mate
 *               whatever the defence plays.
 *   win-queen — a fork/skewer that wins the target's queen by force.
 *   promote   — reach the promotion line (any promotion choice works).
 *   defense   — get out of check without leaving a major piece hanging.
 *   exact     — teach a specific mechanic (tutorial steps): play the
 *               listed move.
 */

const TRAINING = (function () {
  // Shared constants/classes resolve in both browser and Node (tests).
  const CHESS_CONST = (typeof window !== 'undefined' && window.CHESS_CONST)
    ? window.CHESS_CONST
    : (typeof require !== 'undefined' ? require('./chess-engine.js').CHESS_CONST : null);
  const ChessEngineRef = (typeof window !== 'undefined' && window.ChessEngine)
    ? window.ChessEngine
    : (typeof require !== 'undefined' ? require('./chess-engine.js').ChessEngine : null);
  const ChessAIRef = (typeof window !== 'undefined' && window.ChessAI)
    ? window.ChessAI
    : (typeof require !== 'undefined' ? require('./ai.js').ChessAI : null);

  // ----- helpers ----------------------------------------------------

  function setupEngine(puzzle) {
    const e = new ChessEngineRef({
      houseRules: { castling: puzzle.castling !== false, enPassant: puzzle.enPassant !== false },
    });
    e.grid = Array.from({ length: 14 }, () => Array(14).fill(null));
    let id = 1;
    for (const p of puzzle.pieces) {
      e.grid[p.r][p.c] = { type: p.t, player: p.p, moved: p.moved !== false, id: id++ };
    }
    e.turnIndex = CHESS_CONST.PLAYERS.indexOf(puzzle.side);
    e.moveHistory = [];
    e.capturedPieces = { red: [], blue: [], yellow: [], green: [] };
    e.positionCounts = {};
    e._countPosition();
    for (const pm of (puzzle.preMoves || [])) {
      const mover = e.grid[pm[0]][pm[1]];
      const isPawn = mover && mover.type === 'P';
      const dist = Math.abs(pm[2] - pm[0]) + Math.abs(pm[3] - pm[1]);
      e.makeMove({ from: [pm[0], pm[1]], to: [pm[2], pm[3]], double: isPawn && dist === 2 }, pm[4]);
    }
    e.status = 'active';
    e.winner = null;
    e.result = null;
    return e;
  }

  function isHanging(engine, r, c, player) {
    const piece = engine.grid[r][c];
    if (!piece) return false;
    let attacked = false, defended = false;
    for (const opp of CHESS_CONST.PLAYERS) {
      if (opp === player || !engine.isActive(opp)) continue;
      if (engine.isSquareAttacked(r, c, opp)) attacked = true;
    }
    for (let rr = 0; rr < 14 && !defended; rr++) {
      for (let cc = 0; cc < 14; cc++) {
        const p = engine.grid[rr][cc];
        if (p && p.player === player && !(rr === r && cc === c) && engine._pieceAttacks(rr, cc, r, c, p)) {
          defended = true;
          break;
        }
      }
    }
    return attacked && !defended;
  }

  function winsQueenByForce(engine, solver, target) {
    // After the move is already applied: every legal reply of `target`
    // must leave their queen capturable by `solver`.
    const replies = engine.allLegalMoves(target);
    if (!replies.length) return false;
    for (const rm of replies) {
      const undo = engine._applyRaw(rm);
      let queenSquare = null;
      for (let r = 0; r < 14; r++) {
        for (let c = 0; c < 14; c++) {
          const p = engine.grid[r][c];
          if (p && p.player === target && p.type === 'Q') queenSquare = [r, c];
        }
      }
      let canTake = false;
      if (queenSquare) {
        for (let r = 0; r < 14 && !canTake; r++) {
          for (let c = 0; c < 14; c++) {
            const p = engine.grid[r][c];
            if (p && p.player === solver && engine._pieceAttacks(r, c, queenSquare[0], queenSquare[1], p)) {
              canTake = true;
              break;
            }
          }
        }
      }
      engine._undoRaw(undo);
      if (!queenSquare || !canTake) return false;
    }
    return true;
  }

  function matesTarget(engine, solver, target) {
    // Does `solver` have a move that checkmates `target` right now?
    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 14; c++) {
        const p = engine.grid[r][c];
        if (!p || p.player !== solver) continue;
        for (const m of engine.legalMovesForPiece(r, c)) {
          const undo = engine._applyRaw(m);
          const mate = engine.isInCheck(target) && engine.allLegalMoves(target).length === 0;
          engine._undoRaw(undo);
          if (mate) return true;
        }
      }
    }
    return false;
  }

  function sameMove(m, arr) {
    return m && m.from[0] === arr[0] && m.from[1] === arr[1] && m.to[0] === arr[2] && m.to[1] === arr[3];
  }

  /**
   * Evaluate one player move in a puzzle.
   * `step` (0 = first/key move) is required for mate2 puzzles.
   * Returns { status: 'solved'|'continue'|'wrong', message }.
   */
  function checkMove(engine, puzzle, move, step) {
    const side = puzzle.side;
    const target = puzzle.target;
    const givesMate = () => {
      const undo = engine._applyRaw(move);
      const mate = engine.isInCheck(target) && engine.allLegalMoves(target).length === 0;
      engine._undoRaw(undo);
      return mate;
    };
    if (puzzle.goal === 'exact') {
      const want = puzzle.solution[0];
      if (sameMove(move, want)) {
        engine.makeMove(move, want[4] || move.promotion);
        return { status: 'solved', message: puzzle.success || 'Well done!' };
      }
      return { status: 'wrong', message: 'Not quite — try the suggested move.' };
    }
    if (puzzle.goal === 'mate1') {
      if (givesMate()) {
        engine.makeMove(move, move.promotion);
        return { status: 'solved', message: 'Checkmate! ' + (puzzle.success || '') };
      }
      return { status: 'wrong', message: 'That does not end the game — look for forcing moves.' };
    }
    if (puzzle.goal === 'mate2') {
      const atStep = (step == null) ? (engine.moveHistory.length % 2) : step;
      const key = puzzle.solution[0];
      if (atStep === 0) {
        // Player's first (key) move.
        if (!sameMove(move, key)) {
          return { status: 'wrong', message: 'Find the key move first.' };
        }
        engine.makeMove(move, key[4] || move.promotion);
        return { status: 'continue', message: puzzle.midHint || 'Good — now finish the attack.' };
      }
      // The finishing move: any move that mates the target.
      if (givesMate()) {
        engine.makeMove(move, move.promotion);
        return { status: 'solved', message: 'Checkmate! ' + (puzzle.success || '') };
      }
      return { status: 'wrong', message: 'That is not mate — keep looking.' };
    }
    if (puzzle.goal === 'win-queen') {
      const undo = engine._applyRaw(move);
      const wins = winsQueenByForce(engine, side, target);
      engine._undoRaw(undo);
      if (wins) {
        engine.makeMove(move, move.promotion);
        return { status: 'solved', message: puzzle.success || 'The queen is yours!' };
      }
      return { status: 'wrong', message: 'The queen survives that — look for a fork or skewer.' };
    }
    if (puzzle.goal === 'promote') {
      if (engine.isPromotion(move)) {
        const rec = engine.makeMove(move, move.promotion || 'Q');
        if (rec && rec.promoted) return { status: 'solved', message: puzzle.success || 'Promotion complete!' };
      }
      return { status: 'wrong', message: 'Push the pawn to its promotion line.' };
    }
    if (puzzle.goal === 'defense') {
      const undo = engine._applyRaw(move);
      const inCheck = engine.isInCheck(side);
      let hanging = false;
      for (let r = 0; r < 14 && !hanging; r++) {
        for (let c = 0; c < 14; c++) {
          const p = engine.grid[r][c];
          if (p && p.player === side && (p.type === 'Q' || p.type === 'R') && isHanging(engine, r, c, side)) {
            hanging = true;
            break;
          }
        }
      }
      engine._undoRaw(undo);
      if (!inCheck && !hanging) {
        engine.makeMove(move, move.promotion);
        return { status: 'solved', message: puzzle.success || 'Solid defence!' };
      }
      return { status: 'wrong', message: inCheck ? 'You are still in check.' : 'That hangs a major piece.' };
    }
    return { status: 'wrong', message: 'Unknown goal.' };
  }

  /** Pick a defence move for the target (used after a mate2 key move). */
  function defenceMove(engine, puzzle) {
    const target = puzzle.target;
    const ai = new ChessAIRef(4);
    return ai.chooseMove(engine, target) || null;
  }

  // ----- puzzle catalogue -------------------------------------------
  // Coordinates: (row, col), 0-based, row 0 at the top. Each entry was
  // verified by tests/puzzles.test.js against the engine.

  const PUZZLES = [
    {
      id: 'p1', title: 'Ladder Mate', theme: 'Checkmate in 1', side: 'red', target: 'yellow', goal: 'mate1',
      hint: 'The rooks cover rows 2 and 4 — deliver check on row 3.',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'R', p: 'red', r: 2, c: 10 }, { t: 'R', p: 'red', r: 4, c: 10 },
        { t: 'R', p: 'red', r: 6, c: 4 }, { t: 'R', p: 'red', r: 6, c: 8 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[6, 8, 3, 8]],
    },
    {
      id: 'p2', title: 'Eastern Ladder', theme: 'Checkmate in 1', side: 'blue', target: 'green', goal: 'mate1',
      hint: 'Blue attacks toward the right — lift the rook to the green king\'s file.',
      pieces: [
        { t: 'K', p: 'green', r: 5, c: 10 },
        { t: 'K', p: 'blue', r: 3, c: 0 }, { t: 'R', p: 'blue', r: 10, c: 11 }, { t: 'R', p: 'blue', r: 10, c: 9 },
        { t: 'R', p: 'blue', r: 4, c: 7 }, { t: 'R', p: 'blue', r: 8, c: 7 },
        { t: 'K', p: 'yellow', r: 0, c: 3 }, { t: 'K', p: 'red', r: 13, c: 5 },
      ],
      solution: [[8, 7, 8, 10]],
    },
    {
      id: 'p3', title: 'Southern Ladder', theme: 'Checkmate in 1', side: 'yellow', target: 'red', goal: 'mate1',
      hint: 'Yellow marches downward — close the net around the red king.',
      pieces: [
        { t: 'K', p: 'red', r: 10, c: 8 },
        { t: 'K', p: 'yellow', r: 0, c: 10 }, { t: 'R', p: 'yellow', r: 11, c: 3 }, { t: 'R', p: 'yellow', r: 9, c: 3 },
        { t: 'R', p: 'yellow', r: 7, c: 9 }, { t: 'R', p: 'yellow', r: 7, c: 5 },
        { t: 'K', p: 'green', r: 3, c: 13 }, { t: 'K', p: 'blue', r: 5, c: 0 },
      ],
      solution: [[7, 5, 10, 5]],
    },
    {
      id: 'p4', title: 'Western Ladder', theme: 'Checkmate in 1', side: 'green', target: 'blue', goal: 'mate1',
      hint: 'Green attacks toward the left — the blue king has one flight square to cover.',
      pieces: [
        { t: 'K', p: 'blue', r: 8, c: 3 },
        { t: 'K', p: 'green', r: 10, c: 13 }, { t: 'R', p: 'green', r: 3, c: 2 }, { t: 'R', p: 'green', r: 3, c: 4 },
        { t: 'R', p: 'green', r: 9, c: 6 }, { t: 'R', p: 'green', r: 5, c: 6 },
        { t: 'K', p: 'red', r: 13, c: 10 }, { t: 'K', p: 'yellow', r: 0, c: 8 },
      ],
      solution: [[5, 6, 5, 3]],
    },
    {
      id: 'p5', title: 'Cut and Finish', theme: 'Mate in 2', side: 'red', target: 'yellow', goal: 'mate2',
      hint: 'Slide the rook onto the king\'s file — every square but one is covered.',
      midHint: 'The king stepped aside — the defended queen delivers mate.',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'R', p: 'red', r: 2, c: 10 }, { t: 'Q', p: 'red', r: 4, c: 10 },
        { t: 'N', p: 'red', r: 5, c: 3 }, { t: 'R', p: 'red', r: 7, c: 8 }, { t: 'B', p: 'red', r: 7, c: 4 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 10, c: 13 },
      ],
      solution: [[7, 8, 7, 5], [4, 10, 4, 7]],
    },
    {
      id: 'p6', title: 'Eastern Cut', theme: 'Mate in 2', side: 'blue', target: 'green', goal: 'mate2',
      hint: 'Blue\'s rook cuts the file — the green king has a single flight.',
      midHint: 'Now the defended queen seals the net.',
      pieces: [
        { t: 'K', p: 'green', r: 5, c: 10 },
        { t: 'K', p: 'blue', r: 3, c: 0 }, { t: 'R', p: 'blue', r: 10, c: 11 }, { t: 'Q', p: 'blue', r: 10, c: 9 },
        { t: 'N', p: 'blue', r: 3, c: 8 }, { t: 'R', p: 'blue', r: 8, c: 6 }, { t: 'B', p: 'blue', r: 4, c: 6 },
        { t: 'K', p: 'yellow', r: 0, c: 3 }, { t: 'K', p: 'red', r: 13, c: 5 },
      ],
      solution: [[8, 6, 5, 6], [10, 9, 7, 9]],
    },
    {
      id: 'p7', title: 'Southern Cut', theme: 'Mate in 2', side: 'yellow', target: 'red', goal: 'mate2',
      hint: 'Drive the red king onto the only open square.',
      midHint: 'One more slide finishes it.',
      pieces: [
        { t: 'K', p: 'red', r: 10, c: 8 },
        { t: 'K', p: 'yellow', r: 0, c: 10 }, { t: 'R', p: 'yellow', r: 11, c: 3 }, { t: 'Q', p: 'yellow', r: 9, c: 3 },
        { t: 'N', p: 'yellow', r: 8, c: 10 }, { t: 'R', p: 'yellow', r: 6, c: 5 }, { t: 'B', p: 'yellow', r: 6, c: 9 },
        { t: 'K', p: 'blue', r: 3, c: 0 }, { t: 'K', p: 'green', r: 3, c: 13 },
      ],
      solution: [[6, 5, 6, 8], [9, 3, 9, 6]],
    },
    {
      id: 'p8', title: 'Western Cut', theme: 'Mate in 2', side: 'green', target: 'blue', goal: 'mate2',
      hint: 'Green\'s rook cuts the blue king down to one square.',
      midHint: 'Deliver the last check with the defended queen.',
      pieces: [
        { t: 'K', p: 'blue', r: 8, c: 3 },
        { t: 'K', p: 'green', r: 10, c: 13 }, { t: 'R', p: 'green', r: 3, c: 2 }, { t: 'Q', p: 'green', r: 3, c: 4 },
        { t: 'N', p: 'green', r: 10, c: 5 }, { t: 'R', p: 'green', r: 5, c: 7 }, { t: 'B', p: 'green', r: 9, c: 7 },
        { t: 'K', p: 'red', r: 13, c: 10 }, { t: 'K', p: 'yellow', r: 0, c: 10 },
      ],
      solution: [[5, 7, 8, 7], [3, 4, 6, 4]],
    },
    {
      id: 'p9', title: 'Royal Knight Fork', theme: 'Win the queen', side: 'red', target: 'yellow', goal: 'win-queen',
      hint: 'A knight jump attacks king and queen at once.',
      pieces: [
        { t: 'K', p: 'yellow', r: 2, c: 5 }, { t: 'Q', p: 'yellow', r: 4, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'N', p: 'red', r: 5, c: 4 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[5, 4, 3, 3]],
    },
    {
      id: 'p10', title: 'Bishop Skewer', theme: 'Win the queen', side: 'green', target: 'blue', goal: 'win-queen',
      hint: 'Check the king — the queen sits behind it on the diagonal.',
      pieces: [
        { t: 'K', p: 'blue', r: 4, c: 4 }, { t: 'Q', p: 'blue', r: 3, c: 3 },
        { t: 'K', p: 'green', r: 10, c: 13 }, { t: 'B', p: 'green', r: 6, c: 8 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'K', p: 'yellow', r: 0, c: 10 },
      ],
      solution: [[6, 8, 7, 7]],
    },
    {
      id: 'p11', title: 'Rook Fork on the File', theme: 'Win the queen', side: 'yellow', target: 'red', goal: 'win-queen',
      hint: 'The rook checks the king and attacks the queen down the file.',
      pieces: [
        { t: 'K', p: 'red', r: 2, c: 5 }, { t: 'Q', p: 'red', r: 6, c: 5 },
        { t: 'K', p: 'yellow', r: 0, c: 3 }, { t: 'R', p: 'yellow', r: 5, c: 3 }, { t: 'B', p: 'yellow', r: 7, c: 3 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[5, 3, 5, 5]],
    },
    {
      id: 'p12', title: 'Promotion with Tempo', theme: 'Promotion', side: 'red', target: 'yellow', goal: 'promote',
      hint: 'Push the pawn to rank 8 — the new queen checks immediately.',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'P', p: 'red', r: 7, c: 5, moved: true },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[7, 5, 6, 5, 'Q']],
    },
    {
      id: 'p13', title: 'Underpromotion Fork', theme: 'Promotion', side: 'green', target: 'blue', goal: 'promote',
      hint: 'Capture-promote — a knight on the last line even gives check.',
      pieces: [
        { t: 'K', p: 'blue', r: 4, c: 4 },
        { t: 'K', p: 'green', r: 10, c: 13 }, { t: 'P', p: 'green', r: 4, c: 7, moved: true }, { t: 'N', p: 'red', r: 3, c: 6 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'K', p: 'yellow', r: 0, c: 10 },
      ],
      solution: [[4, 7, 3, 6, 'N']],
    },
    {
      id: 'p14', title: 'Block and Save', theme: 'Defence', side: 'red', target: 'yellow', goal: 'defense',
      hint: 'Interpose the queen where your king still defends it.',
      pieces: [
        { t: 'R', p: 'yellow', r: 7, c: 10 }, { t: 'K', p: 'yellow', r: 0, c: 3 },
        { t: 'K', p: 'red', r: 7, c: 5 }, { t: 'Q', p: 'red', r: 5, c: 6 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[5, 6, 7, 6]],
    },
    {
      id: 'p15', title: 'Knight Duel Fork', theme: 'Win the queen', side: 'blue', target: 'red', goal: 'win-queen',
      hint: 'Jump between the red king and queen.',
      pieces: [
        { t: 'K', p: 'red', r: 4, c: 4 }, { t: 'Q', p: 'red', r: 2, c: 4 },
        { t: 'K', p: 'blue', r: 3, c: 0 }, { t: 'N', p: 'blue', r: 5, c: 5 },
        { t: 'K', p: 'yellow', r: 0, c: 10 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[5, 5, 3, 6]],
    },
  ];

  // ----- tutorial ---------------------------------------------------
  // Goal 'exact' steps teach one mechanic at a time on the real board.

  const TUTORIAL = [
    {
      id: 't1', title: 'Welcome to the Arena',
      text: 'FOUR KINGS ARENA is played by four armies — Red (bottom), Blue (left), Yellow (top) and Green (right) — on a cross-shaped board of 160 squares. Red always moves first, then play passes clockwise: Red → Blue → Yellow → Green. Move the red pawn from d2 two squares forward to start.',
      goal: 'exact', side: 'red',
      pieces: [
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'P', p: 'red', r: 12, c: 3, moved: false },
        { t: 'K', p: 'yellow', r: 0, c: 10 }, { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[12, 3, 10, 3]],
      success: 'Pawns may step two squares on their first move.',
    },
    {
      id: 't2', title: 'Pawn Steps and Captures',
      text: 'On later turns a pawn steps one square forward — never sideways or back — and captures one square diagonally forward. The green knight is in your path: capture it with the red pawn.',
      goal: 'exact', side: 'red',
      pieces: [
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'P', p: 'red', r: 8, c: 5, moved: true },
        { t: 'N', p: 'green', r: 7, c: 4 }, { t: 'K', p: 'green', r: 8, c: 13 },
        { t: 'K', p: 'yellow', r: 0, c: 10 }, { t: 'K', p: 'blue', r: 10, c: 0 },
      ],
      solution: [[8, 5, 7, 4]],
      success: 'Pawns capture diagonally — even forward into other armies.',
    },
    {
      id: 't3', title: 'The Knight\'s Leap',
      text: 'Knights jump in an L-shape: two squares one way, then one square sideways. They are the only pieces that leap over others — even over the removed corners of the board. Play the red knight to d5.',
      goal: 'exact', side: 'red',
      pieces: [
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'N', p: 'red', r: 13, c: 4 },
        { t: 'K', p: 'yellow', r: 0, c: 10 }, { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[13, 4, 11, 5]],
      success: 'Knights hop over everything in their path.',
    },
    {
      id: 't4', title: 'Check!',
      text: 'When a king is attacked it is in CHECK and the threatened player must answer it on their own turn. Here the yellow king is in danger — play the red rook to give check along the row.',
      goal: 'exact', side: 'red',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'R', p: 'red', r: 6, c: 8 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[6, 8, 3, 8]],
      success: 'That is check — the yellow king must react.',
    },
    {
      id: 't5', title: 'Checkmate!',
      text: 'A king in check with no legal reply is CHECKMATED — that player is eliminated and their pieces freeze on the board. Rooks on rows 2 and 4 cover the flights. Deliver the final checkmate.',
      goal: 'mate1', side: 'red', target: 'yellow',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'R', p: 'red', r: 2, c: 10 }, { t: 'R', p: 'red', r: 4, c: 10 },
        { t: 'R', p: 'red', r: 6, c: 4 }, { t: 'R', p: 'red', r: 6, c: 8 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[6, 8, 3, 8]],
      hint: 'Row 3 is the only open line — check from the right.',
      success: 'Checkmate! Yellow is eliminated.',
    },
    {
      id: 't6', title: 'Pawn Promotion',
      text: 'A pawn that reaches its owner\'s 8th rank promotes — for Red that is row 8 (six steps from home). Choose queen, rook, bishop or knight. Push the red pawn home.',
      goal: 'promote', side: 'red',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'P', p: 'red', r: 7, c: 5, moved: true },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[7, 5, 6, 5, 'Q']],
      success: 'Promotion turns a pawn into a fresh major piece.',
    },
    {
      id: 't7', title: 'Castling',
      text: 'Castling slides the king two squares toward a rook, and the rook hops beside it — one move that tucks the king away. Both wings are available while nothing stands between and the king crosses no attacked square. Castle kingside with the red king.',
      goal: 'exact', side: 'red',
      pieces: [
        { t: 'K', p: 'red', r: 13, c: 7, moved: false }, { t: 'R', p: 'red', r: 13, c: 10, moved: false },
        { t: 'K', p: 'yellow', r: 0, c: 3 }, { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[13, 7, 13, 9]],
      success: 'O-O — king safe, rook active.',
    },
    {
      id: 't8', title: 'En Passant',
      text: 'When an enemy pawn double-steps past your pawn, you may capture it exactly as if it had moved one square — the en passant right lasts until the double-mover\'s army moves again. Yellow just double-stepped past your pawn — take it!',
      goal: 'exact', side: 'red',
      pieces: [
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'P', p: 'red', r: 3, c: 5, moved: true },
        { t: 'K', p: 'yellow', r: 0, c: 3 }, { t: 'P', p: 'yellow', r: 1, c: 6, moved: false },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      preMoves: [[1, 6, 3, 6]],
      solution: [[3, 5, 2, 6]],
      success: 'e.p.! The double-stepping pawn is removed.',
    },
    {
      id: 't9', title: 'Four Rivals, One Crown',
      text: 'This is free-for-all: three rivals fight you at once, and their pieces are real threats from every side. Eliminations are permanent — the last king standing wins. Finish yellow and see their army freeze.',
      goal: 'mate1', side: 'red', target: 'yellow',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 4 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'Q', p: 'red', r: 5, c: 5 }, { t: 'R', p: 'red', r: 2, c: 10 },
        { t: 'R', p: 'red', r: 4, c: 10 }, { t: 'N', p: 'red', r: 5, c: 2 }, { t: 'N', p: 'red', r: 5, c: 7 },
        { t: 'B', p: 'red', r: 7, c: 1 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[5, 5, 3, 5]],
      hint: 'The defended queen lands beside the king — every flight is covered.',
      success: 'Yellow is eliminated — their army is now inert.',
    },
    {
      id: 't10', title: 'You Are Ready',
      text: 'You know the board, the turn order, every piece, promotion, castling, en passant and elimination. Try a game against the computers — and check the Rules page any time. One last warm-up: checkmate yellow!',
      goal: 'mate1', side: 'red', target: 'yellow',
      pieces: [
        { t: 'K', p: 'yellow', r: 3, c: 5 },
        { t: 'K', p: 'red', r: 13, c: 3 }, { t: 'Q', p: 'red', r: 8, c: 8 }, { t: 'R', p: 'red', r: 2, c: 10 },
        { t: 'R', p: 'red', r: 4, c: 10 }, { t: 'N', p: 'red', r: 5, c: 2 },
        { t: 'K', p: 'blue', r: 10, c: 0 }, { t: 'K', p: 'green', r: 8, c: 13 },
      ],
      solution: [[8, 8, 3, 8]],
      hint: 'You solved this pattern in the puzzles — the staircase.',
      success: 'Graduated! Welcome to the arena.',
    },
  ];

  /** Deterministic daily pick so everyone gets the same puzzle each day. */
  function dailyPuzzleIndex(date) {
    const d = date || new Date();
    const dayNumber = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    return dayNumber % PUZZLES.length;
  }

  return {
    PUZZLES, TUTORIAL,
    setupEngine, checkMove, defenceMove, matesTarget, winsQueenByForce, isHanging,
    dailyPuzzleIndex, sameMove,
  };
})();

if (typeof window !== 'undefined') {
  window.TRAINING = TRAINING;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { TRAINING };
}
