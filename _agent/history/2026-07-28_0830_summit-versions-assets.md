# Summit Expo — Versions & Asset Bucket

**Timestamp:** 2026-07-28 08:30  
**Working dir:** `~/Documents/DEVELOPMENT/Desktop Apps/summit-expo`

## Request
- Version mechanic for LoopLayer: search all iterations on main HD, list under card, each version spawns a real Expo QR
- Asset bucket: drag media files (JPEGs etc.) into bento cards, stored as alias/reference for design access
- Real QR codes per version, scanned by Expo Go

## Actions

### Rust backend (`src-tauri/src/lib.rs`)
- Added `ProjectVersion` struct — name, path, versionLabel, hasPackageJson, devPort, expoUrl
- Added `AssetRef` struct — path, name, kind (image/video/audio/file)
- Added `AppState` with persistent JSON store at `~/.summit_assets.json`
- **`find_project_versions(project_name)`** — recursive search across `~/Documents/DEVELOPMENT`, `~/Documents/archived versions`, `~/Desktop` (and fallback to `~/Documents`); skips node_modules, .git, target, Pods, DerivedData, Library/Caches
- **`store_asset_reference(project_id, file_path, file_name, kind)`** — deduplicates by path, persists to JSON
- **`list_asset_bucket(project_id)`** — returns stored assets for a project
- Registered all three in `invoke_handler` + `.manage(AppState::new())`

### Frontend (`src/app.js`)
- **Card template** — added Versions and Assets buttons, expandable panels for each
- **`toggleVersionPanel()` / `fetchVersions()` / `renderVersionList()`** — expands panel, calls Rust `find_project_versions`, renders per-version list with QR and Open buttons per version
- **`showVersionQR()`** — generates real QR code via Rust `generate_qr` for a specific version's exp URL
- **`toggleAssetPanel()` / `setupAssetDrop()`** — card accepts file drops (images, video, audio), calls `store_asset_reference` to persist
- **`loadAssetBucket()` / `renderAssetList()`** — loads and displays stored assets for each project
- QR button in info panel now shows QR for specific version label

### Styles (`src/style.css`)
- Version panel: expandable list with version items, badges (Expo vs no package.json), action buttons
- Asset bucket: dashed drop zone with drag-hover state, asset item chips with type icons
- New button colors: version-btn (blue), assets-btn (pink)

## Output
Summit launched with 3 mobile apps. Each card has:
- **Versions** — searches disk for all iterations, lists them with per-version QR/Open
- **Assets** — drag-and-drop media files to store references
- **QR** — real qrcodegen-generated QR codes scannable by Expo Go
