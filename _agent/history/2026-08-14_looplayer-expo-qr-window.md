# LoopLayer — Expo Server + QR Display Window

**Timestamp:** 2026-08-14 (session 2)
**Working dir:** ~/Documents/DEVELOPMENT/LoopLayer

## Request
Start the expo server then open the qr code display expo dev window.

## Actions
- Discovered the global QR hub: `~/.config/opencode/qr-hub/server.js` (LaunchAgent `com.opencode.qr-hub`, KeepAlive) serving :11962, plus native display app `/Users/stevenjackson/Applications/QRHub.app` (LaunchAgent `com.opencode.qr-hub.window`).
- Hub convention: LoopLayer Metro on 8081, Green Man on 8082. LoopLayer was running on 8090 from the previous session — mismatched with the hub default.
- Killed Metro on 8090, restarted on 8081 (`pnpm exec expo start --localhost --port 8081`).
- Verified hub status: looplayer `online: true`, `source: "metro"`, `exp://192.168.1.94:8081` — QR scannable from phones on the LAN.
- Activated the QRHub display window (already running; brought to front).

## Output
- Expo dev server: http://localhost:8081 (Metro bundler up)
- QR hub API: http://127.0.0.1:11962/api/status — LoopLayer online, Green Man offline (Metro not running)
- QRHub app window foregrounded showing the LoopLayer QR code
