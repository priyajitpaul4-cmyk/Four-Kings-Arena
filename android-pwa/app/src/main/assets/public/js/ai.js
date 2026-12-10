/**
 * ai.js — FOUR KINGS ARENA computer opponents (v3)
 * -----------------------------------------------------------------------
 * Four real difficulty levels for 4-player chess. This is a from-scratch
 * heuristic/minimax engine sized for a 160-square, 4-army board running
 * in a browser tab. It is NOT a grandmaster engine and does not claim to
 * be: Stockfish's search is built for 2-player 8x8 chess and cannot be
 * adapted to this board without rewriting its core. Every level makes
 * only legal moves (the engine validates), protects its king, values
 * captures, and considers all active opponents.
 *
 *   Level 1  Beginner   legal moves with light tactical instincts:
 *                       takes obvious free pieces, avoids leaving pieces
 *                       hanging to cheaper attackers.
 *   Level 2  Easy       greedy material: wins what it can, avoids simple
 *                       blunders, slight positional awareness.
 *   Level 3  Medium     full 1-ply evaluation — material vs all three
 *                       opponents, king safety, mobility, centre control,
 *                       promotion, check & mate-in-1 awareness.
 *   Level 4  Expert     2-ply search: my move vs every opponent's best
 *                       answer, capture-resolution (quiescence-lite),
 *                       mate delivery and mate-avoidance, with a time
 *                       budget so it always returns promptly.
 *
 * `chooseMove` may return a move carrying a `promotion` field
 * ('Q'|'R'|'B'|'N') — pass it through to engine.makeMove.
 */

// NOTE: deliberately NOT named PIECE_VALUE — chess-engine.js declares that at
// top level, and a duplicate top-level const across <script> tags is a
// SyntaxError that kills this whole file in the browser.
const AI_PIECE_VALUE = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 1000 };

// Resolve the shared constants in both browser (script-tag global) and
// Node (test) environments.
const CHESS = (typeof CHESS_CONST !== 'undefined' && CHESS_CONST)
  ? CHESS_CONST
  : (typeof require !== 'undefined' ? require('./chess-engine.js').CHESS_CONST : { PLAYERS: ['red', 'blue', 'yellow', 'green'] });

const AI_LEVELS = [
  { id: 1, name: 'Beginner', desc: 'Learning the board — takes free pieces, rarely blunders big', thinkMs: 220 },
  { id: 2, name: 'Easy',     desc: 'Greedy for material, watch for simple traps',             thinkMs: 320 },
  { id: 3, name: 'Medium',   desc: 'Tactically sound — values safety, checks and mates',      thinkMs: 480 },
  { id: 4, name: 'Expert',   desc: 'Thinks ahead — punishes blunders, avoids mate threats',   thinkMs: 850 },
];

class ChessAI {
  constructor(level = 3) {
    this.level = level;
    this._deadline = 0;
  }

  chooseMove(engine, player) {
    const moves = engine.allLegalMoves(player);
    if (!moves.length) return null;
    switch (this.level) {
      case 1: return this._beginner(engine, player, moves);
      case 2: return this._easy(engine, player, moves);
      case 3: return this._medium(engine, player, moves);
      case 4: return this._expert(engine, player, moves);
      default: return this._medium(engine, player, moves);
    }
  }

  // ------------------------------------------------------------------
  // Shared helpers
  // ------------------------------------------------------------------

  _captureValue(engine, move) {
    if (move.enPassant && engine.enPassant) {
      const v = engine.grid[engine.enPassant.pawnAt[0]][engine.enPassant.pawnAt[1]];
      return v ? (AI_PIECE_VALUE[v.type] || 0) : 0;
    }
    const target = engine.grid[move.to[0]][move.to[1]];
    return target ? (AI_PIECE_VALUE[target.type] || 0) : 0;
  }

  _materialFor(engine, player) {
    let score = 0;
    for (let r = 0; r < 14; r++) {
      for (let c = 0; c < 14; c++) {
        const p = engine.grid[r][c];
        if (!p || !engine.isActive(p.player)) continue;
        const val = AI_PIECE_VALUE[p.type] || 0;
        if (p.player === player) score += val;
        else score -= val * 0.28; // three enemies that also fight each other
      }
    }
    return score;
  }

