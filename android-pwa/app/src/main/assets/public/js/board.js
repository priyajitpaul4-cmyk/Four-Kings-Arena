/**
 * board.js — BoardView
 * ---------------------------------------------------------------------------
 * Renders the authentic 4-player cross board (14×14 grid with the four 3×3
 * corners removed = 160 playable squares) and handles ALL direct board
 * interaction: selection, legal-move hints, tap/click and keyboard moves,
 * move animation, and the pawn-promotion chooser.
 *
 * Pieces render as real game-state pieces in one of the shipped skins
 * (js/pieces.js SVG sets) or the minimal glyph skin. Nothing here is
 * decorative: every piece element maps to a live engine square.
 *
 * Orientation: `orientation` is the COLOUR seated at the bottom of the
 * screen. The rotation keeps every colour's own back rank "behind" it.
 * Rotation mapping used: visual (rr, cc) = data (r, c) transformed by
 * rotating so `orientation` sits at the bottom. For orientation 'red'
 * (the natural diagram) the identity mapping is used.
 *
 * Public API:
 *   new BoardView(container, opts)
 *     opts.onMove(from, to, promotion)   – user completed a move
 *     opts.onSelect(square|null)         – selection changed
 *     opts.onIllegal()                   – user clicked an illegal target
 *     opts.getLegalMoves(from)           – array of engine moves for hints
 *     opts.isPromotion(from, to)         – would this move promote?
 *   board.render(engine)                 – full redraw from engine state
 *   board.setActivePlayer(color|null)    – whose pieces may be selected
 *   board.setOrientation(color)          – seat a colour at the bottom
 *   board.setShowLegal(bool)
 *   board.setSkin(skinId)                – 'staunton'|'royal'|'crystal'|
 *                                          'medieval'|'future'|'cartoon'|
 *                                          'minimal'
 *   board.setTheme(themeId)              – board colour theme
 *   board.setTilt(bool)                  – 3D board tilt effect
 *   board.setAnimations(bool)
 *   board.animateMove(from, to, done)    – slide a piece, then callback
 *   board.highlightSquares(list)         – e.g. hint arrows/squares
 *   board.clearSelection()
 *   board.focusBoard()                   – keyboard cursor starts moving
 */

const THREE_ARMS_ORDER = ['yellow', 'blue', 'green', 'red'];

