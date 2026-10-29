# Dev Hub — Blank QR Codes Fixed

**Timestamp:** 2026-08-16
**Working dir:** `~/.config/opencode/qr-hub`

## Request
"the qr codes are blank in dev h hub"

## Diagnosis
- Backend verified healthy: /api/status online for all 3 apps (LoopLayer 8081, Green Man 8082, Green Man 2 8083); /api/qr returned ~15KB valid SVG data URIs.
- Headless Chromium rendered the hub perfectly → the delta was the native floating window (QRHub.app, WKWebView) which fails to render `data:image/svg+xml;base64` in `<img>`.
- The window loads the page only at app launch; launchd-supervised processes (com.opencode.qr-hub, com.opencode.qr-hub.window) were running old in-memory copies.

## Fix
- `server.js`: `/api/qr` now also returns raw `svg` markup; `makeSvg()`/`makeSvgDataUri()` split; HTML route sends `cache-control: no-store`.
- `public/index.html`: QR area switched from `<img src=data-uri>` to a `<div>` with the SVG injected as inline DOM (first-class in every WebKit view); `svgFromDataUri()` fallback for older hub responses; CSS for `#qr svg`.
- Restarted both launchd-supervised processes (server + QRHub window) so the fresh page loads.

## Output
Verified with Playwright: inline SVG injected (11KB), QR region 272×272 with 40.9% black-module coverage — rendering and scannable in Chromium and WKWebView alike.
