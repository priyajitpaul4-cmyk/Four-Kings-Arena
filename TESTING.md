# Testing report — Four Kings Arena mobile/PWA upgrade

Everything below was actually executed in the preparation environment (Linux, Node 22,
no browser, no JDK/Android SDK). Commands are reproducible from the repository root.

```bash
node tests/engine.test.js
node tests/ai.test.js
node tests/puzzles.test.js
node tests/realtag.test.js
node tests/layout.test.js
node tests/css-audit.test.js
npm install --no-save jsdom && node tests/smoke.test.js
```

## 1. Result summary

| Suite | What it covers | Assertions | Result |
|---|---|---:|---|
| `engine.test.js` | 4-player rules engine: moves, check/mate, castling, en passant, pinwheel promotion, eliminations, draws, serialize/restore | 187 | **pass** |
| `ai.test.js` | All four AI levels, mate-in-1 detection, hint reasons | 30 | **pass** |
| `puzzles.test.js` | All 15 puzzles + 10 tutorial steps replayed against the real engine | 396 | **pass** |
| `realtag.test.js` | Asset/id integrity, manifest + service worker contract, Capacitor Android shell contract | 50 | **pass** |
| `layout.test.js` | Board-fitting maths and corner-panel geometry at 10 viewports | 88 | **pass** |
| `css-audit.test.js` | Real stylesheet cascade resolved at 11 viewports | 68 | **pass** |
| `smoke.test.js` | Whole app booted in jsdom and driven by real clicks, incl. incremental repaint | 72 | **pass** |
| **total** | | **891** | **0 failures** |

Nothing in the engine (`js/chess-engine.js`), the AI, the puzzle data or the timers was
modified, so the 613 assertions covering game correctness are the pre-existing suite
running unchanged against the upgraded UI.

## 2. Viewport matrix

Board size is measured by `ArenaFit` from the *free* area (viewport − header − control
row − safe-area insets), then clamped. Board must always fit, never scroll sideways,
never crop a square, and corner plaques must not overlap playable squares.

| Viewport | Board | % of width | Layout |
|---|---:|---:|---|
| 320×568 (small Android) | 307 px | 95.9 % | corner plaques, bottom sheet |
| 360×800 (standard Android) | 345 px | 95.8 % | corner plaques, bottom sheet |
| 375×812 (iPhone X) | 360 px | 96.0 % | corner plaques, bottom sheet |
| 390×844 (iPhone 14) | 374 px | 95.9 % | corner plaques, bottom sheet |
| 412×915 (Pixel 7) | 395 px | 95.9 % | corner plaques, bottom sheet |
| 430×932 (iPhone Pro Max) | 412 px | 95.8 % | corner plaques, bottom sheet |
| 768×1024 (iPad portrait) | 720 px | 93.8 % | corner plaques, wide bar |
| 844×390 (phone landscape) | 306 px | — | grid layout, compact header |
| 1024×1366 (iPad landscape) | 720 px | — | wide desktop layout |
| 1366×768 (laptop) | 640 px | — | wide desktop layout |
| 1920×1080 (desktop) | 720 px (cap) | — | wide desktop layout |

Checks performed per viewport (`layout.test.js`): the board is fully inside the
viewport; the upper plaques stay above the board's bottom edge and the lower plaques
below its top edge; the left and right plaques leave clear board between them; the
gutter is symmetric; each plaque is ≥ 44 CSS px (touch target); re-measuring on
`resize` / `orientationchange` / `visualViewport` change is idempotent (no drift, no
cumulative shrink); the board does not reset when the device rotates mid-game.

`css-audit.test.js` additionally asserts, from the real CSS cascade, that phones get
absolutely-positioned 3 × 1.75-cell corner plaques with board-relative typography, the
wide `#secondary-controls` bar is hidden in favour of `#ctrl-sheet`, `#ctrl-more` is
visible, the board has no ornate frame, and the page cannot scroll behind the board —
while 1366×768 and 1920×1080 keep the wide bar and grid-based panels.

## 3. Interaction matrix (jsdom, real clicks)

Run at all nine portrait/desktop sizes; identical results everywhere:

