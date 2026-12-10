# ♛ Four Kings Arena — 4-Player Chess

A complete, playable **four-player chess** game for the browser — vanilla HTML/CSS/ES6 JavaScript, no build step, no framework, works offline (PWA). Four armies (Yellow, Blue, Green, Red) fight on one cross-shaped board until a single player is left standing.

<p align="center">
  <a href="https://deploy-preview-5--four-king-arena-chess.netlify.app/ ">
    <img src="https://img.shields.io/badge/♟_PLAY_NOW-FOUR_KINGS_ARENA-D4AF37?style=for-the-badge&logoColor=white" alt="Play Four Kings Arena"/>
  </a>
</p>

<p align="center">
  <a href="https://priyajitpaul4-cmyk.github.io/Four-Kings-Arena/">
    <img src="https://img.shields.io/badge/📱_INSTALL_APP-2EAD62?style=for-the-badge" alt="Install App">
  </a>
</p>

![board](assets/icons/icon.svg)

---


## The rules of Four Kings Arena

This game implements a **real four-player rules engine** — not two-player chess with extra pieces. The exact rules used (and enforced by `js/chess-engine.js`) are:

### Board
- A **14×14 grid with the four 3×3 corners removed** = **160 playable squares**, forming a cross.
- Four armies of 16 pieces start on the four arms, facing the centre:
  - **Yellow** — top arm (row 0 back rank `R N B K Q B N R`, pawns on row 1, cols 3–10)
  - **Blue** — left arm (col 0 back rank `R N B Q K B N R`, pawns on col 1, rows 3–10)
  - **Green** — right arm (col 13 back rank `R N B Q K B N R`, pawns on col 12, rows 3–10)
  - **Red** — bottom arm (row 13 back rank `R N B Q K B N R`, pawns on row 12, cols 3–10)

### Turn order
Clockwise: **Red → Blue → Yellow → Green**. Each player moves independently (free-for-all). 2v2 team play is a seating convention agreed by the players; the engine itself is FFA.

### Check & checkmate
- Only **active** enemies give check. Eliminated armies cannot check anyone.
- A player who is **checkmated** (in check, no legal move) is **eliminated immediately**.
- A player who is **stalemated** (no legal move, *not* in check) is **also eliminated** — this is the standard four-player treatment, and it makes mating nets in the centre far more dangerous than in two-player chess.
- A bare king with no legal moves loses. Capturing a king (normally impossible) eliminates that army as a safety net.

### Elimination
- **Checkmate / stalemate** → the king is removed and the army's remaining pieces stay on the board as grey, inert blockers that can still be captured (they cannot move or give check).
- **Resignation / timeout** → the whole army is removed from the board.

### Promotion (pinwheel)
Each army promotes on the rank farthest from its start, rotating around the board:

| Army | Promotes on |
|------|-------------|
| Red | row 6 |
| Blue | column 7 |
| Yellow | row 7 |
| Green | column 6 |

Pawns promote to **Queen, Rook, Bishop or Knight**. Default: auto-queen (house-rule toggle lets you choose each time).

