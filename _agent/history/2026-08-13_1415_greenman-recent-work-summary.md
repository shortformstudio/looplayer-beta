# Green Man — recent opencode work summary

**Timestamp:** 2026-08-13 14:15
**Working dir:** /Users/stevenjackson

## Request
Summarize the recent work done in opencode on the Green Man app.

## Actions
Read history records and git state for `~/Organic-Master-Gardener/artifacts/green-man`.

## Output
Recent Green Man work (Aug 11–13):

- **Iterations map + Expo start (Aug 11):** mapped all Green Man iterations on disk; Expo dev server running on port 8082 (`--localhost`), pnpm workspace.
- **Hardening pass (Aug 11):** 31/31 Playwright journeys pass; fixed mislabeled cultivate button, FAB under tab bar, UTC date logic, SpaceMap coordinate jump, duplicate splash, chat typing race, Alert no-ops, `spaces[0]` blind targeting, dead Local category pills. Fonts Avenir → Nunito. `tsc --noEmit` clean.
- **QR hub (Aug 11–13):** multi-app Expo QR hub (LoopLayer :8081, Green Man :8082); launchd always-on window; voice memo notes workflow with per-app `notes/<app>.md`; QRHub Swift native app v1.1.
- **Git:** 4 commits; working tree has uncommitted changes (api-server routes, tab screens, components, constants).
