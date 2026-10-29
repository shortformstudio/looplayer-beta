# QR hub — cancel + auto-save + single COPY + add-project via Expo account

**Timestamp:** 2026-08-13
**Working dir:** /Users/stevenjackson/.config/opencode/qr-hub

## Request
Recording needs a stop AND cancel; notes auto-save on stop (no SAVE click); single COPY button (drop COPY ALL); a + button beside the title that adds other Expo projects by connecting to the user's Expo account.

## Actions
- **server.js:**
  - App registry: `apps.json` persistence — user-added apps merged over defaults; `POST /api/apps` {id, name, port?} with auto-assigned free port (8081–8099 scan); `GET /api/apps` lists registry. Registry is live (`let APPS`), so new apps appear in status/QR without restart.
  - `GET /api/expo/projects` — reads `~/.expo/state.json` auth.sessionSecret, queries `api.expo.dev/graphql` (me → accounts → `account.byID.projects`, with `account.byName.apps` legacy fallback). Graceful `{"error":"not_logged_in"}` when no session (this machine is not logged in — UI explains `npx expo login` + offers manual add).
  - Fixed boot crash along the way: duplicate `const APPS` declaration from the edit (caught by `node -c` + launchd job showing exit 1).
- **index.html:**
  - Title bar `+` button → ADD EXPO PROJECT overlay: account projects list (ADD per row, REFRESH), divider, MANUAL section (name + optional port, auto-port when empty). Add → toast → tab appears next tick (server-side registry).
  - Composer rework: REC toggles to ■ STOP with a separate ✕ CANCEL while recording; SAVE + COPY ALL removed, single COPY remains.
  - Auto-save: native `stopped` event → POST note → history re-renders → "auto-saved ✓"; `cancelled` → textbox cleared, "cancelled"; partials stream into the textbox; final auto-stops and auto-saves.
- **main.swift (QRHub):** `cancelRecording` message → `stopCapture(sendEvent: "cancelled")` vs `"stopped"`; rebuilt, re-signed, relaunched.

## Verified
- `node -c` clean; launchd jobs healthy (server 86645, window alive after kill test).
- POST /api/apps → summit auto-port 8083 → persisted in apps.json → appears in /api/status (offline=true waiting state). Test entry removed afterward; registry back to looplayer+greenman.
- /api/expo/projects → `{"error":"not_logged_in"}` handled.
- New page markup served (addBtn/addOverlay/cancelBtn/manualName/refreshExpo present); LoopLayer dev-qr copy synced.
- Mic/voice path still needs the user's voice test (first REC grants permissions).

## Notes
- Expo account list activates once the user runs `npx expo login` (session lands in ~/.expo/state.json auth.sessionSecret).
- apps.json holds only non-default user apps; defaults stay in code.