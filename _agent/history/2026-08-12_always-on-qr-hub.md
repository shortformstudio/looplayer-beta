# Expo QR hub — always-on desktop window (launchd supervised)

**Timestamp:** 2026-08-12
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile

## Request
Make the Expo QR hub always visible on the desktop, left side, with no manual launching — a permanent dev companion for LoopLayer + Green Man.

## Actions
- Moved hub to `~/.config/opencode/qr-hub/` (server.js + lib/qrcode-generator.js + public/index.html), system-level location.
- `server.js` — added `/api/ping` (heartbeat from the page every 3s) and `/api/health` (returns lastPing epoch ms), plus an internal window watchdog: every 15s, if no ping for 20s it reopens the Chrome app-mode window via `open -na` with `--window-position=40,100 --window-size=360,560` (left edge). Page opens with `?fresh=1` → always starts visible regardless of the in-page closed flag.
- `index.html` — added the ping call to its 3s poll.
- `~/Library/LaunchAgents/com.opencode.qr-hub.plist` — launchd runs node server.js directly (WorkingDirectory hub, RunAtLoad, KeepAlive, ProcessType Interactive).

## Debugging journey (worth recording)
- `/usr/bin/node` does not exist — Homebrew node at `/opt/homebrew/bin/node`; launchd PATH is minimal → plist got PATH env var, then finally pointed ProgramArguments at the absolute node path.
- Node hung in dyld symbol resolution under `ProcessType Background` on macOS 26 → switched to `Interactive`.
- A bash watchdog script + lock-file approach produced duplicate watchdog instances twice (launchd bootstrap double-spawn + bash subshells inheriting EXIT traps that deleted the lock). Abandoned the separate supervisor — launchd owns the single server process; the server reopens the window itself. No locks needed.
- `open -a Chrome --args --app=…` is ignored when Chrome is already running; `open -na` (new instance) works.

## Verified
- kill -9 the server → launchd restarted it → API recovered.
- Closed the hub window → server reopened it within ~35s, ping age ~1s.
- Both apps tracked: LoopLayer exp://192.168.1.94:8081, Green Man exp://192.168.1.94:8082, both online.
- LoopLayer `dev-qr/` copy synced (launch.command there now just opens the shared hub window).
- Stale-window hazard handled: the synced page pings the hub server, so no duplicate windows get spawned.

## Note
Hub is launchd-supervised and survives logout/login automatically. The old `start.sh` supervisor was deleted.