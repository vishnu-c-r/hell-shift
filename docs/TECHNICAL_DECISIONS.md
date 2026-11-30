# Technical Decisions

| ID | Decision | Rationale | Status |
| --- | --- | --- | --- |
| TD-001 | Use Devvit Web 0.15.4 with `@devvit/start`, React 19 and Hono. | Matches the current official React template and CLI. Verified by local build. | Accepted |
| TD-002 | Use Canvas 2D with a custom DDA raycaster instead of WebGL/Three.js. | Required by the project brief; smaller bundle and authentic 1990s look. | Accepted |
| TD-003 | Derive all daily content from a UTC date seed. | Global, deterministic and unambiguous reset across timezones. | Accepted |
| TD-004 | Allow unlimited daily runs and keep the best score. | More forgiving on mobile/interruptions while preserving daily competition. | Accepted |
| TD-005 | Recompute score server-side from submitted stats. | Prevents trivially forged score payloads without a full replay system. | Accepted |
| TD-006 | Use a Redis sorted set per UTC day, with `userId` as member. | Native leaderboard support and one entry per user. | Accepted |
| TD-007 | Store usernames in a stable hash instead of embedding them in sorted-set members. | Avoids duplicate entries when a user changes their display name. | Accepted |
| TD-008 | Generate all initial art procedurally. | No third-party assets, no license burden, keeps bundle small. | Accepted |
| TD-009 | Add server-side replay validation later. | Full deterministic replay is valuable but should follow the playable vertical slice. | Planned |
| TD-010 | Do not use `@devvit/public-api` or blocking app APIs. | Project is configured for Devvit Web only. | Accepted |
| TD-011 | Publish the daily arena post from a `scheduler` cron (`5 0 * * *`) instead of relying on moderators. | Daily Content is a judged criterion; the arena rotates at 00:00 UTC, so the post must too. Cron is UTC-based and declared in `devvit.json`, no external infrastructure. | Accepted |
| TD-012 | Make the scheduled post idempotent via `hellshift:daily-post:<dayKey>` and keep the mod menu as a manual override. | Prevents duplicate posts on retries or races, while still letting a moderator recover after deleting a post. | Accepted |
| TD-013 | Highlight with an `EVENT` label expiring at the next UTC midnight rather than unsticking the previous post. | Reddit expires the highlight automatically, so no cleanup job or previous-post lookup is needed. | Accepted |
| TD-014 | Return only `UiResponse` keys (`navigateTo`, `showToast`) from the mod menu endpoint; map internal publish results into a user-facing toast. | Reddit rejects menu responses with extra keys (`wrong UiResponse; unknown key "status"`) even when publishing succeeded, producing a spurious error log/toast. | Accepted |
| TD-015 | Rotate the full game stage 90° on touch devices held in portrait, after a best-effort orientation/fullscreen request from the user's tap. | Reddit's WebView is cross-origin/embedded, so `screen.orientation.lock()` and fullscreen are refused (and absent on iOS). CSS rotation provides a landscape presentation without blocking play; touch coordinates must use `offsetX/Y` because `getBoundingClientRect()` describes the pre-transform box. | Accepted |
| TD-016 | Increase waves to 7/10/13/16/20 (66 total) and add two health/ammo pickups. | More enemy pressure for the hackathon demo while keeping the run deterministic; all caps, score maximum and UI copy derive from the shared `WAVE_COUNTS` constant so the server validator stays in sync. | Accepted |