### House rules (can be toggled at New Game setup)
- **Castling** (ON by default): each player may castle with any unmoved rook — the king moves two squares toward the rook and the rook hops over. The king may not castle out of, through, or into check from an active enemy. Both wings allowed.
- **En passant** (ON by default): after a pawn's double step, an enemy pawn on the adjacent file may capture as if it had moved one square — but only before the double-stepping pawn's army moves again (the right expires at the start of its owner's next turn, or immediately if that army is gone).

### Draws
- Agreement · threefold repetition (position + turn + castling/en-passant rights) · quiet-move rule (50 full moves without capture or pawn move) · insufficient material.

### Winning
**The last player standing wins.** There is no points-based scoring in this build (unlike chess.com FFA) — results drive your local rating instead.

*Difference from chess.com 4PC:* chess.com FFA scores points for pieces/checks and removes dead kings; here the game is pure last-player-standing, dead kings leave the board with grey blocker pieces, and castling/en passant are documented house-rule toggles. Everything else — board geometry, seating, turn order, pinwheel promotion, dead-army handling — matches the standard variant.

---

## Features

**Game modes** — 1 Human + 3 AI · 2 Humans + 2 AI · 3 Humans + 1 AI · 4 Humans (hot-seat) · 4 AI (watch mode) · Practice duel (2 armies) · Custom seat setup. (Online multiplayer needs a server and is honestly marked as “not yet” in the app — the Invite button issues a local room code placeholder.)

**AI** — four levels (Beginner / Easy / Medium / Expert) with real search: material + safety + check/mate awareness, mate-in-1 detection, promotion bonuses.

**Gameplay** — new game, pause/resume, restart, **undo/redo** (clocks restored too), hint (engine analysis with a reason), legal-move highlights, full move history (long algebraic: `d2-d4`, `e5xf6`, `Ng1xf3`, `O-O`, `d7-e8=Q`), captured pieces per player, elimination and winner ceremony, rematch, draw offers, resign.

**Clocks** — independent timers for all four players with increments: 1+0, 1+1, 2+0, 2+1, 3+0, 3+2, 5+0, 5+3, 10+0, 10+5, 15+10, 30+0, 30+20, custom minutes+increment. Low-time warnings, tenths under 10s, timeout = elimination.

**Save/resume** — autosave after every move; resume from the home screen.

**Sound & music** — Web Audio (no audio files): per-event SFX (select, move, capture, illegal, check, checkmate, promote, eliminate, victory, defeat, click, new-game, timer warning, draw) plus generative background music (lobby/gameplay/victory/defeat tracks). Master / music / SFX volume sliders, mute toggles, all persisted. Audio is gesture-gated — nothing autoplays before the first interaction.

**Customisation** — 8 board themes (Classic Wooden, Tournament Green, Rich Brown, Midnight, Emerald, Royal Purple, Golden, Ocean) · 6 parametric SVG piece skins (Staunton, Royal, Crystal, Medieval, Future, Cartoon) + minimal glyph skin · light/dark UI · 3D board tilt · animations on/off · move confirmation · coordinate and legal-move toggles.

**Learn & train** — interactive 10-step tutorial · 15 engine-verified tactical puzzles (mate in 1, mate in 2, forks, skewers, promotion, defence) · daily challenge · puzzle goal checking is done by the engine itself (a puzzle is solved when the engine proves the goal).

**Meta** — profile with rating & categories, statistics with results chart, game history (delete-able), 12 achievements, local arena ranking.

**Mobile-first arena UI** — the game screen is rebuilt around the reference layout: the 14×14 cross board is measured against the *free* area (viewport − header − controls − safe areas), so it is always completely visible, never cropped and never scrolls sideways. Four timer plaques sit in the corners, one cell off the board: identity bar (clock + avatar) plus a coloured countdown pill — Yellow top, Green right, Red bottom, Blue left, and they follow board rotation. Secondary controls collapse into a bottom sheet; a short-landscape breakpoint keeps the board usable on a phone turned sideways.

**Installable** — full PWA (manifest, service worker, maskable icons, offline shell) plus a Capacitor Android project.

**Accessibility** — full keyboard control (arrow-key board cursor, Enter/Space to move, Esc to cancel; U undo, Shift+U redo, H hint, P pause, R rotate, M mute), touch-friendly targets, ARIA labels on board and controls, responsive layout (desktop side panels → mobile top/bottom panels).

---

## Running it

No build step. Either open `index.html` directly, or serve the folder:

```bash
python3 -m http.server 8080
# → http://localhost:8080
```

## Tests

```bash
node tests/engine.test.js    # rules engine — 187 assertions
node tests/ai.test.js        # AI levels — 30 assertions
node tests/puzzles.test.js   # puzzles + tutorial verified against the engine — 396 assertions
node tests/realtag.test.js   # asset/id integrity + PWA & Android shell contract — 50 assertions
node tests/layout.test.js    # board-fitting maths at every target viewport — 88 assertions
node tests/css-audit.test.js # real CSS cascade audit at 11 viewports — 68 assertions
npm install --no-save jsdom && node tests/smoke.test.js  # full-app boot/interaction + repaint smoke — 72 assertions
```

`css-audit` parses the actual stylesheets, resolves media queries against a target viewport and picks the winning declaration by specificity/order, so the responsive contract is asserted without a headless browser. `smoke` boots the whole app in jsdom and drives it through real clicks. See **TESTING.md** for the full matrix and the known jsdom limitations.

Every puzzle and tutorial step in `js/training.js` is verified by the test suite against the real engine — solutions are legal and the goals (mate, fork, promotion, defence) are engine-proved, including “every defence loses” for the mate-in-2 studies.

## Project layout

```
index.html            screens + modals
css/                  style · board (themes, pieces) · responsive · game-premium · screens · arena-mobile
js/chess-engine.js    4-player rules engine (moves, check/mate, castling, en passant,
                      promotion pinwheel, eliminations, draws, serialize/restore)
js/ai.js              4-level AI + hint analysis
js/audio.js           SoundManager + generative MusicEngine
js/pieces.js          6 parametric SVG piece skins + glyph skin
js/board.js           BoardView: rendering, input, animation, promotion chooser, keyboard
js/arena.js           board fitting + panel orientation lockstep
js/timer.js           4 independent clocks with increment
js/storage.js         namespaced localStorage (settings, profile, history, saves)
js/training.js        15 puzzles + 10 tutorial steps + daily challenge (engine-verified)
js/ui.js              toast + confirm helpers
js/app.js             orchestration: modes, game flow, screens, settings, save/resume
tests/                engine · ai · puzzles · realtag · layout · css-audit · full-app smoke (jsdom)
manifest.json         PWA manifest            service-worker.js  offline app shell (fka-v4)
android-pwa/          Capacitor 6 Android project (see ANDROID.md)
scripts/              icon + Android asset generators, www sync
```

## Storage

Everything stays on-device under `fka:*` keys: `fka:settings`, `fka:profile`, `fka:history`, `fka:stats`, `fka:save`, `fka:puzzles`, `fka:ach`.

## Publishing (GitHub Pages)

The site is plain static files — no build. From a clean checkout:

```bash
git push origin main          # Pages serves the default branch root
```

Settings → Pages → *Source*: **Deploy from a branch**, branch `main`, folder `/ (root)`.
The service worker must be served over HTTPS (Pages always is) and will cache the new
version on the next visit after its cache name changes (`fka-v4`).

## Install as an app

**Android / desktop Chrome / Edge** — open the site, then either use the browser's
“Install app” entry or the in-app **Install** card on the home screen (Chrome only
shows `beforeinstallprompt` once the manifest + service worker + HTTPS requirements
are met). Installed it launches standalone, in portrait, with a branded splash.

**iOS Safari** — Share → *Add to Home Screen*. `apple-mobile-web-app-capable` and the
180px touch icon are already in place.

**Native APK/AAB** — see **ANDROID.md**. No APK is included in this repository: the
Android project is complete and synced, but building it needs a JDK and the Android
SDK, which are not available in the environment this was prepared in.
