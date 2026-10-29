# Summit Expo App — Launch & QR Workflow

**Timestamp:** 2026-07-28 08:15  
**Working dir:** `~/Documents/DEVELOPMENT/Desktop Apps/summit-expo`

## Request
"let's get the summit expo app up and running" — followed by establishing a fast iteration cycle: edit code in Summit, generate QR code, scan with Expo Go on phone.

## Actions

### 1. Fixed npm deps
- `@tauri-apps/cli` native binary was missing (npm optional deps bug)
- Removed `node_modules/` + `package-lock.json`, reinstalled

### 2. Fixed QR code generation (`app.js:569-591`)
- **Before:** Fake QR — random dots on canvas with text overlay
- **After:** Calls Rust `generate_qr` backend via `invoke()`, which uses `qrcodegen` crate → returns base64 PNG
- Replaced `<canvas>` with `<img>` in `index.html`

### 3. Fixed serde naming (`lib.rs:6`)
- Added `#[serde(rename_all = "camelCase")]` to `ProjectSummary` struct
- Ensures scanned project fields match frontend camelCase convention (`expoUrl`, `devPort`, etc.)

### 4. Cleaned up sample apps (`app.js:65`)
- Removed non-mobile apps (BattleStation, Social Dispatcher, Terrarium)
- Kept: LoopLayer, Pond Shop, Garden Sphere — all typed as Expo + RN

### 5. Fixed `scanProjects()` (`app.js`)
- Properly maps scanned Rust results into frontend app format
- Deduplicates by path

### 6. Added "Expo" button to cards (`app.js`)
- `startExpoDev()` calls Rust's `start_expo_dev` command (`npx expo start --no-dev`)
- Updates `expoUrl` after server starts

### 7. Added Connect tab with embedded browser support
- **`index.html`:** New `#panel-connect` tab with Expo Login, GitHub Login, Dev Server QR buttons
- **`lib.rs`:** New `open_auth_window` command — creates Tauri `WebviewWindow` for external URLs (expo.dev, github.com)
- **`app.js`:** `openAuthWindow()` + `showDevServerQR()` — QR iframes the running Expo dev server at `localhost:{port}`

### Files changed
- `src/app.js` — QR, apps list, scan, Expo button, Connect tab logic
- `src/index.html` — img tag for QR, Connect tab panel
- `src/style.css` — `.expo-btn` styling
- `src-tauri/src/lib.rs` — `serde rename_all`, `open_auth_window` command

## Output
App compiled and launched successfully. Summit window open with 3 mobile app cards, working QR generation via Rust backend, Connect tab for Expo/GitHub auth windows, and Expo dev server integration.
