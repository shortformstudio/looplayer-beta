# Looplayer — Self-Contained Portable Bundle

Everything required to run the Expo dev server, test suite, and compiled web app is included in this archive (`node_modules/` + compiled `dist/` + source).

## Quick start (requires Node.js 20+)

- **Run Expo dev server (web + LAN QR for phone):**
  - macOS Finder: double-click `start-expo.command`
  - Terminal: `./start-expo.command` (or `./node_modules/.bin/expo start --lan --port 8086`)
- **Serve the pre-compiled web build (`dist/`) directly:**
  - `python3 -m http.server 8086 --directory dist` → open `http://127.0.0.1:8086`
- **Re-compile web build (with Cloudflare Pages icon-font flattening):**
  - `EXPO_NO_TELEMETRY=1 ./node_modules/.bin/expo export --platform web && node scripts/fix-web-assets.mjs`
- **Run checks:**
  - `npx tsc --noEmit && npx jest`