- board renders 196 cells, 160 playable, 64 pieces;
- tapping a pawn shows 2 legal-move dots, tapping a destination records exactly one move;
- compact chrome is selected on phones and not on desktop;
- `#ctrl-more` opens `#ctrl-sheet` with 5 controls, and each drives the real handler
  (pause/resume verified through `FKA.G.paused`);
- all four `#timer-*` pills are live and only the active seat ticks;
- tapping a panel rotates the board and re-orients the plaques in lockstep;
- panel markup keeps every legacy id (`#panel-<color>`, `#timer-<color>`, `#meta-<color>`);
- `placeGameControls()` moves the single set of control instances between the desktop
  bar and the sheet without duplicating ids (asserted in `smoke.test.js`);
- autosave writes `fka:save` after a move and `resumeSavedGame()` restores the same
  move count.

### Incremental repaint (performance)

`BoardView.sync()` replaces the full 196-cell rebuild that used to run after every
move. It compares a per-cell signature (piece type + owner + inert flag + legal-move
marker) and rewrites only the cells that differ — a normal move touches three or four.
`smoke.test.js` asserts that a no-op sync keeps the same DOM nodes, that a real move
lands on the destination and clears the origin, and that the resulting DOM is identical
cell-for-cell to what a full `render()` produces (so nothing can drift). Full renders
are still used where they belong: orientation, theme, skin, tilt and resume.

## 4. Visual verification

No headless browser is installable in the environment (`ld.so` mismatch with the
bundled Chromium, and the NSS stub prevents the sandbox from launching). Pixels were
therefore verified by rendering the reference layout analytically: a Python/Pillow
compositor draws the board, plaques and control row from the same numbers the engine
publishes (`--fka-board`, `--fka-cell`, `--fka-gutter`, `--fka-top`), at 320×568,
360×800, 430×932 and 844×390. The output was compared against the supplied reference
screenshot: same corner placement (one cell off the board), same 3 × 1.75 cell plaque
proportions, same Yellow-top / Green-right / Red-bottom / Blue-left order, same 46/48/52 px
control circles, and the board is fully visible with no cropping at every size.

This is a geometric proof, not a screenshot of the running browser. The final visual
sign-off should be a quick manual look on a real device (see §6) — the DOM/CSS
contracts it depends on are all covered by the automated suites above.

## 5. Known limitations / caveats

- **jsdom does not evaluate `max-width` / `max-height` media queries** and has no
  `matchMedia`. Anything responsive is therefore asserted through `css-audit.test.js`,
  which parses the stylesheets and resolves conditions itself, rather than through
  `getComputedStyle`.
- jsdom raises `RangeError: Maximum call stack size exceeded` internally when
  `getComputedStyle` runs over the `:has()`-heavy sheets; the harness avoids that call.
  It is a jsdom defect, reproducing in isolation on unrelated DOM operations, and not
  an application error — the app logs no exceptions of its own (`smoke.test.js`
  asserts an empty error list).
- Web Audio, Bluetooth-free haptics, service-worker lifecycle and the actual install
  prompt cannot be exercised in jsdom; they are guarded for absence in code and covered
  only by static contract assertions (`realtag.test.js`).
- **No APK/AAB was built.** There is no JDK, Gradle or Android SDK in this environment.
  The Capacitor project is complete and its web assets are synced, but compilation and
  device installation are unverified. See `ANDROID.md`.

## 6. Manual device checklist (5 minutes)

1. Open the site on a phone; home screen → *Play* → verify the whole board is visible
   and nothing scrolls sideways in portrait, rotate to landscape, rotate back.
2. Tap a piece, tap a destination, confirm one move and no page scroll/text selection.
3. Watch the active clock tick and the others hold; let one run under 10 s for the
   low-time state; pause and resume from the `⋯` sheet.
4. `⋯` → *History*, *Hint*, *Undo*, *Rotate*; press Android BACK once to close the
   sheet and once more to leave the game (it must not trap you).
5. Chrome menu → *Install app*; launch from the home screen; confirm standalone,
   portrait, safe areas and that the game resumes after a force-close.
