# QR Hub — Green Man 2 as Third Tab

**Timestamp:** 2026-08-14 (session 5)
**Working dir:** ~

## Request
Open the QR code as a third tab in the dev hub expo QR hub.

## Actions
- Verified the hub data layer: /api/status returns 3 apps (looplayer 8081, greenman 8082, greenman2 8083, all online).
- Verified the hub web UI (http://127.0.0.1:11962) renders 3 tabs — LOOPLAYER, GREEN MAN, GREEN MAN 2 — with Green Man 2's QR image loading (headless Playwright check, no page errors).
- Root cause of the stale window: the QRHub native window process had been running since Thursday (before greenman2 was registered) and was showing an old page state.
- Killed the QRHub window process (PID 5961); launchd respawned it fresh (PID 61527), reloading the hub page with all three tabs. Activated the window to the front.

## Output
- QRHub floating window now shows three tabs: LOOPLAYER, GREEN MAN, GREEN MAN 2 — each with its own QR. Green Man 2 points at exp://192.168.1.94:8083.
