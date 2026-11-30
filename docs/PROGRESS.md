# HELL SHIFT — Live MVP Progress

> OpenCode maintains this project-wide MVP section. Antigravity’s UI implementation and visual QA log is retained below.

---

## MVP implementation status — OpenCode

### Completed (steps 1–4: MVP implemented, verified and uploaded)

- **Shared core** (`src/shared/**`): deterministic daily seed, BSP arena generation, DDA raycasting/collision, fixed-step combat simulation, waves, pickups, scoring. 29 shared tests.
- **Canvas renderer** (`src/client/render/**`): procedural wall/sprite textures, DDA column rendering with z-buffer sprite depth testing, centered double-barreled shotgun overlay, muzzle flash, damage tint, screen shake.
- **Game integration** (`src/client/game.tsx`): 60 Hz fixed-step accumulator loop, renderer wiring, keyboard/mouse-drag/pointer-lock/lookDelta input, score submission with live leaderboard refresh.
- **Server** (`src/server/**`): `/api/init` (UTC day, identity, Redis standing + leaderboard), `/api/score` (auth guard, stat validation, canonical score recomputation, best-score retention), menu/install internal endpoints. `src/server/core/validation.ts` rejects malformed days, out-of-range/non-integer stats, impossible ballistics (`shotsHit < 2 × kills`, too many shots for the reported duration) and forged victories; the client `score` field is ignored.
- **Leaderboard persistence** (`src/server/core/leaderboard.ts`): Redis sorted set `hellshift:lb:<dayKey>` (userId member, 14-day TTL) plus username hash `hellshift:players`. Refactored to a narrow `LeaderboardRedis` structural interface so the logic is unit-testable with an in-memory fake (7 new tests in `src/server/leaderboard.test.ts`: best-score retention, rank math, top-N listing, TTL, anonymous fallback).
- **Daily post scheduler** (`src/server/core/dailyPost.ts` + `scheduler` block in `devvit.json`): a `00:05 UTC` cron (`/internal/cron/daily-arena-post`) publishes the new day's arena post as the app account, highlights it with an `EVENT` label that expires at the next UTC midnight, and adds a stickied how-to-play comment. Idempotent via `hellshift:daily-post:<dayKey>` (14-day TTL): an existing post for the day is reused, never duplicated. Highlight/sticky failures are caught so they can never block the day's content. The mod menu endpoint stays a manual override and the install trigger reuses the same code path. 8 new tests in `src/server/daily-post.test.ts` (first publish, skip-on-existing, manual override, one-post-per-UTC-day, highlight failure, sticky failure, create failure, comment copy).
- **Publish-size guard** (`tools/source-bundle-report.mjs`, `npm run check:source`, now part of `npm run verify`): two `devvit publish` attempts (v0.0.7 and the first v0.0.8) uploaded and built but failed the S3 source PUT (`Headers Timeout Error`, `ECONNRESET`). Cause: `devvit publish` zips every project file except `.gitignore`/`sourceIgnores` matches, and an untracked 267.8 MB `GoogleDriveSetup.exe` in the project root produced a **288 MB** bundle. `.gitignore` now excludes `*.exe/*.msi/*.dmg/*.iso`, `devvit.json` declares `sourceIgnores`, and the bundle is **7.4 MB / 97 files**. The guard fails above 50 MB total or 20 MB per file, so an oversized bundle can never reach a publish again.
- **Valid mod menu responses** (`src/server/core/menuUiResponse.ts`): the manual arena-post action returns only Devvit `UiResponse` keys (`navigateTo`, `showToast`). The previous extra `status` key was rejected by Reddit with `wrong UiResponse; unknown key "status"` even though the post was created successfully. 3 new tests in `src/server/menu-ui-response.test.ts` cover published, skipped and failed results.
- **Verification**: `npm run verify` — typecheck clean, lint 0 errors (1 non-blocking Fast Refresh warning in `splash.tsx`), **62/62 tests across 12 suites**, production build succeeds, source bundle 7.4 MB.
- **Local browser smoke**: `node tools/smoke-test.js` — 8 viewports, canvas + firing interaction verified, 0 console errors.
- **Live Reddit verification (2026-11-23)**: v0.0.2 uploaded to the Devvit App Directory and installed on `r/Hell_Shift` + `r/hell_shift_dev` (latest version, 10 versions total). Verified in a real browser:
  - Inline splash card renders on `r/Hell_Shift` (arena DEAD AIR, day #327, countdown, CTA).
  - Expanded `game.html` briefing → run: DDA raycaster, HUD (clock, wave, health, ammo), DOOM face widget and shotgun firing (12 → 11 ammo) all work inside the Reddit webview.
  - Live `GET /api/init` → **200** with correct server-derived day/seed and Redis leaderboard data.
  - Live `POST /api/score` (anonymous) → **401** with the expected login-required error message (auth guard confirmed).
  - Live server log stream (`devvit logs`) shows no errors.

### Ownership (unchanged)

| Area | Owner | Files |
| --- | --- | --- |
| Shared game logic, API contracts, scoring, validation | OpenCode | `src/shared/**` |
| Server routing, Reddit identity, Redis leaderboard | OpenCode | `src/server/**` |
| Canvas renderer, textures, sprites, frame loop integration | OpenCode | `src/client/render/**`, `src/client/game.tsx` |
| Desktop/mouse input wiring | OpenCode | `src/client/game.tsx` |
| UI components, HUD, menus, splash, CSS, responsive touch controls | Antigravity | `src/client/ui/**`, `src/client/splash.tsx`, `src/client/index.css` |
| Browser smoke harness and visual QA | Antigravity | `tools/preview-server.js`, `tools/smoke-test.js`, `docs/screenshots/**`, `docs/UI_BACKLOG.md` |
| Shared docs and handoff | OpenCode (MVP section), Antigravity (UI section) | `docs/PROGRESS.md`, `docs/AGENT_HANDOFF.md` |

### Blockers

- **Authenticated end-to-end score submission** is the only unverified live path: the anonymous browser session gets a 401 by design. Testing a real ranked submission requires a signed-in Reddit session in the browser (user action).
- ~~Publish submitted, awaiting review~~ — **RESOLVED: approved and published 2026-11-25.** `npx devvit publish` filed version **0.0.3** for review on 2026-11-23 (requested visibility: Unlisted, per the Launch Guide's game recommendation). Reddit's review team approved it: *"Your app is now published as unlisted — The Reddit team has approved your app, hell-shift@0.0.3."* Confirmed via CLI: `patchVersion: 3`, `visibility: 2` (UNLISTED). As unlisted, it is installable by the owner in communities they moderate; public App Directory discoverability would require a future `devvit publish --public`.
- ~~Public submission in review~~ — **RESOLVED: v0.0.6 approved and published 2026-11-28 as Public.** History: v0.0.5 was filed `--public` on 2026-11-25 (v0.0.4 skipped — its upload died with `ECONNRESET` after local recording files bloated the source zip; recordings are now gitignored), then superseded by **v0.0.6** on 2026-11-27, which added the Session 008 mobile overhaul. Reddit approved it the next day. Developer platform confirms: `0.0.6 (latest)` → Visibility **Public**, Status **Approved**, pipeline **Published** ("visible to all users in the Apps directory"). The store description (`about`) is sourced from `README.md` at publish time — README was updated (D-pad → analog joystick wording + v0.0.6 changelog entry) before publishing, and verified present in the submitted version's `about` via `devvit view --json`.

### Tests (latest)

- `npm run verify` — passed: typecheck, lint (1 non-blocking Fast Refresh warning in `splash.tsx`), 62/62 tests (12 suites), production build, source bundle 7.4 MB.

### Next tasks

- Authenticated score-submission smoke test with a signed-in Reddit session.
- v0.0.9 is approved, Public and installed in `r/Hell_Shift` (confirmed 2026-11-30). Because approval happened after that day's 00:05 UTC cron window, Day #334 was published through the mod menu; the first fully automatic post should be Day #335 at 00:05 UTC on 2026-12-01.
- v0.0.10 with the mod-menu response fix is filed for public review; after approval, confirm no `wrong UiResponse` log entries after a manual menu action in the dev subreddit.
- Optional: Devpost submission follow-up (user decision). Note: `devvit publish` history — v0.0.3 approved Unlisted (2026-11-25); **v0.0.6 (`--public`, includes mobile overhaul) approved and published 2026-11-28 (Public)**; **v0.0.9 approved Public 2026-11-30 (scheduler + source-size guard)**.
- ~~Commit the Session 008 mobile UX overhaul~~ — **DONE:** commit `7df8cab` pushed to `origin/main` (2026-11-27).
- ~~Ship the mobile fixes in a follow-up version (0.0.6)~~ — **DONE:** v0.0.6 submitted 2026-11-27 with `--public`; **approved and published 2026-11-28 (Public)**.
- Verify the public install: play a run from a fresh/non-mod account via the Apps directory listing, and confirm the live `/api/score` → Redis → leaderboard path on that session.

---

## Antigravity UI implementation & visual QA log

> Documenting the visual implementation, component architecture, responsive engineering, and browser-based visual QA owned by **Antigravity**.

---

## 1. UI Ownership & File Boundaries

In accordance with `AGENTS.md`, the UI and visual QA boundaries are strictly defined:

### Files Owned by Antigravity
- `src/client/ui/types.ts` — React UI state types and component interfaces.
- `src/client/ui/HUD.tsx` — Tactical combat HUD (vitals, munitions, telemetry, crosshair, hitmarkers, event ticker).
- `src/client/ui/BriefingModal.tsx` — Sector briefing, daily challenge telemetry, and mission objectives.
- `src/client/ui/GameOverModal.tsx` — End-of-run telemetry, stepped score rollup, rank and personal best.
- `src/client/ui/LeaderboardModal.tsx` — Community leaderboard table with rank badges and user highlight.
- `src/client/ui/PauseMenu.tsx` — In-game pause menu with CRT toggles and mission controls.
- `src/client/ui/TouchControls.tsx` — Mobile touch layout (floating analog joystick, swipe-to-aim, tactical fire/reload).
- `src/client/ui/CRTOverlay.tsx` — Retro CRT scanline, phosphor flicker, and vignette post-processing.
- `src/client/splash.tsx` — Reddit feed inline card interface.
- `src/client/game.tsx` — Expanded game container and React state machine.
- `src/client/index.css` — 1990s industrial horror styling, CRT shaders, and responsive layout rules.
- `tools/preview-server.js` — Local preview server for browser testing and mock API handling.
- `tools/smoke-test.js` — Automated multi-viewport Chromium browser smoke testing suite.
- `docs/screenshots/*` — Visual QA evidence across desktop, tablet, and mobile viewports.
- `docs/PROGRESS.md` — UI changelog and QA tracking.
- `docs/UI_BACKLOG.md` — Detailed feature backlog for visual polish and interactions.

### Files Owned by OpenCode (Preserved & Unmodified)
- `src/shared/game/simulation.ts` — Fixed-step combat simulation and player physics.
- `src/shared/game/raycast.ts` — DDA raycasting algorithms and wall collision.
- `src/shared/game/arena.ts` — BSP room and corridor procedural generator.
- `src/shared/game/scoring.ts` — Canonical score formula and bonus calculations.
- `src/shared/game/constants.ts` — Gameplay constants and balance tuning.
- `src/shared/game/rng.ts`, `math.ts` — Seeded PRNG and geometry helpers.
- `src/shared/daily.ts` — Daily UTC seed and date key helpers.
- `src/shared/api.ts` — Network API payload contracts.
- `src/server/*` — Hono backend, Redis leaderboards, and Reddit context.

---

## 2. Component Interface Contracts

The UI components interface directly with the pure simulation and API contracts without modifying shared state:

```typescript
export type GameView = 'briefing' | 'playing' | 'paused' | 'gameover' | 'leaderboard';

export type HudProps = {
  gameState: GameState;
  onPause: () => void;
  onReload: () => void;
};

export type BriefingModalProps = {
  daily: InitResponse['daily'];
  totalPlayers: number;
  personalBest: number | null;
  onStart: () => void;
  onViewLeaderboard: () => void;
};

export type GameOverModalProps = {
  summary: RunSummary;
  personalBest: number | null;
  rank: number | null;
  totalPlayers: number;
  onRestart: () => void;
  onViewLeaderboard: () => void;
};

export type LeaderboardModalProps = {
  daily: InitResponse['daily'];
  leaderboard: LeaderboardEntry[];
  totalPlayers: number;
  currentUsername: string | null;
  onClose: () => void;
};

export type PauseMenuProps = {
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  crtEnabled: boolean;
  onToggleCrt: () => void;
};

export type TouchControlsProps = {
  onMoveChange: (forward: number, strafe: number) => void;
  onTurnDelta: (deltaAngle: number) => void;
  onFireStart: () => void;
  onFireEnd: () => void;
  onReload: () => void;
  onPause: () => void;
};
```

---

## 3. Visual & Interaction Design Implementations

### Visual Direction: 1990s Industrial Sci-Fi Horror
- **Color Palette**:
  - Ink Black: `#0b0706`
  - Rusted Iron: `#7a3b25`
  - Dried Blood: `#c8321e`
  - Burning Ember: `#f0642a`
  - Bone White: `#e8dcc8`
  - Acid Yellow/Green: `#b7c46a`
- **CRT Aesthetics**: Scanline overlay with phosphor glow, radial edge vignette, and optional flicker. Fully disables under `prefers-reduced-motion: reduce`.
- **Minimal Obstruction**: During combat, HUD elements are pinned to the top and bottom peripheries with translucent backdrops (`rgba(18, 12, 9, 0.88)`), keeping the 3D viewport clear.
- **Combat Feedback**:
  - Directional damage vignette pulses red upon player injury (`damageFlash`).
  - Muzzle flash illumination upon firing (`muzzleFlash`).
  - Dynamic `X` crosshair hitmarkers on registered hits (`hitMarker`).
  - Real-time tactical event ticker for kills, wave notices, and pickup grabs.

---

## 4. Multi-Viewport & Mobile Responsiveness

The interface adapts cleanly across four core viewport formats:

1. **Desktop / Expanded (1280x800)**: Full dual-console HUD, complete telemetry display, keyboard/mouse pointer controls.
2. **Reddit Feed Inline Card (390x600)**: Compact daily briefing card, countdown timer, active survivor count, and high-visibility "Enter the arena" CTA.
3. **Mobile Portrait (390x844)**: The arena opens as a landscape frame: a best-effort orientation/fullscreen request fires from the deploy/resume tap, and the whole game stage rotates 90° on touch devices (phones and tablets) while Reddit's WebView stays portrait. Physical portrait remains fully playable with no blocking prompt. HUD consoles render as one compact row lifted clear of the thumb zones. Touch targets maintain >=44px accessible dimensions.
4. **Mobile Landscape (844x390)**: HUD consoles tuck into the gap between the floating joystick (left) and the Fire/Reload column (right), with maximum screen real estate for the canvas view.

---

## 5. QA Verification & Test Results

### Build Verification
- `npm run typecheck`: **PASSED** (0 errors).
- `npm run build`: **PASSED** (production bundles generated for client and server).

### Automated Browser Smoke Test Matrix
Executed via headless Chromium (`tools/smoke-test.js`) connecting to local preview server (`tools/preview-server.js`):

| Test Case | Viewport | Verified Behavior | Status | Evidence |
| :--- | :--- | :--- | :---: | :--- |
| **TC-01: Splash Card** | 1280x800 & 390x600 | Title, arena name, day #, countdown, CTA | **PASS** | `docs/screenshots/01_splash_feed_card.png` |
| **TC-02: Briefing Modal** | 1280x800 & 390x844 | Transmission headers, objectives list, controls legend | **PASS** | `docs/screenshots/02_briefing_modal.png` |
| **TC-03: Leaderboard Modal** | 1280x800 | Table rendering, user highlight badge, top-3 rank badges | **PASS** | `docs/screenshots/03_leaderboard_modal.png` |
| **TC-04: Combat Loop & HUD** | 1280x800 & Mobile | Canvas mount, radar minimap, clock countdown, weapon firing | **PASS** | `docs/screenshots/04_gameplay_hud.png` |
| **TC-05: Pause Screen** | 1280x800 | System suspended modal, CRT toggle, resume button | **PASS** | `docs/screenshots/05_pause_menu.png` |
| **TC-06: Mobile Controls** | 390x844 | Stage auto-rotates to a landscape frame while physically portrait; joystick, aim swipe zone, Fire (80x80px) & Reload buttons verified | **PASS** | `docs/screenshots/06_mobile_touch_portrait.png` |
| **TC-07: Mobile Landscape** | 844x390 | Rotated stage clears after device rotation; joystick pointer-drag tracking; HUD clears joystick/action columns | **PASS** | `docs/screenshots/07_mobile_landscape.png` |
| **TC-08: Reddit Mobile Feed** | 390x600 | Inline feed card responsiveness in mobile iframe | **PASS** | `docs/screenshots/08_reddit_feed_mobile.png` |

- **Console Errors Recorded**: `0`
- **Network Request Failures**: `0`

---

## 6. Phase 2: Engine & Backend Integration Summary

1. **Raycaster Connection**: `src/client/render/renderer.ts` is fully wired into `src/client/game.tsx`. Columns are rendered using procedural wall textures (`TILE_BRICK`, `TILE_RUST`, `TILE_BONE`), depth-sorted sprites for husks and pickups, and weapon recoil/bobbing.
2. **Deterministic Physics Step**: Implemented 60Hz fixed-step loop (`fixedStep = 1/60`) with frame delta accumulator.
3. **Server & Redis Backend**:
   - `/api/init`: Reads UTC day cycle, computes player standing, retrieves sorted-set leaderboard with usernames.
   - `/api/score`: Anti-tampering validator (`src/server/core/validation.ts`) verifies ranges, enforces the shared 66-kill wave cap, verifies ballistics, recomputes canonical score, and persists best daily score to `hellshift:lb:<dayKey>` with 14-day TTL.
   - Moderator post creation endpoint (`/internal/menu/post-create`) and installation trigger wired.
4. **Integration Testing**:
   - Added `src/shared/session.test.ts` (12-step session lifecycle and two-client determinism test).
   - Added `src/server/validation.test.ts` (anti-cheat score recalculation and forgery rejection).
   - **Total test coverage: 12 suites, 62 passing tests** (includes 5 landscape-launch tests in `src/client/orientation.test.ts`, 8 scheduler tests in `src/server/daily-post.test.ts` and 3 menu-response tests in `src/server/menu-ui-response.test.ts`).