const pieceGlyphs = {
  red:    { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' },
  blue:   { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' },
  yellow: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' },
  green:  { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' },
};

// Army colours for the SVG skins (kept in sync with css :root --p-* vars).
const PLAYER_HEX = {
  red: '#d64545',
  blue: '#3b82c4',
  yellow: '#d9a62e',
  green: '#3fa65c',
};

// 14×14 logical coordinate → visual rotation. `rotatePoint(r, c, orientation)`
// returns the visual (row, col) of data square (r, c) so that `orientation`
// appears at the bottom of the screen. Valid cells are preserved.
function rotatePoint(r, c, orientation) {
  switch (orientation) {
    case 'green':  return [13 - c, r];        // green at bottom
    case 'yellow': return [13 - r, 13 - c];   // yellow at bottom
    case 'blue':   return [c, 13 - r];        // blue at bottom
    default:       return [r, c];             // red at bottom (identity)
  }
}
// Inverse: visual (row, col) → data (r, c).
function unrotatePoint(rr, cc, orientation) {
  switch (orientation) {
    case 'green':  return [cc, 13 - rr];
    case 'yellow': return [13 - rr, 13 - cc];
    case 'blue':   return [13 - cc, rr];
    default:       return [rr, cc];
  }
}

// NOTE: no local squareName here — chess-engine.js declares one at top level and
// duplicate top-level declarations collide in the shared <script> scope. Use
// CHESS_CONST.squareName (identical signature).

class BoardView {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = opts;
    this.orientation = 'red';
    this.showLegal = true;
    this.skin = 'staunton';
    this.theme = 'classic';
    this.tilt = false;
    this.animations = true;
    this.activePlayer = null;
    this.selected = null;
    this.legalForSelected = [];
    this.hintSquares = [];
    this.cursor = null;      // keyboard cursor data square [r, c]
    this._engine = null;
    this._promoEl = null;

    this.container.classList.add('fka-board', 'theme-' + this.theme);
    this.container.setAttribute('role', 'grid');
    this.container.setAttribute('aria-label', 'Four-player chess board');
    this.container.tabIndex = 0;

    this._onClick = this._onClick.bind(this);
    this._onKey = this._onKey.bind(this);
    this.container.addEventListener('click', this._onClick);
    this.container.addEventListener('keydown', this._onKey);
  }

  /* ----------------------------- rendering ----------------------------- */

  render(engine) {
    this._engine = engine;
    const board = this.container;
    board.className = 'fka-board theme-' + this.theme +
      (this.tilt ? ' tilt' : '') +
      (this.skin === 'minimal' ? ' skin-minimal' : ' skin-' + this.skin);
    board.innerHTML = '';
    const frag = document.createDocumentFragment();

    for (let rr = 0; rr < 14; rr++) {
      for (let cc = 0; cc < 14; cc++) {
        const [r, c] = unrotatePoint(rr, cc, this.orientation);
        const valid = CHESS_CONST.isValidCell(r, c);
        const cell = document.createElement('div');
        cell.className = 'fka-cell ' + (((r + c) % 2 === 0) ? 'shade-light' : 'shade-dark');
        if (!valid) {
          cell.classList.add('void');
          cell.setAttribute('aria-hidden', 'true');
        } else {
          cell.dataset.r = r;
          cell.dataset.c = c;
          cell.setAttribute('role', 'gridcell');
          cell.setAttribute('aria-label', CHESS_CONST.squareName(r, c));
          this._fillCell(cell, engine.grid[r][c], r, c);
        }
        if (this.selected && this.selected[0] === r && this.selected[1] === c) {
          cell.classList.add('selected');
        }
        if (this.hintSquares.some(s => s[0] === r && s[1] === c)) {
          cell.classList.add('hint-square');
        }
        if (this.cursor && this.cursor[0] === r && this.cursor[1] === c) {
          cell.classList.add('cursor');
        }
        frag.appendChild(cell);
      }
    }
    board.appendChild(frag);
    // seed the incremental-repaint signatures so the first sync() is a true no-op
    board.querySelectorAll('.fka-cell[data-r]').forEach(cell => {
      const r = +cell.dataset.r, c = +cell.dataset.c;
      const piece = engine.grid[r][c];
      const target = this.legalForSelected.find(m => m.to[0] === r && m.to[1] === c);
      cell.dataset.sig = (piece ? piece.type + piece.player + (piece.inert ? 'i' : '') : '-') +
        (target ? (target.capture ? 'c' : 'm') : '-');
    });
  }

  /**
   * Incremental repaint: update only the cells whose contents actually changed.
   *
   * `render()` rebuilds the whole 196-cell grid — needed when the orientation,
   * theme, skin or tilt change, but wasteful for a single move. `sync()` walks
   * the existing cells, compares a cheap per-cell signature (piece identity +
   * legal-move marker) and touches only what differs. Selections, hints and the
   * keyboard cursor are toggled as classes. Falls back to a full render if the
   * DOM does not look like a board (e.g. after an external re-render).
   */
  sync(engine) {
    this._engine = engine;
    const board = this.container;
    const all = board.querySelectorAll('.fka-cell');
    const live = board.querySelectorAll('.fka-cell[data-r]');
    if (!engine || all.length !== 196 || live.length !== 160) { this.render(engine); return; }

    live.forEach(cell => {
      const r = +cell.dataset.r, c = +cell.dataset.c;
      const piece = engine.grid[r][c];
      const target = this.legalForSelected.find(m => m.to[0] === r && m.to[1] === c);
      const sig = (piece ? piece.type + piece.player + (piece.inert ? 'i' : '') : '-') +
        (target ? (target.capture ? 'c' : 'm') : '-');
      if (cell.dataset.sig !== sig) {
        cell.dataset.sig = sig;
        cell.querySelectorAll('.fka-piece, .move-dot, .capture-dot').forEach(n => n.remove());
        this._fillCell(cell, piece, r, c);
      }
      const sel = !!this.selected && this.selected[0] === r && this.selected[1] === c;
      if (sel !== cell.classList.contains('selected')) cell.classList.toggle('selected', sel);
      const hint = this.hintSquares.some(s => s[0] === r && s[1] === c);
      if (hint !== cell.classList.contains('hint-square')) cell.classList.toggle('hint-square', hint);
      const cur = !!this.cursor && this.cursor[0] === r && this.cursor[1] === c;
      if (cur !== cell.classList.contains('cursor')) cell.classList.toggle('cursor', cur);
    });
  }

  _fillCell(cell, piece, r, c) {
    if (!piece) {
      // legal-move dot
      const move = this.legalForSelected.find(m => m.to[0] === r && m.to[1] === c);
      if (move) {
        const dot = document.createElement('div');
        dot.className = move.capture ? 'capture-dot' : 'move-dot';
        cell.appendChild(dot);
      }
      return;
    }
    const el = document.createElement('div');
    el.className = 'fka-piece player-' + piece.player + (piece.inert ? ' inert' : '');
    if (this.skin === 'minimal') {
      el.textContent = pieceGlyphs[piece.player][piece.type];
    } else {
      el.innerHTML = pieceSVG(piece.type, PLAYER_HEX[piece.player], { skin: this.skin, inert: !!piece.inert });
    }
    cell.appendChild(el);
    const move = this.legalForSelected.find(m => m.to[0] === r && m.to[1] === c);
    if (move) {
      const dot = document.createElement('div');
      dot.className = 'capture-dot';
      cell.appendChild(dot);
    }
  }

  /* ---------------------------- interaction ---------------------------- */

  _onClick(e) {
    const cell = e.target.closest('.fka-cell');
    if (!cell || cell.classList.contains('void')) return;
    const r = +cell.dataset.r, c = +cell.dataset.c;
    this.cursor = [r, c];
    this._activateSquare(r, c);
  }

  _onKey(e) {
    if (e.key === 'Escape') {
      this.clearSelection();
      return;
    }
    const deltas = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (deltas[e.key]) {
      e.preventDefault();
      let [dr, dc] = deltas[e.key];
      // translate visual direction to data direction
      const map = {
        red:    { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] },
        green:  { up: [0, -1], down: [0, 1], left: [1, 0], right: [-1, 0] },
        yellow: { up: [1, 0], down: [-1, 0], left: [0, 1], right: [0, -1] },
        blue:   { up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0] },
      }[this.orientation];
      const dir = dr === -1 ? 'up' : dr === 1 ? 'down' : dc === -1 ? 'left' : 'right';
      [dr, dc] = map[dir];
      if (!this.cursor) {
        // start near the active player's king
        this.cursor = this._startCursor();
      }
      for (let step = 0; step < 14; step++) {
        const nr = this.cursor[0] + dr, nc = this.cursor[1] + dc;
        if (nr < 0 || nr > 13 || nc < 0 || nc > 13) break;
        if (this._engine && this._engine.isValidSquare(nr, nc)) { this.cursor = [nr, nc]; break; }
        this.cursor = [nr, nc];
      }
      this.render(this._engine);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (this.cursor) this._activateSquare(this.cursor[0], this.cursor[1]);
    }
  }

  _startCursor() {
    if (this._engine && this.activePlayer) {
      const king = this._engine.findKing(this.activePlayer);
      if (king) return [king[0], king[1]];
    }
    return [6, 6];
  }

  _activateSquare(r, c) {
    const engine = this._engine;
    if (!engine) return;
    const piece = engine.grid[r][c];

    if (this.selected) {
      const move = this.legalForSelected.find(m => m.to[0] === r && m.to[1] === c);
      if (move) {
        if (this.opts.isPromotion && this.opts.isPromotion(this.selected, [r, c])) {
          this._openPromotion(this.selected, [r, c]);
        } else {
          const from = this.selected;
          this.clearSelection();
          this.opts.onMove(from, [r, c], null);
        }
        return;
      }
    }

    if (piece && !piece.inert && this.activePlayer === piece.player) {
      this.selected = [r, c];
      this.legalForSelected = this.opts.getLegalMoves ? this.opts.getLegalMoves([r, c]) : [];
      if (this.opts.onSelect) this.opts.onSelect([r, c]);
      this.render(engine);
    } else if (this.selected) {
      this.clearSelection();
      if (this.opts.onIllegal) this.opts.onIllegal();
    }
  }

  clearSelection() {
    this.selected = null;
    this.legalForSelected = [];
    this._closePromotion();
    if (this._engine) this.render(this._engine);
    if (this.opts.onSelect) this.opts.onSelect(null);
  }

  /* --------------------------- promotion UI ---------------------------- */

  _openPromotion(from, to) {
    this._closePromotion();
    const overlay = document.createElement('div');
    overlay.className = 'promo-overlay';
    const box = document.createElement('div');
    box.className = 'promo-box';
    box.innerHTML = '<p>Promote to</p>';
    const row = document.createElement('div');
    row.className = 'promo-row';
    ['Q', 'R', 'B', 'N'].forEach(t => {
      const btn = document.createElement('button');
      btn.className = 'promo-btn';
      btn.setAttribute('aria-label', 'Promote to ' + ({ Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' })[t]);
      if (this.skin === 'minimal') {
        btn.textContent = pieceGlyphs[this.activePlayer][t];
      } else {
        btn.innerHTML = pieceSVG(t, PLAYER_HEX[this.activePlayer], { skin: this.skin });
      }
      btn.addEventListener('click', () => {
        this._closePromotion();
        const f = from, tt = to;
        this.clearSelection();
        this.opts.onMove(f, tt, t);
      });
      row.appendChild(btn);
    });
    box.appendChild(row);
    overlay.appendChild(box);
    this.container.appendChild(overlay);
    this._promoEl = overlay;
  }

  _closePromotion() {
    if (this._promoEl) { this._promoEl.remove(); this._promoEl = null; }
  }

  /* ------------------------------ moves -------------------------------- */

  animateMove(from, to, done) {
    if (!this.animations || !this._engine) { done(); return; }
    const cellFrom = this._cellAt(from[0], from[1]);
    const cellTo = this._cellAt(to[0], to[1]);
    const pieceEl = cellFrom && cellFrom.querySelector('.fka-piece');
    if (!cellFrom || !cellTo || !pieceEl) { done(); return; }

    const bRect = this.container.getBoundingClientRect();
    const fRect = cellFrom.getBoundingClientRect();
    const tRect = cellTo.getBoundingClientRect();
    const dx = tRect.left - fRect.left;
    const dy = tRect.top - fRect.top;

    pieceEl.classList.add('sliding');
    pieceEl.style.transform = `translate(${dx}px, ${dy}px)`;
    const finish = () => {
      pieceEl.removeEventListener('transitionend', finish);
      done();
    };
    pieceEl.addEventListener('transitionend', finish, { once: true });
    // Fallback if transitionend never fires (e.g. display:none mid-animation)
    setTimeout(finish, 260);
    void bRect;
  }

  _cellAt(r, c) {
    return this.container.querySelector(`.fka-cell[data-r="${r}"][data-c="${c}"]`);
  }

  highlightSquares(list) {
    this.hintSquares = list || [];
    if (this._engine) this.render(this._engine);
  }

  /* ------------------------------ config ------------------------------- */

  setActivePlayer(color) { this.activePlayer = color; }

  setOrientation(color) {
    this.orientation = color;
    if (this._engine) this.render(this._engine);
  }

  setShowLegal(v) { this.showLegal = !!v; }

  setSkin(skin) {
    this.skin = skin;
    if (this._engine) this.render(this._engine);
  }

  setTheme(theme) {
    this.theme = theme;
    if (this._engine) this.render(this._engine);
    else this.container.className = 'fka-board theme-' + theme;
  }

  setTilt(on) {
    this.tilt = !!on;
    if (this._engine) this.render(this._engine);
  }

  setAnimations(on) { this.animations = !!on; }

  focusBoard() {
    this.container.focus();
    if (!this.cursor && this._engine) {
      this.cursor = this._startCursor();
      this.render(this._engine);
    }
  }
}

if (typeof window !== 'undefined') {
  window.BoardView = BoardView;
  window.rotatePoint = rotatePoint;
  // Shared with app.js so the player-panel avatars use the very same artwork.
  window.PLAYER_HEX = PLAYER_HEX;
  window.pieceGlyphs = pieceGlyphs;
}
