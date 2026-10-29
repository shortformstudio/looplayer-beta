# QR hub — native floating window app (QRHub.app)

**Timestamp:** 2026-08-12
**Working dir:** /Users/stevenjackson/.config/opencode/qr-hub

## Request
The Chrome app-mode window approach didn't stay put on the desktop (duplicate windows, wrong placement). User asked for a widget; agreed on a native floating window app instead (recommended path — instant QR updates, no timeline clamps, matches their macOS app conventions).

## Actions
- Built `~/.config/opencode/qr-hub/native/` — SwiftPM executable (Swift 6.1.2, CLT only, no Xcode needed):
  - AppKit `NSWindow` + `WKWebView` loading `http://127.0.0.1:11962?fresh=1`.
  - Positioned left edge below menu bar (computed from `NSScreen.visibleFrame`), 360×560, `setFrameAutosaveName` persists user drags.
  - `level = .floating` (above normal windows), `collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary]` — present on every Space.
  - Anti-glitch convention applied: transparent titlebar, hidden title, movable-by-background, `isReleasedWhenClosed = false`, accessory activation policy (no dock icon), `LSUIElement`.
  - Close→reopen: `NSWindow.willCloseNotification` observer re-fronts the window after 1.5s (the QR always sits there).
  - Fixed a bug on the way: `buildWindow` early-returned on a held-but-closed window — now re-fronts instead.
- Assembled `~/Applications/QRHub.app` (Info.plist with `NSAllowsLocalNetworking`, ad-hoc signed `codesign -s -`).
- `~/Library/LaunchAgents/com.opencode.qr-hub.window.plist` — RunAtLoad + KeepAlive + Interactive, runs the app binary directly.
- Removed the Chrome-window watchdog from `server.js` (no more Chrome app-mode windows; the native app reopens itself). `/api/ping` + `/api/health` retained as liveness stats.
- LoopLayer `dev-qr/server.js` copy re-synced.

## Verified
- Both launchd jobs up: server (9839) + window (9842).
- WKWebView loads the hub and pings within ~1s.
- kill -9 the window app → launchd resurrects it → page reloads, pings resume.

## Known
- `QRHub.app` is ad-hoc signed; moves between machines require rebuild. Window-close-reopen logic is code-reviewed (willClose observer) — UI automation tests skipped (no accessibility permission).
- On screen it floats above normal windows on the left; drag to reposition (persists). Minimize works via yellow button; window returns via app activation or reopen timer.