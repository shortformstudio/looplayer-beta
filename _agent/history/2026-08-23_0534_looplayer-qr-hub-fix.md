# LoopLayer QR Hub Fix — Native Window Behavior

**Timestamp:** 2026-08-23 05:34
**Working dir:** /Users/stevenjackson

## Request
"begin development on looplayer. find the latest version and open the expo dev hub with QR codes. fix the expo dev hub QR display by allowing it to minimize and close without opening up again, and to be dragged normally, without a window inside a window thing."

## Actions
- Located LoopLayer project: `/Volumes/Seagate Backup Plus Drive/SPACE SAVING MOVE/DEVELOPMENT/LoopLayer` (v1.1.0, Expo SDK 54)
- Started LoopLayer Expo dev server on port 8081 (`pnpm exec expo start --lan --port 8081`)
- Identified QR Hub architecture: Node.js server (port 11962) + native macOS app (CodeHub.app/QRHub)
- Fixed "window inside a window" issue: when `QRHUB_NATIVE` flag is set, the web page now hides its custom titlebar and fills the native window content area
- Fixed auto-reopen behavior: removed `scheduleReopen()` from native Swift code — window now stays closed when user closes it
- Fixed drag behavior: disabled web-level drag logic in native mode since the native NSWindow handles dragging via `isMovableByWindowBackground`
- Rebuilt native binary with `swiftc` and restarted CodeHub.app

## Output
- LoopLayer Expo server: ONLINE on port 8081
- QR URL: `exp://192.168.1.94:8081`
- QR Hub: `http://127.0.0.1:11962`
- Native app (CodeHub.app) now behaves as a standard macOS window — minimize, close, drag all work normally without the web titlebar overlay
