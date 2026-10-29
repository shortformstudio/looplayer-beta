# Green Man (Garden Sphere) Iterations Map + Expo Server Start

**Timestamp:** 2026-08-11 10:40
**Working dir:** /Users/stevenjackson/Documents/archived versions/Council/Local Council

## Request
Find all iterations/development of Green Man (a.k.a. Garden Sphere, Organic Master Gardener); start an Expo server and begin development.

## Actions
1. **Mapped all Green Man iterations found on disk:**
   - `~/Organic-Master-Gardener/` — pnpm monorepo workspace root (main dev location; 1085 packages in `.pnpm` store)
     - `artifacts/green-man/` — the main Expo SDK 54 app (file-based expo-router, DESIGN.md, context/GardenContext.tsx)
     - `artifacts/api-server/` — API server workspace package
     - `artifacts/mockup-sandbox/` — mockups
   - `~/Documents/DEVELOPMENT/GreenMan/` — earlier full workspace copy (Jul 28) with `audit_report.pdf` + `codebase_overview.pdf`
   - `~/Documents/DEVELOPMENT/Summit/` — standalone extracted copy (renamed "Summit", v1.0.0, no workspace deps)
   - Google Drive `MITOSIS_SEED/BOOK READER/garden-sphere/garden-sphere/` — a **Vite web** version (bun.lock, vite.config.ts, src/) — different tech from the Expo mobile app
   - `garden sphere.app` — archived macOS wrapper app
   - `~/Desktop/SHORTCUTS/app-prompts/THE GREEN MAN/GardenSphere.txt` — app prompt doc
   - `~/Documents/DEVELOPMENT/CURRENT/green-man` symlink → `~/Organic-Master-Gardener/artifacts/green-man`
2. **Started Expo dev server** for the main app at `~/Organic-Master-Gardener/artifacts/green-man`:
   - Port 8081 was occupied by another running Expo instance (LoopLayer/artifacts/mobile, pid 30542) — flagged to user
   - Started on **port 8082**: `pnpm exec expo start --localhost --port 8082` (pid 37361, React Compiler enabled, Metro bundler running)

## Output
- Expo dev server running at **http://localhost:8082** — `packager-status:running`, manifest 200
- Noted: `react-native-maps@1.18.0` vs expected `1.20.1` compatibility warning from Expo
- DESIGN.md confirms project locations and run commands (Green Man via pnpm workspace)
