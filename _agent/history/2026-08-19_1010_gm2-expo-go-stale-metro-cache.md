# Green Man 2 — Expo Go load failure: stale Metro cache poisoned the bundle

**Timestamp:** 2026-08-19 ~10:10 AM
**Working dir:** `~/Documents/DEVELOPMENT/GreenMan2`

## Request
"figure out why green man 2 on expo go is not rendering .. didnt load t all"

## Actions
- Verified project health: `pnpm run typecheck` clean; fresh Metro bundle compiles (HTTP 200, 10 MB); `expo-doctor` 17/18 (missing `expo-font` peer dep only, inert inside Expo Go).
- Ruled out SDK mismatch: App Store Expo Go is still 54.0.2 (SDK 54) via iTunes lookup; project is expo ~54.0.37.
- Found two Metros running: GreenMan2 on 8083 (started Tue Aug 18 02:37) and LoopLayer on 8081 (started Tue 22:38).
- Found the smoking gun: `pnpm install` bumped expo 54.0.36→54.0.37 (plus expo-constants, expo-file-system, jest-expo, @expo/cli) at **Tue 22:03–22:05**, ~20 h after the 8083 Metro started. That Metro never restarted, so its cache served a mixed module graph.
- Hard evidence: the 8083-served bundle contained BOTH `54.0.36` (79 hits) and `54.0.37` (198 hits); a fresh bundle contains only 54.0.37 (211 hits). The user's red screen showed `LinkPreviewContextProvider` (expo-router's internal link-preview provider) — the duplicate module identities broke the render tree.
- Fix: killed Metro 8083, restarted with `--clear` on the same port (`pnpm exec expo start --lan --port 8083 --clear`), re-verified bundle is single-version (0 × 54.0.36, 211 × 54.0.37).

## Output
Root cause: not a code bug, not an SDK mismatch. Metro's stale resolver cache served a bundle mixing pre- and post-`pnpm install` module versions (expo 54.0.36 + 54.0.37 side by side). Duplicate module identities made React's render fail inside expo-router's `LinkPreviewContextProvider` subtree — app never rendered.

Remedy: cache-cleared Metro restart on port 8083; the phone's saved exp://192.168.1.94:8083 URL now serves the clean bundle. Pending on-device confirmation via the app's heartbeat diagnostics in `/tmp/gm2-metro-8083.log`.
