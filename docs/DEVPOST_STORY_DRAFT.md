# Devpost story draft — HELL SHIFT

Use this text on https://devpost.com/software/hellshift once signed in to the account that submitted the project. It replaces the stale "D-pads / 39 tests / v0.0.2" story.

Also add these in the submission's links / "Try it out" fields:

- Play the app: https://developers.reddit.com/apps/hell-shift
- Demo video: https://www.youtube.com/shorts/Hu6z3kslMwA
- Community: https://www.reddit.com/r/Hell_Shift/

---

## Inspiration

Wordle turned a daily puzzle into a shared ritual. I wanted the same feeling for a fast first-person shooter: one arena, one day, everyone in a subreddit running the same maze, the same waves, the same supplies — then comparing scorecards in the comments.

The missing piece was distribution. A normal game asks for a download, an install, and an account before the first shot. Devvit Web lets a game boot directly inside a Reddit post, so the distance from "I saw this in my feed" to "I'm in the arena" is one tap.

## What it does

HELL SHIFT is a daily survival FPS that runs inside a Reddit post.

- **One arena, one day.** The UTC date key (`YYYY-MM-DD`) seeds the maze, enemy spawns, and pickups. Every player gets the same run for 24 hours.
- **Five escalating waves.** Survive 66 melee-charging Husks in 180 seconds while managing a 12-shell magazine, scavenging buckshot, and using blast doors to split the swarm.
- **Tactical blast doors.** Press `E` (or tap DOOR on mobile) at corridor chokepoints. Doors hiss open, stay open for 4.5 seconds, then auto-close — useful for trapping a wave or buying an escape route.
- **Retro combat feel.** A centered double-barreled shotgun with walking sway, recoil kick, screen shake, corridor-strobing muzzle flash, and a pixel-art Marine status face that degrades through five health stages.
- **Daily leaderboard.** Scores are submitted to a subreddit-scoped Devvit Redis sorted set. Only the best run per user per UTC day counts; scores are recomputed server-side from run telemetry.
- **One-click sharing.** The game-over screen generates a Markdown scorecard to paste into the thread.
- **Mobile and desktop.** WASD + pointer-lock mouse on desktop; floating analog joystick, swipe-to-aim, and FIRE / RELOAD / DOOR buttons on touch devices. Portrait stays playable, but the stage rotates itself 90° on phones and tablets so the arena opens in a landscape view inside Reddit.
- **Self-running daily content.** A scheduler publishes the next UTC day's arena post at 00:05 UTC, adds it to Community Highlights with an EVENT label that expires at midnight, and pins a how-to-play comment. The job is idempotent, so a moderator-created post is reused instead of duplicated.

Scoring: +100 per kill, +5 per second remaining, up to +250 for accuracy, and +1,000 for clearing all five waves.

## How we built it

- **Pure deterministic core** (`src/shared/game/`): seeded PRNG, BSP maze generation, fixed-step 60 Hz simulation, circle collision, and scoring — no DOM APIs and no `Math.random()`.
- **Custom Canvas 2D DDA raycaster** at a retro internal resolution, upscaled with crisp pixels. Textures, Husks, pickups, the shotgun, and the Marine face are generated in code.
- **Procedural Web Audio**: shotgun blasts with a 220 Hz → 35 Hz sub-bass drop, demon roars, damage grunts, and pneumatic door hisses — no external audio files.
- **Devvit Web backend**: Hono compiled to CommonJS, authenticated Reddit identity, Redis sorted sets with 14-day TTL, a daily scheduler task, and a moderator menu action for manual post creation.
- **Two-stage post**: a lightweight inline feed card for the daily briefing, and an expanded interactive arena via Devvit's expanded mode.
- **Verification**: 62 passing Vitest tests, typecheck, lint, production build, source-bundle guard, and an 8-viewport browser smoke harness covering desktop through phone portrait/landscape.

## Challenges we ran into

- **Iframe input quirks.** Pointer lock and mouse events behaved differently in the Reddit iframe; dragging to look could fire the weapon. We decoupled aim from fire, guarded pointer-lock promises, and added drag-threshold fallbacks.
- **Portrait must never block play.** An early full-screen rotate overlay froze the run on phones. It was replaced by a CSS-rotated landscape stage plus a best-effort orientation request from the user's tap, so the game still works inside Reddit's locked portrait WebView.
- **Daily content had to run unattended.** The scheduler needed idempotency, highlight expiry, and a pinned guide without any moderator action. A stable per-day Redis key makes retries safe.
- **Publish size.** A large unrelated local installer was being zipped into the Devvit source upload. A `.gitignore`/`sourceIgnores` rule plus a pre-publish size guard reduced the bundle from 288 MB to 7.4 MB.
- **Determinism across engines.** Removing wall-clock and random calls from gameplay logic kept the client and server calculations identical.

## Accomplishments we're proud of

- A responsive raycasting FPS booting inside a Reddit feed in under 400 ms, with zero asset downloads.
- A living DOOM-style status bar that reacts to damage and firing.
- A genuinely useful tactic: sealing blast doors to split a wave.
- A daily ritual that keeps itself alive — new arena, new highlight, new guide, and a fresh leaderboard at 00:05 UTC.
- Being live and public at https://developers.reddit.com/apps/hell-shift with an active r/Hell_Shift community.

## What we learned

Game feel matters more than raw rendering: weapon sway, recoil, muzzle lighting, and audio made the difference between a tech demo and a game people replay. Devvit Web makes social gaming practical — Redis, identity, scheduling, and comments are all in one place. Keeping pure simulation separate from React UI and server persistence made every later change safer.

## What's next for HELL SHIFT

- Ranged Imps and armored Husks, plus chainsaw and plasma pickups.
- Deterministic replay spectating from ~2 KB input logs, since every run is seeded.
- Subreddit-versus-subreddit daily tournaments.
- Hazard variants: acid pools, crushing pistons, and destructible secret walls.

## Built with

TypeScript, React 19, Canvas 2D, Web Audio, Hono, Devvit Web, Redis, Vite, Vitest.

## Created by

Vishnu C Rajeev — lead gameplay, engine, visual systems, Devvit integration, and launch.
