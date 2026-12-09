/**
 * chess-engine.js — FOUR KINGS ARENA rules engine (v3)
 * -----------------------------------------------------------------------
 * A self-contained rules engine for 4-Player "Free-For-All" Chess on the
 * cross-shaped 14x14 board (four 3x3 corners removed = 160 squares).
 *
 * Written from scratch for this project — standard 2-player chess
 * libraries cannot represent the four-army board, the four-way turn
 * order, or elimination-based win conditions.
 *
 * ==================== DOCUMENTED RULESET ====================
 * (Also shown in the in-app Help → Rules screen. These are the exact
 * rules this engine implements.)
 *
 * 1. BOARD — 14x14 grid minus the four 3x3 corners (160 playable
 *    squares). Coordinates are (row, col), 0-based, row 0 at the top.
 *    Algebraic labels: file = a+col (a..n), rank = 14-row (1..14).
 *
 * 2. ARMIES — exactly as the reference layout:
 *      Yellow  row 0,  cols 3..10 : R N B K Q B N R
 *      Blue    col 0,  rows 3..10 : R N B Q K B N R
 *      Green   col 13, rows 3..10 : R N B Q K B N R
 *      Red     row 13, cols 3..10 : R N B Q K B N R
 *    (king/queen placement verified against the reference art; each army
 *    is 16 pieces: K Q R R B B N N P P P P P P P P.)
 *
 * 3. TURN ORDER — Red → Blue → Yellow → Green, repeating clockwise.
 *
 * 4. MOVEMENT — standard chess movement over valid cells only. Sliding
 *    pieces cannot pass through the removed corners; knights jump over
 *    them. Pawns step forward 1 (or 2 from their starting rank) and
 *    capture one step diagonally forward, toward the board centre.
 *
 * 5. PROMOTION — a pawn promotes when it reaches its owner's 8th rank
 *    (six steps from home — the same distance as standard chess):
 *      Red → row 6, Blue → col 7, Yellow → row 7, Green → col 6.
 *    These four lines form a pinwheel across the middle of the board.
 *    Promotion is a CHOICE: queen, rook, bishop or knight (auto-queen
 *    can be enabled in game options).
 *
 * 6. CASTLING (house rule, toggleable) — king moves two squares toward
 *    an unmoved rook of its own army along the back rank; the rook lands
 *    on the square the king crossed. Both wings. Allowed only if: the
 *    squares between are empty, the king is not in check, and the king's
 *    transit and arrival squares are not attacked by any ACTIVE enemy.
 *    Moving the king or that rook forfeits that side's castling right.
 *
 * 7. EN PASSANT (house rule, toggleable) — after a pawn's initial
 *    two-square step, an enemy pawn that could have captured it had it
 *    advanced one square may capture it "in passing" onto the skipped
 *    square. The right is open to ALL other armies and expires when the
 *    double-moving army's next turn arrives (one full round), the 4-player
 *    adaptation of the classic "immediately after" rule.
 *
 * 8. CHECK — a move is illegal if it leaves (or puts) your own king
 *    attacked by any ACTIVE enemy. Only living armies give check; the
 *    pieces of eliminated players are inert.
 *
 * 9. CHECKMATE & STALEMATE — a player with no legal move is eliminated
 *    immediately: checkmated if in check, stalemated otherwise (matching
 *    common 4-player practice). Their pieces stay on the board as inert
 *    "grey" blockers: they can still be captured and obstruct movement,
 *    but they no longer attack, check, or move.
 *
 * 10. RESIGNATION / TIME-OUT / KING CAPTURE — resigning or timing out
 *    removes that army from the board entirely. Capturing a king is a
 *    rare pseudo-legal safety net that instantly eliminates its owner
 *    (the army then becomes inert, as after checkmate).
 *
 * 11. VICTORY — the last active player wins. If a move leaves zero
 *    active players, the game is a draw.
 *
 * 12. DRAWS — by mutual agreement; by threefold repetition (same
 *    position, same player to move, same rights, three times); by the
 *    quiet-move rule (50 moves per remaining active army with no pawn
 *    move or capture); by insufficient material (only kings remain among
 *    active armies).
 * =============================================================
 */