  /** Is the piece that just landed on move.to attacked after the move? */
  _hangingPenalty(engine, move, player) {
    const [tr, tc] = move.to;
    const undo = engine._applyRaw(move);
    const piece = engine.grid[tr][tc];
    let penalty = 0;
    if (piece && piece.type !== 'K') {
      const myValue = AI_PIECE_VALUE[piece.type] || 0;
      let attackedBy = null, defended = false;
      for (const opp of CHESS.PLAYERS) {
        if (opp === player || !engine.isActive(opp)) continue;
        if (engine.isSquareAttacked(tr, tc, opp)) {
          // find the cheapest attacker of this opponent
          let cheapest = Infinity;
          for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) {
            const p = engine.grid[r][c];
            if (p && p.player === opp && engine._pieceAttacks(r, c, tr, tc, p)) {
              cheapest = Math.min(cheapest, AI_PIECE_VALUE[p.type] || 0);
            }
          }
          if (attackedBy === null || cheapest < attackedBy) attackedBy = cheapest;
        }
      }
      // Defended by own army?
      for (let r = 0; r < 14 && !defended; r++) for (let c = 0; c < 14; c++) {
        const p = engine.grid[r][c];
        if (p && p.player === player && p.id !== piece.id && engine._pieceAttacks(r, c, tr, tc, p)) {
          defended = true; break;
        }
      }
      if (attackedBy !== null) {
        if (!defended) penalty = 0.92 * myValue;
        else if (attackedBy < myValue) penalty = 0.55 * (myValue - attackedBy) + 0.15 * myValue;
        else penalty = 0.12 * myValue;
      }
    }
    engine._undoRaw(undo);
    return penalty;
  }

  /** After playing `move` for `player`, does it checkmate an opponent? */
  _isMatingMove(engine, move, player) {
    const undo = engine._applyRaw(move);
    let mate = false;
    for (const opp of CHESS.PLAYERS) {
      if (opp === player || !engine.isActive(opp)) continue;
      if (engine.isInCheck(opp) && engine.allLegalMoves(opp).length === 0) {
        mate = true;
        break;
      }
    }
    engine._undoRaw(undo);
    return mate;
  }

  /** Does any opponent have a mate-in-1 against `player` in this position? */
  _opponentHasMate(engine, player) {
    for (const opp of CHESS.PLAYERS) {
      if (opp === player || !engine.isActive(opp)) continue;
      const replies = engine.allLegalMoves(opp);
      for (const rm of replies) {
        if (this._isMatingMove(engine, rm, opp)) return true;
      }
    }
    return false;
  }

  _orderMoves(engine, moves) {
    return [...moves].sort((a, b) => {
      const pa = (a.promotion ? 8 : 0) + this._captureValue(engine, a) * 2 + (a.castle ? 0.5 : 0);
      const pb = (b.promotion ? 8 : 0) + this._captureValue(engine, b) * 2 + (b.castle ? 0.5 : 0);
      return pb - pa;
    });
  }

  _bestPromotion(engine, move, player) {
    // Small selection: try each promotion via quick eval.
    let best = 'Q', bestScore = -Infinity;
    for (const promo of ['Q', 'R', 'B', 'N']) {
      const undo = engine._applyRaw(move);
      const at = engine.grid[move.to[0]][move.to[1]];
      const savedType = at.type;
      at.type = promo;
      const score = this._materialFor(engine, player) + (AI_PIECE_VALUE[promo] || 0) * 0.15;
      at.type = savedType;
      engine._undoRaw(undo);
      if (score > bestScore) { bestScore = score; best = promo; }
    }
    return best;
  }

  // ------------------------------------------------------------------
  // Level 1 — Beginner
  // ------------------------------------------------------------------

  _beginner(engine, player, moves) {
    const captures = moves.filter(m => m.capture);
    const pool = captures.length && Math.random() < 0.75 ? captures : moves;
    // Avoid the most obvious self-hangs most of the time.
    const scored = pool.map(m => ({ m, hang: this._hangingPenalty(engine, m, player) }));
    const safe = scored.filter(x => x.hang < 1.5);
    const pickFrom = (safe.length ? safe : scored).map(x => x.m);
    const move = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    return this._withPromotion(engine, move, player);
  }

  // ------------------------------------------------------------------
  // Level 2 — Easy
  // ------------------------------------------------------------------

  _easy(engine, player, moves) {
    let best = null, bestScore = -Infinity;
    for (const m of moves) {
      const promoBonus = engine.isPromotion(m) ? 8.2 : 0;
      const gain = this._captureValue(engine, m) + promoBonus - this._hangingPenalty(engine, m, player) * 0.9;
      const noise = Math.random() * 1.6;
      const score = gain + noise + (m.castle ? 0.4 : 0);
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return this._withPromotion(engine, best || moves[0], player);
  }

  // ------------------------------------------------------------------
  // Level 3 — Medium
  // ------------------------------------------------------------------

  _evaluate(engine, player) {
    let score = this._materialFor(engine, player);
    // King safety.
    const king = engine.findKing(player);
    if (!king) return -10000;
    let danger = 0;
    for (const opp of CHESS.PLAYERS) {
      if (opp === player || !engine.isActive(opp)) continue;
      if (engine.isSquareAttacked(king[0], king[1], opp)) danger += 2.6;
    }
    score -= danger;
    // Mobility.
    score += engine.allPseudoMoves(player).length * 0.012;
    // Centre control (the 4x4 core).
    for (let r = 5; r <= 8; r++) {
      for (let c = 5; c <= 8; c++) {
        const p = engine.grid[r][c];
        if (p && p.player === player) score += 0.12;
      }
    }
    return score;
  }

  _medium(engine, player, moves) {
    const ordered = this._orderMoves(engine, moves);
    const scored = [];
    for (const m of ordered) {
      const isMate = this._isMatingMove(engine, m, player);
      const undo = engine._applyRaw(m);
      let score = this._evaluate(engine, player);
      engine._undoRaw(undo);
      score += this._captureValue(engine, m) * 0.35;
      if (engine.isPromotion(m)) score += 8.5; // pawn becomes a major piece
      score -= this._hangingPenalty(engine, m, player) * 0.85;
      if (isMate) score += 5000;
      scored.push({ m, score: score + Math.random() * 0.55 });
    }
    scored.sort((a, b) => b.score - a.score);
    return this._withPromotion(engine, scored[0].m, player);
  }

  // ------------------------------------------------------------------
  // Level 4 — Expert
  // ------------------------------------------------------------------

  _expert(engine, player, moves) {
    this._deadline = Date.now() + 900;
    // Mate-in-1 scan across ALL moves first (cheap: only check-givers do
    // real work), so a mating move can never fall outside the sampling
    // window below.
    for (const m of moves) {
      if (this._isMatingMove(engine, m, player)) {
        return this._withPromotion(engine, m, player);
      }
    }
    const ordered = this._orderMoves(engine, moves).slice(0, 26);
    let best = null, bestScore = -Infinity;

    for (const m of ordered) {
      if (Date.now() > this._deadline && best) break;
      const undo = engine._applyRaw(m);
      let score = this._evaluate(engine, player) * 1.0;
      // Worst-case opponent answer (sampled).
      let worst = 0;
      for (const opp of CHESS.PLAYERS) {
        if (opp === player || !engine.isActive(opp)) continue;
        const replies = this._orderMoves(engine, engine.allLegalMoves(opp)).slice(0, 10);
        let oppBest = 0;
        for (const rm of replies) {
          if (Date.now() > this._deadline) break;
          const gain = this._captureValue(engine, rm);
          const mate = this._isMatingMove(engine, rm, opp);
          const val = gain + (mate ? 200 : 0) - this._hangingPenalty(engine, rm, opp) * 0.6;
          if (val > oppBest) oppBest = val;
        }
        worst = Math.max(worst, oppBest);
      }
      score -= worst * 1.05;
      engine._undoRaw(undo);

      score += this._captureValue(engine, m) * 0.4;
      if (engine.isPromotion(m)) score += 8.5;
      score -= this._hangingPenalty(engine, m, player) * 0.95;
      if (m.castle) score += 0.5;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return this._withPromotion(engine, best || ordered[0], player);
  }

  _withPromotion(engine, move, player) {
    if (!move) return null;
    if (engine.isPromotion(move)) {
      return { ...move, promotion: this._bestPromotion(engine, move, player) };
    }
    return move;
  }

  // ------------------------------------------------------------------
  // Hint support (used by the Hint button)
  // ------------------------------------------------------------------

  /**
   * Returns { move, score, reason } — a human-readable recommendation
   * for the side to move.
   */
  analyze(engine, player) {
    const moves = engine.allLegalMoves(player);
    if (!moves.length) return null;
    const wasLevel = this.level;
    this.level = 4;
    const move = this._expert(engine, player, moves);
    this.level = wasLevel;

    const inCheck = engine.isInCheck(player);
    let reason = 'A solid developing move.';
    if (this._isMatingMove(engine, move, player)) reason = 'Checkmate! This move ends a rival.';
    else if (move.capture && this._captureValue(engine, move) >= 5) reason = `Wins a ${this._captureValue(engine, move) >= 9 ? 'queen' : 'rook or bishop'}.`;
    else if (move.capture) reason = 'Captures material safely.';
    else if (inCheck) reason = 'Gets your king out of check.';
    else if (engine.isPromotion(move)) reason = 'Promotes a pawn with tempo.';
    else if (move.castle) reason = 'Castles — tuck the king away and connect the rooks.';
    else if (this._hangingPenalty(engine, move, player) < 0.4) reason = 'Improves your position without risk.';
    return { move, reason };
  }
}

if (typeof window !== 'undefined') {
  window.ChessAI = ChessAI;
  window.AI_LEVELS = AI_LEVELS;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ChessAI, AI_LEVELS };
}
