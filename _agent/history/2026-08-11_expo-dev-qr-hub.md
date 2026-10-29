# Expo Dev QR hub — multi-app (LoopLayer + Green Man)

**Timestamp:** 2026-08-11
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile

## Request
Turn the dev-qr window into a central Expo QR hub — Green Man's QR in the same floating window as LoopLayer's, each derived from its own Metro manifest like the original single-app design.

## Actions
- `dev-qr/server.js`:
  - App registry `DEFAULT_APPS`: LoopLayer :8081, Green Man :8082; overridable via `QR_APPS="id:port,id:port"`.
  - Per-app Metro manifest discovery (cache keyed by port); localhost hosts rewritten to the detected LAN IP so `--localhost` Metro runs stay scannable (Green Man runs that way — still resolved to `exp://192.168.1.94:8082`).
  - `/api/status` → `{ apps: [{id, name, expoPort, expUrl, webUrl, host, lanIp, source, online}], qrPort, checkedAt }`.
  - `/api/qr?app=<id>` → per-app QR; `app` omitted falls back to the first app.
- `dev-qr/public/index.html` — rebuilt as hub: app tab bar under the title (per-tab status dots, gold underline active), EXPO DEV HUB title, per-app badge tint (LoopLayer gold, Green Man green), copy/URL/meta rows now follow the active tab, every tab's QR + status refreshed every 3s, shared drag/min/close/reopen behavior with generic `expo.devqr.*` localStorage keys, neutral 2×2 favicon.
- Restarted hub (kill + relaunch), verified both `/api/qr` endpoints (svgs generated, both `online: true, source: metro`), reopened the app-mode Chrome window via `dev-qr/launch.command`.

## Output
Hub live at http://localhost:11962, window: EXPO DEV HUB with tabs LOOPLAYER / GREEN MAN, each scanning into the right Expo Go app. `pnpm run qr:open` / double-click `dev-qr/launch.command` opens it. Both Metros were already running on 8081/8082. Offline apps render a waiting state automatically.