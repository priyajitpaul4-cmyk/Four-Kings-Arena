/**
 * arena.js
 * -----------------------------------------------------------------------
 * Responsibilities:
 *
 * 1. ArenaFit — measure the space the four-sided arena really has, then set
 *    the board to the largest square that fits and publish the geometry as
 *    CSS custom properties on the arena:
 *
 *        --fka-board   board side length (px)
 *        --fka-cell    one of the board's 14 columns (px)
 *        --fka-gutter  gap between the arena's left edge and the board
 *        --fka-top     gap between the arena's top edge and the board
 *
 *    The mobile corner panels (identity bar + timer pill) are laid out
 *    entirely from those variables, so a timer can never drift away from
 *    its army's side and the board can never be wider than the viewport.
 *
 *    Measurements come from the real DOM:
 *      · compact layout (portrait phone/tablet) — the arena itself is the
 *        viewport-limited box, so clientWidth/clientHeight ARE the budget.
 *      · desktop / landscape — the board lives in the middle grid column,
 *        so the budget is the space between the left and right panel
 *        columns, measured from their real client rects.
 *
 * 2. applyPanelOrientation(orientation) — the four player panels
 *    (#panel-red/blue/yellow/green) are plain <div>s in index.html. This is
 *    the ONLY thing that assigns them a side (top/right/bottom/left), based
 *    on which colour currently faces the viewer at the bottom of the board.
 *    Panels are positioned by SIDE, never by colour, so rotating the board
 *    moves every timer with its army instead of scrambling the seating.
 */

const FKA_COMPACT_QUERY = '(orientation: portrait) and (max-width: 900px)';
const FKA_SHORT_LANDSCAPE_QUERY = '(orientation: landscape) and (max-height: 500px)';