const BOARD_SIZE = 14;

const PLAYERS = ['red', 'blue', 'yellow', 'green'];

const PLAYER_META = {
  red:    { label: 'Red',    hex: '#d64545', order: 0 },
  blue:   { label: 'Blue',   hex: '#3b82c4', order: 1 },
  yellow: { label: 'Yellow', hex: '#e0b03a', order: 2 },
  green:  { label: 'Green',  hex: '#3fa65c', order: 3 },
};

// Per-army geometry. For axis 'row' armies (red/yellow) the "line"
// values are rows; for axis 'col' armies (blue/green) they are columns.
const PLAYER_CONFIG = {
  red:    { forward: [-1, 0], axis: 'row', backRank: 13, pawnRank: 12, promoteLine: 6, homeEdge: 13 },
  blue:   { forward: [0, 1],  axis: 'col', backRank: 0,  pawnRank: 1,  promoteLine: 7, homeEdge: 0 },
  yellow: { forward: [1, 0],  axis: 'row', backRank: 0,  pawnRank: 1,  promoteLine: 7, homeEdge: 0 },
  green:  { forward: [0, -1], axis: 'col', backRank: 13, pawnRank: 12, promoteLine: 6, homeEdge: 13 },
};

// Back-rank piece order as seen from the viewer (left→right for row
// armies, top→bottom for col armies) — EXACTLY the reference layout.
const BACK_RANK_ORDER = {
  yellow: ['R', 'N', 'B', 'K', 'Q', 'B', 'N', 'R'],
  red:    ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'],
  blue:   ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'],
  green:  ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'],
};

const PIECE_VALUE = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 1000 };

function isValidCell(r, c) {
  if (r < 0 || r > 13 || c < 0 || c > 13) return false;
  const inMidRows = r >= 3 && r <= 10;
  const inMidCols = c >= 3 && c <= 10;
  return inMidRows || inMidCols;
}

function squareName(r, c) {
  return String.fromCharCode(97 + c) + (14 - r);
}

let _pieceIdCounter = 1;

class ChessEngine {
  /**
   * @param {object} [opts]
   * @param {object} [opts.houseRules] { castling: bool, enPassant: bool }
   */
  constructor(opts) {
    this.houseRules = {
      castling: !opts || !opts.houseRules || opts.houseRules.castling !== false,
      enPassant: !opts || !opts.houseRules || opts.houseRules.enPassant !== false,
    };
    this.reset();
  }

  reset() {
    this.grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
    this.eliminated = new Set();
    this.resigned = new Set();
    this.timedOut = new Set();
    this.turnOrder = [...PLAYERS];
    this.turnIndex = 0;
    this.moveHistory = [];
    this.capturedPieces = { red: [], blue: [], yellow: [], green: [] };
    this.status = 'active'; // active | finished
    this.winner = null;
    this.result = null; // { type: 'win'|'draw', reason }
    this.lastMove = null;
    this.enPassant = null; // { target:[r,c], pawnAt:[r,c], by:'red' }
    this.quietPlies = 0;
    this.positionCounts = {};
    this._setupPieces();
    this._countPosition();
  }

  _setupPieces() {
    const place = (r, c, type, player) => {
      this.grid[r][c] = { type, player, moved: false, id: _pieceIdCounter++ };
    };
    // Yellow — row 0 back rank + row 1 pawns, cols 3..10
    for (let i = 0; i < 8; i++) {
      const c = 3 + i;
      place(0, c, BACK_RANK_ORDER.yellow[i], 'yellow');
      place(1, c, 'P', 'yellow');
    }
    // Red — row 13 back rank + row 12 pawns, cols 3..10
    for (let i = 0; i < 8; i++) {
      const c = 3 + i;
      place(13, c, BACK_RANK_ORDER.red[i], 'red');
      place(12, c, 'P', 'red');
    }
    // Blue — col 0 back rank + col 1 pawns, rows 3..10
    for (let i = 0; i < 8; i++) {
      const r = 3 + i;
      place(r, 0, BACK_RANK_ORDER.blue[i], 'blue');
      place(r, 1, 'P', 'blue');
    }
    // Green — col 13 back rank + col 12 pawns, rows 3..10
    for (let i = 0; i < 8; i++) {
      const r = 3 + i;
      place(r, 13, BACK_RANK_ORDER.green[i], 'green');
      place(r, 12, 'P', 'green');
    }
  }

