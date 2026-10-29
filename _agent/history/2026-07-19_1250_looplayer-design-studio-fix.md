# Layered Loop Studio — Fix Design Studio Load Failure

**Timestamp:** 2026-07-19 12:50
**Working dir:** `/Users/stevenjackson/Documents/DEVELOPMENT/CREATIVE SUITE/Layered-Loop-Studio-main/`

## Request
Find out why looplayer won't load into the mobile app design studio.

## Actions

### Diagnosis
Investigated the pnpm monorepo structure. Two packages are relevant:
- `@workspace/mobile` (Expo SDK 54 LoopLayer app at `artifacts/mobile/`)
- `@workspace/mockup-sandbox` (Design Studio / Canvas at `artifacts/mockup-sandbox/`)

Found **three root causes** blocking the design studio:

1. **Env vars crash**: `vite.config.ts` threw `Error: PORT environment variable is required` and `Error: BASE_PATH environment variable is required` — these were set by Replit's artifact runtime but missing on local macOS
2. **No mockup components**: The design studio auto-discovers `.tsx` files from `src/components/mockups/` via a `mockupPreviewPlugin` — that directory never existed (verified via git log — zero commits created it). Generated registry was empty: `modules: {}`
3. **No root launch script**: Root `package.json` had no `dev`/`start` script, so AppHub's auto-detection fell through to `pnpm start` which doesn't exist

### Fixes Applied

**`artifacts/mockup-sandbox/vite.config.ts`**:
- Added fallback defaults for local dev: `PORT || "8081"`, `BASE_PATH || "/__mockup"`
- Changed env check from `!process.env.BASE_PATH` to `!basePath` so the fallback works

**`artifacts/mockup-sandbox/src/components/mockups/`**:
- Created directory (previously missing entirely)
- Created `LoopLayerStudio.tsx` — full-screen mockup of the main LoopLayer recording/layering interface (camera preview, record button, track stack, bottom nav)
- Created `TrimEditor.tsx` — trim/scrub editor mockup with in/out handles

**Root `package.json`**:
- Added `"dev": "pnpm --filter @workspace/mockup-sandbox run dev"` (design studio — launches in browser)
- Added `"dev:mobile": "pnpm --filter @workspace/mobile run dev"` (Expo Go mobile app)
- Added `"dev:web": "pnpm --filter @workspace/mobile run web"` (mobile app in web preview mode)

### Verification
- `pnpm run dev` → Vite starts on `http://localhost:8081/__mockup` (HTTP 200)
- `/__mockup/preview/LoopLayerStudio` → HTTP 200
- `/__mockup/preview/TrimEditor` → HTTP 200
- `mockupPreviewPlugin` auto-regenerated registry with both components discovered
- AppHub can now launch Layered Loop Studio via root `dev` script

## Output
Design studio loads. LoopLayer mockup components render in the Canvas/Component Preview Server at `http://localhost:8081/__mockup`. To add more components, drop `.tsx` files into `artifacts/mockup-sandbox/src/components/mockups/` and they will be auto-discovered.
