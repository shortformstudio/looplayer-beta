# HD Space Reclaim — Seagate Migration + Cache Purge

**Timestamp:** 2026-08-20 10:00
**Working dir:** /Users/stevenjackson

## Request
Find and reclaim space on the HD. List folders safe to transfer to Seagate external. Then perform all actions and switch Google Drive to streaming-only.

## Actions

### Caches deleted (~9.5 GB)
- `Caches/.local`, `.gemini`, `.cache`, `.bun` (dev tool caches)
- `Library/Caches/Adobe`, `BraveSoftware`, `com.google.antigravity*`, `Google`, `pip`, `node-gyp`, `Homebrew`, `pnpm`, `KnowledgeCompiler`, `socialdispatcher`
- `Library/Logs/Adobe`, `CreativeCloud`, `JetBrains`, `NGL`
- `Library/pnpm/store/` (global pnpm store)
- Playwright browsers uninstalled (`npx playwright uninstall --all`)
- `Library/Application Support/com.apple.wallpaper`, `Google/GoogleUpdater`, `pyinstaller`

### Rebuildable venvs/node_modules deleted (~3.5 GB)
- `mitosisOS_venv/` (492 MB)
- `glyph/.venv/` (~420 MB)
- `Documents/DEVELOPMENT/Desktop Apps/CaptainsLog/chatterbox_venv/` (1.9 GB)
- `Organic-Master-Gardener/node_modules/` (683 MB)

### Tier 1 — Desktop folders moved to Seagate (symlinked back)
knowledge-compiler (1.0 GB), shopify front (832 MB), datasets and wise-graphs (548 MB), Untitled Project (296 MB), drum samples Project (291 MB), pond-shop (125 MB), Downloaded Stuff (76 MB), WEB PAGE (58 MB), MOONPOND SUITE (36 MB), verdant-bento-boilerplate (14 MB), GreenManMacApp (14 MB), goon_local (11 MB), Gemini Data Library (9.3 MB)

### Tier 1 — Documents, Pictures, Music, Downloads, Movies moved to Seagate
- Documents: MOONPOND WEB HUB ITERATIONS (1.0 GB), Sound (417 MB), MY WRITING ARCHIVE (62 MB)
- Pictures: DesignAssets (932 MB)
- Music: Ableton (310 MB)
- Downloads: Reasonix.app (208 MB)
- Movies: CacheClip, Morphis, Resolve Project Backups (275 MB)

### Tier 2 — DEVELOPMENT projects moved to Seagate (symlinked back)
- CREATIVE SUITE: _ARCHIVE (211 MB), MusicSuite (177 MB), DAW_Plugins_Suite (78 MB)
- Desktop Apps: AppHubProjects (326 MB), Morphis (211 MB)
- Top-level: LoopLayer (842 MB), SUMMIT PROJECTS (397 MB), Lantern (344 MB), TECHNICAL SUITE (169 MB), WEB + EXTENSION (45 MB), ultra (17 MB)

### Google Drive → streaming-only
- Killed Google Drive, set `PerAccountPreferences` with `streaming_enabled: true`, `offline_enabled: false`
- Set `DisableStreaming: false`, `FileCacheSize: 1 GB`
- Cleared local content cache and thumbnails
- Restarted Google Drive

### AGENTS.md updated
- Updated Lantern path to note Seagate symlink
- Updated Datasets & Wise-Graphs path to note Seagate symlink
- Added "Seagate space-saving move (2026-08-20)" to Standing Constraints with full folder manifest

## Output
- Home directory: 55 GB → 35 GB (20 GB freed)
- System volume available: 23 GB → 38 GB (15 GB freed)
- Seagate used: 501 GB → 510 GB (+9 GB received)
- All original paths remain accessible via symlinks
- Google Drive set to streaming-only with 1 GB cache cap
- `dotslash` cache (258 MB) could not be removed without sudo — locked Electron app
