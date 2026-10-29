# LoopLayer — Prod Pare-Down for Expo Go

**Timestamp:** 2026-08-15
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer`

## Request
"pare down the code, figure out what doesnt need to be there, and revisit stale mechanics, making sure to specifically optimize for deployment into prod with expo go"

## Actions
**Dead code removed:**
- `components/CameraFrame.tsx` (never imported — old viewfinder scaffold)
- `dev-qr/`, `server/`, `scripts/` (replit QR/static-server scaffolding)
- `antigravity.mjs`, `replit.md` at workspace root (replit dashboard tooling; replit.md was a stale Green Man copy-paste)

**Dependency pare (42 packages removed via pnpm install):**
- Dropped unused: @expo-google-fonts/inter, @expo/ngrok, @stardazed/streams-text-encoding, @tanstack/react-query, @ungap/structured-clone, @workspace/api-client-react, expo-font, expo-glass-effect, expo-image, expo-image-picker, expo-location, expo-status-bar, expo-symbols, expo-system-ui, expo-web-browser, react-native-keyboard-controller, zod, zod-validation-error
- Kept dynamically-imported Expo Go modules: expo-sharing (ExportPanel), expo-file-system (export-clips)
- Kept expo-constants + expo-linking (expo-router peer deps)
- Kept babel-plugin-react-compiler (app.json experiments.reactCompiler)
- Moved @expo/vector-icons to dependencies (runtime import)

**Config for prod:**
- package.json: clean scripts (start / start:tunnel / build / typecheck); replit env vars removed
- app.json: slug+scheme `mobile` → `looplayer`, replit `origin` removed, stale `expo-font`/`expo-web-browser` plugin entries removed
- tsconfig.json: dropped reference to lib/api-client-react

**Stale mechanics revisited:** `LOOPLAYER_MECHANICS.md` fully rewritten to current reality — flow trilogy (provisional envelope, beat rail, tap-anywhere), BPM lock, synced audition, Expo Go production notes; removed phantom sections (EditingStudio, mixer panels, UndoSnackbar, native exporter, mockup sandbox, tests that no longer exist).

## Output
Typecheck clean, `expo export --platform web` succeeds on the pared tree. All runtime native modules are Expo Go-bundled — no custom native code, no dev-client required.