const ArenaFit = {
  _ro: null,
  _apply: null,
  _lastSize: 0,
  _raf: 0,

  _matches(q) {
    if (typeof window.matchMedia !== 'function') return false;
    try { return window.matchMedia(q).matches; } catch (e) { return false; }
  },

  /** The reference four-corner layout: portrait phones & small tablets. */
  isCompact() {
    return this._matches(FKA_COMPACT_QUERY);
  },

  /** Compact chrome (control sheet instead of the wide bar). */
  useCompactChrome() {
    return this.isCompact() || this._matches(FKA_SHORT_LANDSCAPE_QUERY);
  },

  /** Board budget: { width, height } in CSS px. */
  _budget(wrapEl, compact) {
    const arenaEl = wrapEl.closest('.arena') || wrapEl.parentElement;
    if (!arenaEl) return { width: 0, height: 0 };

    if (compact) {
      const cs = getComputedStyle(arenaEl);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      return {
        width: Math.max(0, arenaEl.clientWidth - padX),
        height: Math.max(0, arenaEl.clientHeight - padY),
      };
    }

    // Desktop / landscape grid: the board column sits between the two
    // player columns. Measure those panels rather than parsing grid tracks.
    const arenaRect = arenaEl.getBoundingClientRect();
    const sidePanels = Array.from(arenaEl.querySelectorAll('.panel-left, .panel-right'));
    if (sidePanels.length === 2) {
      const leftRect = sidePanels.find(p => p.classList.contains('panel-left'));
      const rightRect = sidePanels.find(p => p.classList.contains('panel-right'));
      if (leftRect && rightRect) {
        const gap = parseFloat(getComputedStyle(arenaEl).columnGap) || 0;
        const lr = leftRect.getBoundingClientRect();
        const rr = rightRect.getBoundingClientRect();
        const width = (rr.left - lr.right) - gap * 2;
        if (width > 0) {
          return { width, height: arenaRect.height };
        }
      }
    }
    // Fallback: the wrap's own box (it is a grid cell in this layout).
    return { width: wrapEl.clientWidth, height: arenaRect.height };
  },

  watch(wrapEl, boardEl, opts) {
    if (!wrapEl || !boardEl) return;
    const minPx = (opts && opts.min) || 200;
    const maxPx = (opts && opts.max) || 720;

    const apply = () => {
      if (!wrapEl.isConnected) return;
      const screenEl = wrapEl.closest('.screen');
      // Only measure the game screen while it is the visible screen: a
      // display:none screen has no usable geometry.
      if (screenEl && !screenEl.classList.contains('active')) return;

      const compact = this.isCompact();
      const arenaEl = wrapEl.closest('.arena') || wrapEl.parentElement;
      const budget = this._budget(wrapEl, compact);
      const viewportW = window.innerWidth || document.documentElement.clientWidth;
      const viewportH = window.visualViewport ? window.visualViewport.height : window.innerHeight;

      let maxW = Math.min(budget.width || viewportW, viewportW);
      let maxH = Math.min(budget.height || viewportH, viewportH);
      // Before the first real layout pass (or in an unusual embedding) the
      // arena can report 0 — never leave the board unsized.
      if (maxW < minPx || maxH < minPx) {
        maxW = Math.min(viewportW * (compact ? 0.96 : 0.62), maxPx);
        maxH = viewportH * 0.7;
      }
      if (compact) {
        // Hug the viewport width like the reference design (board ≈ 96%).
        maxW = Math.min(maxW, viewportW * 0.96);
        // Leave a little vertical breathing room for the controls.
        maxH = maxH - 2;
      }
      if (maxW <= 0 || maxH <= 0) return;

      let size = Math.floor(Math.min(maxW, maxH));
      size = Math.max(minPx, Math.min(maxPx, size));

      // Never allow the board to exceed the viewport in either axis.
      if (size > viewportW) size = Math.floor(viewportW);
      if (size > viewportH) size = Math.floor(viewportH);

      boardEl.style.width = size + 'px';
      boardEl.style.height = size + 'px';

      if (arenaEl) {
        arenaEl.style.setProperty('--fka-board', size + 'px');
        arenaEl.style.setProperty('--fka-cell', (size / 14).toFixed(3) + 'px');

        if (compact) {
          const arenaW = arenaEl.clientWidth;
          const arenaH = arenaEl.clientHeight;
          const gutter = Math.max(0, (arenaW - size) / 2);
          const top = Math.max(0, (arenaH - size) / 2);
          arenaEl.style.setProperty('--fka-gutter', Math.round(gutter) + 'px');
          arenaEl.style.setProperty('--fka-top', Math.round(top) + 'px');
        } else {
          arenaEl.style.setProperty('--fka-gutter', '0px');
          arenaEl.style.setProperty('--fka-top', '0px');
        }
      }
      this._lastSize = size;
    };

    this._apply = apply;

    const schedule = () => {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => {
        this._raf = 0;
        apply();
      });
    };

    apply();

    const screenEl = wrapEl.closest('.screen');
    if ('ResizeObserver' in window) {
      if (this._ro) this._ro.disconnect();
      this._ro = new ResizeObserver(schedule);
      this._ro.observe(wrapEl);
      const arenaEl = wrapEl.closest('.arena');
      if (arenaEl) this._ro.observe(arenaEl);
      if (screenEl) this._ro.observe(screenEl);
    }
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', () => setTimeout(apply, 120));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => setTimeout(apply, 60));
    }
    // Fonts/first paint can change the chrome height slightly.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(apply).catch(() => {});
    setTimeout(apply, 300);
  },

  recalc() {
    if (this._apply) this._apply();
  },

  boardSize() {
    return this._lastSize;
  },
};

// For a given orientation (the colour shown at the BOTTOM of the board),
// which colour visually belongs on each of the other three sides. Kept in
// lockstep with BoardView's own rotation math in board.js.
const ORIENTATION_SIDES = {
  red:    { bottom: 'red',    left: 'blue',   top: 'yellow', right: 'green' },
  green:  { bottom: 'green',  left: 'red',    top: 'blue',   right: 'yellow' },
  yellow: { bottom: 'yellow', left: 'green',  top: 'red',    right: 'blue' },
  blue:   { bottom: 'blue',   left: 'yellow', top: 'green',  right: 'red' },
};

function applyPanelOrientation(orientation) {
  const sides = ORIENTATION_SIDES[orientation] || ORIENTATION_SIDES.red;
  const sideOfColor = {};
  Object.keys(sides).forEach(side => { sideOfColor[sides[side]] = side; });

  CHESS_CONST.PLAYERS.forEach(color => {
    const el = document.getElementById('panel-' + color);
    if (!el) return;
    el.classList.remove('panel-top', 'panel-left', 'panel-right', 'panel-bottom');
    const side = sideOfColor[color];
    el.classList.add('panel-' + side);
    el.dataset.side = side;
    // The avatar always faces the board's centre line, so upper/lower bands
    // need to know which side of the screen they are on.
    el.classList.remove('side-left', 'side-right');
    el.classList.add(side === 'top' || side === 'left' ? 'side-left' : 'side-right');
  });
}

if (typeof window !== 'undefined') {
  window.ArenaFit = ArenaFit;
  window.ORIENTATION_SIDES = ORIENTATION_SIDES;
  window.applyPanelOrientation = applyPanelOrientation;
}