  cellAt(r, c) {
    if (!isValidCell(r, c)) return undefined;
    return this.grid[r][c];
  }

  isActive(player) {
    return !this.eliminated.has(player) && !this.resigned.has(player) && !this.timedOut.has(player);
  }

  activePlayers() {
    return PLAYERS.filter(p => this.isActive(p));
  }

  currentPlayer() {
    return this.turnOrder[this.turnIndex];
  }

  // ------------------------------------------------------------------
  // Attack detection / move generation
  // ------------------------------------------------------------------

  _slide(r, c, player, dirs, out) {
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc;
      while (isValidCell(nr, nc)) {
        const occ = this.grid[nr][nc];
        if (!occ) {
          out.push({ from: [r, c], to: [nr, nc] });
        } else {
          if (occ.player !== player) out.push({ from: [r, c], to: [nr, nc], capture: true });
          break;
        }
        nr += dr; nc += dc;
      }
    }
  }

  /** Pseudo-legal moves for one piece (geometry only — ignores self-check). */
  pseudoMovesForPiece(r, c) {
    const piece = this.grid[r][c];
    if (!piece || piece.inert) return [];   // dead-army pieces never move
    const { type, player } = piece;
    const moves = [];

    if (type === 'P') {
      const cfg = PLAYER_CONFIG[player];
      const [dr, dc] = cfg.forward;
      const oneR = r + dr, oneC = c + dc;
      if (isValidCell(oneR, oneC) && !this.grid[oneR][oneC]) {
        moves.push({ from: [r, c], to: [oneR, oneC] });
        const atStart = cfg.axis === 'row' ? r === cfg.pawnRank : c === cfg.pawnRank;
        const twoR = r + dr * 2, twoC = c + dc * 2;
        if (atStart && isValidCell(twoR, twoC) && !this.grid[twoR][twoC]) {
          moves.push({ from: [r, c], to: [twoR, twoC], double: true });
        }
      }
      // Diagonal captures.
      const perp = dr === 0 ? [[1, dc], [-1, dc]] : [[dr, 1], [dr, -1]];
      for (const [cr, cc] of perp) {
        const nr = r + cr, nc = c + cc;
        if (!isValidCell(nr, nc)) continue;
        const occ = this.grid[nr][nc];
        if (occ && occ.player !== player) {
          moves.push({ from: [r, c], to: [nr, nc], capture: true });
        } else if (!occ && this.enPassant && this.enPassant.target[0] === nr && this.enPassant.target[1] === nc
                   && this.enPassant.by !== player && this.grid[this.enPassant.pawnAt[0]][this.enPassant.pawnAt[1]]) {
          const victim = this.grid[this.enPassant.pawnAt[0]][this.enPassant.pawnAt[1]];
          if (victim && victim.player === this.enPassant.by &&
              (this.enPassant.pawnId == null || victim.id === this.enPassant.pawnId)) {
            moves.push({ from: [r, c], to: [nr, nc], capture: true, enPassant: true });
          }
        }
      }
    } else if (type === 'N') {
      const offsets = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
      for (const [dr, dc] of offsets) {
        const nr = r + dr, nc = c + dc;
        if (!isValidCell(nr, nc)) continue;
        const occ = this.grid[nr][nc];
        if (!occ) moves.push({ from: [r, c], to: [nr, nc] });
        else if (occ.player !== player) moves.push({ from: [r, c], to: [nr, nc], capture: true });
      }
    } else if (type === 'B') {
      this._slide(r, c, player, [[1,1],[1,-1],[-1,1],[-1,-1]], moves);
    } else if (type === 'R') {
      this._slide(r, c, player, [[1,0],[-1,0],[0,1],[0,-1]], moves);
    } else if (type === 'Q') {
      this._slide(r, c, player, [[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]], moves);
    } else if (type === 'K') {
      const offsets = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
      for (const [dr, dc] of offsets) {
        const nr = r + dr, nc = c + dc;
        if (!isValidCell(nr, nc)) continue;
        const occ = this.grid[nr][nc];
        if (!occ) moves.push({ from: [r, c], to: [nr, nc] });
        else if (occ.player !== player) moves.push({ from: [r, c], to: [nr, nc], capture: true });
      }
      if (this.houseRules.castling) this._castlingMoves(r, c, player, moves);
    }
    return moves;
  }

  /** The two castling rook slots for an army: [shortWing, longWing]. */
  _castlingSlots(player) {
    const cfg = PLAYER_CONFIG[player];
    const kingPos = this.findKing(player);
    if (!kingPos) return [];
    const [kr, kc] = kingPos;
    const along = cfg.axis === 'row' ? kc : kr; // king's coordinate along the back line
    const rookLine = cfg.backRank;
    const slots = [];
    for (const rookAt of [3, 10]) {
      const rook = cfg.axis === 'row' ? this.grid[rookLine][rookAt] : this.grid[rookAt][rookLine];
      if (rook && rook.player === player && rook.type === 'R') {
        slots.push({ rookAt, dist: Math.abs(along - rookAt) });
      }
    }
    slots.sort((a, b) => a.dist - b.dist);
    // Short wing = O-O (kingside), long wing = O-O-O (queenside).
    return slots.map((s, i) => ({ ...s, wing: i === 0 ? 'K' : 'Q' }));
  }

  _castlingMoves(r, c, player, out) {
    const piece = this.grid[r][c];
    if (!piece || piece.type !== 'K' || piece.moved) return;
    if (this.isInCheck(player)) return;
    const cfg = PLAYER_CONFIG[player];
    for (const slot of this._castlingSlots(player)) {
      const rook = cfg.axis === 'row' ? this.grid[cfg.backRank][slot.rookAt] : this.grid[slot.rookAt][cfg.backRank];
      if (!rook || rook.moved) continue;
      const step = Math.sign(slot.rookAt - (cfg.axis === 'row' ? c : r));
      if (step === 0) continue;
      // Squares between king and rook must be empty.
      let ok = true;
      for (let i = 1; i < Math.abs(slot.rookAt - (cfg.axis === 'row' ? c : r)); i++) {
        const sr = cfg.axis === 'row' ? r : r + step * i;
        const sc = cfg.axis === 'row' ? c + step * i : c;
        if (this.grid[sr][sc]) { ok = false; break; }
      }
      if (!ok) continue;
      // King transit + arrival squares must be safe from all active enemies.
      const transit = cfg.axis === 'row' ? [r, c + step] : [r + step, c];
      const arrive = cfg.axis === 'row' ? [r, c + 2 * step] : [r + 2 * step, c];
      const enemies = PLAYERS.filter(p => p !== player && this.isActive(p));
      const unsafe = sq => enemies.some(e => this.isSquareAttacked(sq[0], sq[1], e));
      if (unsafe(transit) || unsafe(arrive)) continue;
      out.push({
        from: [r, c], to: arrive, castle: slot.wing,
        rookFrom: [cfg.axis === 'row' ? cfg.backRank : slot.rookAt, cfg.axis === 'row' ? slot.rookAt : cfg.backRank],
      });
    }
  }

  allPseudoMoves(player) {
    const moves = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        if (p && p.player === player) moves.push(...this.pseudoMovesForPiece(r, c));
      }
    }
    return moves;
  }

  /** True if any ACTIVE piece of byPlayer attacks (r,c). */
  isSquareAttacked(r, c, byPlayer) {
    if (!this.isActive(byPlayer)) return false;
    for (let rr = 0; rr < BOARD_SIZE; rr++) {
      for (let cc = 0; cc < BOARD_SIZE; cc++) {
        const p = this.grid[rr][cc];
        if (!p || p.player !== byPlayer) continue;
        if (this._pieceAttacks(rr, cc, r, c, p)) return true;
      }
    }
    return false;
  }

  /** Geometry-only "does piece at (pr,pc) attack (r,c)" — no recursion. */
  _pieceAttacks(pr, pc, r, c, piece) {
    const dr = r - pr, dc = c - pc;
    switch (piece.type) {
      case 'P': {
        const [fr, fc] = PLAYER_CONFIG[piece.player].forward;
        return dr === fr && (dc === 1 || dc === -1);
      }
      case 'N':
        return (Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2);
      case 'K':
        return Math.max(Math.abs(dr), Math.abs(dc)) === 1;
      case 'B':
        return Math.abs(dr) === Math.abs(dc) && dr !== 0 && this._pathClear(pr, pc, r, c);
      case 'R':
        return (dr === 0 || dc === 0) && (dr !== 0 || dc !== 0) && this._pathClear(pr, pc, r, c);
      case 'Q':
        return ((Math.abs(dr) === Math.abs(dc) && dr !== 0) || ((dr === 0 || dc === 0) && (dr !== 0 || dc !== 0)))
               && this._pathClear(pr, pc, r, c);
    }
    return false;
  }

  _pathClear(pr, pc, r, c) {
    const sr = Math.sign(r - pr), sc = Math.sign(c - pc);
    let rr = pr + sr, cc = pc + sc;
    while (rr !== r || cc !== c) {
      if (!isValidCell(rr, cc)) return false; // path left the cross — cannot attack through it
      if (this.grid[rr][cc]) return false;
      rr += sr; cc += sc;
    }
    return isValidCell(r, c);
  }

  findKing(player) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        if (p && p.player === player && p.type === 'K') return [r, c];
      }
    }
    return null;
  }

  isInCheck(player) {
    if (!this.isActive(player)) return false;
    const king = this.findKing(player);
    if (!king) return false;
    return PLAYERS.some(opp => opp !== player && this.isActive(opp) && this.isSquareAttacked(king[0], king[1], opp));
  }

  /** Apply a move raw (geometry only). Returns undo info. */
  _applyRaw(move) {
    const [fr, fc] = move.from;
    const [tr, tc] = move.to;
    const piece = this.grid[fr][fc];
    const undo = { move, piece, captured: null, movedFlag: piece.moved, rookUndo: null, epSnapshot: this.enPassant };

    if (move.enPassant && this.enPassant) {
      const [pr, pc] = this.enPassant.pawnAt;
      undo.captured = this.grid[pr][pc];
      undo.epVictimSquare = [pr, pc];
      this.grid[pr][pc] = null;
      this.grid[tr][tc] = { ...piece, moved: true };
      this.grid[fr][fc] = null;
      return undo;
    }

    undo.captured = this.grid[tr][tc];
    this.grid[tr][tc] = { ...piece, moved: true };
    this.grid[fr][fc] = null;

    if (move.castle && move.rookFrom) {
      const [rr, rc] = move.rookFrom;
      const rook = this.grid[rr][rc];
      // Destination of rook = square the king crossed.
      const kingStepR = Math.sign(tr - fr), kingStepC = Math.sign(tc - fc);
      const rookDest = [fr + kingStepR, fc + kingStepC];
      undo.rookUndo = { from: move.rookFrom, to: rookDest, rook, movedFlag: rook.moved };
      this.grid[rookDest[0]][rookDest[1]] = { ...rook, moved: true };
      this.grid[rr][rc] = null;
    }
    return undo;
  }

  _undoRaw(undo) {
    const [fr, fc] = undo.move.from;
    const [tr, tc] = undo.move.to;
    this.grid[fr][fc] = { ...undo.piece, moved: undo.movedFlag };
    if (undo.epVictimSquare) {
      this.grid[tr][tc] = null;
      this.grid[undo.epVictimSquare[0]][undo.epVictimSquare[1]] = undo.captured;
    } else {
      this.grid[tr][tc] = undo.captured || null;
    }
    if (undo.rookUndo) {
      const { from, to, rook, movedFlag } = undo.rookUndo;
      this.grid[from[0]][from[1]] = { ...rook, moved: movedFlag };
      this.grid[to[0]][to[1]] = null;
    }
    this.enPassant = undo.epSnapshot;
  }

  legalMovesForPiece(r, c) {
    const piece = this.grid[r][c];
    if (!piece) return [];
    const pseudo = this.pseudoMovesForPiece(r, c);
    const legal = [];
    for (const m of pseudo) {
      const undo = this._applyRaw(m);
      const inCheck = this.isInCheck(piece.player);
      this._undoRaw(undo);
      if (!inCheck) legal.push(m);
    }
    return legal;
  }

  allLegalMoves(player) {
    if (!this.isActive(player)) return [];   // eliminated armies have no moves
    const moves = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        if (p && p.player === player) moves.push(...this.legalMovesForPiece(r, c));
      }
    }
    return moves;
  }

  /** Does this move push a pawn onto its promotion line? */
  isPromotion(move) {
    const piece = this.grid[move.from[0]][move.from[1]];
    if (!piece || piece.type !== 'P') return false;
    const cfg = PLAYER_CONFIG[piece.player];
    const coord = cfg.axis === 'row' ? move.to[0] : move.to[1];
    return coord === cfg.promoteLine;
  }

  // ------------------------------------------------------------------
  // Playing moves
  // ------------------------------------------------------------------

  /**
   * Apply a legal move. `promotion` is one of 'Q','R','B','N' and is
   * required when the move promotes a pawn (defaults to 'Q').
   */
  makeMove(move, promotion) {
    const piece = this.grid[move.from[0]][move.from[1]];
    if (!piece) return null;
    const player = piece.player;
    const isPawn = piece.type === 'P';
    const wasDouble = !!move.double;
    const isEP = !!move.enPassant;
    const isCastle = !!move.castle;
    const promotes = isPawn && this.isPromotion(move);

    let captured = null;
    let capturedSquare = null;
    if (isEP && this.enPassant) {
      capturedSquare = [...this.enPassant.pawnAt];
      captured = this.grid[capturedSquare[0]][capturedSquare[1]];
    } else {
      captured = this.grid[move.to[0]][move.to[1]];
      capturedSquare = [...move.to];
    }

    this._applyRaw(move);

    let promoted = false;
    let promotedTo = null;
    if (promotes) {
      promotedTo = promotion || 'Q';
      this.grid[move.to[0]][move.to[1]] = { type: promotedTo, player, moved: true, id: piece.id };
      promoted = true;
    }

    // En-passant bookkeeping: an existing right survives other moves for
    // a full round (it is cleared in _advanceTurn); a fresh double-step
    // replaces any older right.
    if (wasDouble && this.houseRules.enPassant) {
      const cfg = PLAYER_CONFIG[player];
      const [dr, dc] = cfg.forward;
      this.enPassant = {
        target: [move.from[0] + dr, move.from[1] + dc],
        pawnAt: [...move.to],
        pawnId: piece.id,
        by: player,
      };
    }

    if (captured) {
      this.capturedPieces[player].push(captured.type + ':' + captured.player);
      if (captured.type === 'K') this._eliminate(captured.player, 'king-captured');
    }

    this.quietPlies = (captured || isPawn) ? 0 : this.quietPlies + 1;

    const record = {
      player, piece: piece.type, from: [...move.from], to: [...move.to],
      capture: !!captured, capturedType: captured ? captured.type : null,
      capturedPlayer: captured ? captured.player : null,
      capturedSquare,
      promoted, promotedTo, castle: move.castle || null,
      enPassant: isEP, double: wasDouble,
      moveNumber: this.moveHistory.length + 1,
      notation: '',
    };
    record.notation = this._notation(record);
    this.moveHistory.push(record);
    this.lastMove = { from: [...move.from], to: [...move.to] };

    if (captured && captured.type === 'K') this._eliminate(captured.player, 'king-capture');
    this._postMoveChecks(player);
    if (this.status === 'active') this._advanceTurn();
    if (this.status === 'active') this._countPosition();
    return record;
  }

  _notation(rec) {
    // Long algebraic (unambiguous with four armies):
    //   d2-d4, e5xf6, e5xd6 e.p., d7-e8=Q, Ng1-f3, Ng1xf3, O-O, O-O-O
    const to = squareName(rec.to[0], rec.to[1]);
    const from = squareName(rec.from[0], rec.from[1]);
    let s;
    if (rec.castle) s = rec.castle === 'K' ? 'O-O' : 'O-O-O';
    else if (rec.piece === 'P') {
      s = from + (rec.capture ? 'x' : '-') + to + (rec.enPassant ? ' e.p.' : '') + (rec.promoted ? '=' + rec.promotedTo : '');
    } else {
      s = rec.piece + from + (rec.capture ? 'x' : '-') + to;
    }
    return s;
  }

  _eliminate(player, reason) {
    if (!this.isActive(player)) return;
    this.eliminated.add(player);
    // Rule 9: the army stays on the board as inert blockers — capturable
    // and obstructing, but they no longer move, attack or give check.
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        if (p && p.player === player) p.inert = true;
      }
    }
    this._checkForWinner(reason);
  }

  /** Resignation / time-out: the whole army leaves the board entirely. */
  _removeArmy(player) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        if (p && p.player === player) this.grid[r][c] = null;
      }
    }
  }

  /** After a move: detect mate/stalemate of any active army, then winner. */
  _postMoveChecks(justMoved) {
    for (const p of PLAYERS) {
      if (!this.isActive(p)) continue;
      const legal = this.allLegalMoves(p);
      if (legal.length === 0) {
        const inCheck = this.isInCheck(p);
        this._eliminate(p, inCheck ? 'checkmate' : 'stalemate');
      }
    }
    this._checkForWinner('elimination');
    void justMoved;
  }

  _checkForWinner(reason) {
    const active = this.activePlayers();
    if (active.length <= 1 && this.status === 'active') {
      this.status = 'finished';
      this.winner = active[0] || null;
      this.result = this.winner
        ? { type: 'win', reason, winner: this.winner }
        : { type: 'draw', reason: 'all-eliminated' };
    }
  }

  _advanceTurn() {
    const start = this.turnIndex;
    let attempts = 0;
    do {
      this.turnIndex = (this.turnIndex + 1) % this.turnOrder.length;
      attempts++;
    } while (!this.isActive(this.currentPlayer()) && attempts <= this.turnOrder.length);

    if (this.status !== 'active') return;

    // The en-passant right expires when the double-mover's army is to
    // move again (one full round), or immediately if that army is gone.
    if (this.enPassant &&
        (!this.isActive(this.enPassant.by) || this.currentPlayer() === this.enPassant.by)) {
      this.enPassant = null;
    }

    if (!this.isActive(this.currentPlayer())) {
      // All players eliminated mid-advance.
      this._checkForWinner('elimination');
      return;
    }
    void start;
  }

  // ------------------------------------------------------------------
  // Draw rules
  // ------------------------------------------------------------------

  _positionKey() {
    let s = '';
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        s += p ? (p.type + (p.player === 'red' ? 'r' : p.player === 'blue' ? 'b' : p.player === 'yellow' ? 'y' : 'g')) : '.';
      }
    }
    const rights = [];
    for (const player of PLAYERS) {
      for (const slot of this._castlingSlots(player)) {
        const rook = PLAYER_CONFIG[player].axis === 'row'
          ? this.grid[PLAYER_CONFIG[player].backRank][slot.rookAt]
          : this.grid[slot.rookAt][PLAYER_CONFIG[player].backRank];
        const king = this.findKing(player);
        const kingPiece = king ? this.grid[king[0]][king[1]] : null;
        if (rook && !rook.moved && kingPiece && !kingPiece.moved) rights.push(player[0] + slot.wing);
      }
    }
    const ep = this.enPassant ? this.enPassant.target.join(',') : '-';
    return s + '|' + this.turnIndex + '|' + rights.join('') + '|' + ep;
  }

  _countPosition() {
    const key = this._positionKey();
    this.positionCounts[key] = (this.positionCounts[key] || 0) + 1;
    if (this.status !== 'active') return;
    if (this.positionCounts[key] >= 3) {
      this.status = 'finished';
      this.winner = null;
      this.result = { type: 'draw', reason: 'repetition' };
      return;
    }
    const active = this.activePlayers().length;
    if (active > 0 && this.quietPlies >= 50 * active) {
      this.status = 'finished';
      this.winner = null;
      this.result = { type: 'draw', reason: 'quiet-move' };
      return;
    }
    // Insufficient material: every active army has only its king left.
    let onlyKings = true;
    for (let r = 0; r < BOARD_SIZE && onlyKings; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        if (p && this.isActive(p.player) && p.type !== 'K') { onlyKings = false; break; }
      }
    }
    if (onlyKings && this.activePlayers().length >= 1 && this.moveHistory.length > 0) {
      this.status = 'finished';
      this.winner = null;
      this.result = { type: 'draw', reason: 'insufficient-material' };
    }
  }

  // ------------------------------------------------------------------
  // Elimination entry points
  // ------------------------------------------------------------------

  resign(player) {
    if (!this.isActive(player)) return;
    this.resigned.add(player);
    this._removeArmy(player);
    this._checkForWinner('resignation');
    if (this.status === 'active' && this.currentPlayer() === player) this._advanceTurn();
    if (this.status === 'active') this._countPosition();
  }

  timeOut(player) {
    if (!this.isActive(player)) return;
    this.timedOut.add(player);
    this._removeArmy(player);
    this._checkForWinner('timeout');
    if (this.status === 'active' && this.currentPlayer() === player) this._advanceTurn();
    if (this.status === 'active') this._countPosition();
  }

  forceDraw(reason) {
    this.status = 'finished';
    this.winner = null;
    this.result = { type: 'draw', reason: reason || 'agreement' };
  }

  // ------------------------------------------------------------------
  // Persistence / undo
  // ------------------------------------------------------------------

  serialize() {
    return JSON.stringify({
      grid: this.grid,
      eliminated: [...this.eliminated],
      resigned: [...this.resigned],
      timedOut: [...this.timedOut],
      turnIndex: this.turnIndex,
      moveHistory: this.moveHistory,
      capturedPieces: this.capturedPieces,
      status: this.status,
      winner: this.winner,
      result: this.result,
      lastMove: this.lastMove,
      enPassant: this.enPassant,
      quietPlies: this.quietPlies,
      positionCounts: this.positionCounts,
      houseRules: this.houseRules,
    });
  }

  restore(serialized) {
    const s = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
    this.grid = s.grid;
    this.eliminated = new Set(s.eliminated);
    this.resigned = new Set(s.resigned);
    this.timedOut = new Set(s.timedOut);
    this.turnIndex = s.turnIndex;
    this.moveHistory = s.moveHistory;
    this.capturedPieces = s.capturedPieces;
    this.status = s.status;
    this.winner = s.winner;
    this.result = s.result;
    this.lastMove = s.lastMove;
    this.enPassant = s.enPassant || null;
    this.quietPlies = s.quietPlies || 0;
    this.positionCounts = s.positionCounts || {};
    if (s.houseRules) this.houseRules = s.houseRules;
    // Recompute piece id counter past any stored ids.
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const p = this.grid[r][c];
        if (p && p.id >= _pieceIdCounter) _pieceIdCounter = p.id + 1;
      }
    }
  }
}

const CHESS_CONST = {
  BOARD_SIZE, PLAYERS, PLAYER_META, PLAYER_CONFIG, BACK_RANK_ORDER,
  PIECE_VALUE, isValidCell, squareName,
};

if (typeof window !== 'undefined') {
  window.ChessEngine = ChessEngine;
  window.CHESS_CONST = CHESS_CONST;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ChessEngine, CHESS_CONST };
}
