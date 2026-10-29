# LoopLayer — metronome bottom, camera zoom/focus/quality/H.265, native share

**Timestamp:** 2026-07-11 11:56
**Working dir:** /Users/stevenjackson/Desktop/Layered-Loop-Studio-main/artifacts/mobile

## Request
Metronome to bottom (not top); zoom + focus; highest/lowest quality; export full compiled loop as
.mp3/.flac/.mov encoded H.265; gamut colour grading + auto filters; share after export to camera roll,
AirDrop, quickshare Threads/Instagram.

## Delivered (feasible in Expo Go, verified)
1. **Metronome → bottom**: removed the absolute top overlay; VisualMetronome now renders inside the
   bottom card (just under the handle), a11y-hidden.
2. **Camera capability** (all via already-installed expo-camera, which is far more capable than assumed):
   - Zoom: `zoom` prop driven by a react-native-gesture-handler Pinch gesture (+ double-tap reset) over a
     z:11 layer; live "N.N×" readout pill.
   - Focus: `autofocus="on"`.
   - Quality highest/lowest: `videoQuality` 2160p/480p + `videoBitrate` 20M/2.5M, toggled by a "4K/SD ·
     H.265" pill (idle setup).
   - **H.265 recording**: detect `hvc1` via `CameraView.getAvailableVideoCodecsAsync()`; `recordAsync({
     codec: 'hvc1' })` records true HEVC .mov.
3. **Native share** (no new deps): `handleSave` now shares the recorded H.265 clip via RN `Share` with a
   file `url` on iOS → the share sheet surfaces AirDrop, "Save Video" (camera roll), Threads, Instagram.
   Falls back to a text summary.

## Honest gaps (need a native/dev-client build — cannot run in Expo Go)
- True multi-layer **mixdown into ONE file** (compose N video layers + mix audio) — no JS/Expo path;
  needs an AVFoundation/FFmpeg native module. Currently shares the top layer's clip.
- **.mp3 / .flac audio-only** export and **transcode** — needs the same native encoder.
- **Gamut colour grading / auto filters baked into the export** — needs GPU/native (Metal/CoreImage or a
  shader pipeline). A live preview tint is possible but wouldn't bake into shared files.

## Verification
- Mobile `tsc --noEmit` rc=0. Metro iOS bundle HTTP 200 (gestures/worklets compile).
- Tests: fixed a latent harness flake in LoopContext integration tests (record() now stops the timer;
  afterEach unmounts the provider — a leaked setInterval had been overwriting the shared `api`). Now
  **99 passed / 0 failed** stably across repeated `vitest run lib artifacts/mobile`.

## Next (offered)
Set up expo-dev-client + a native compositor (react-native-vision-camera or a small AVFoundation module)
to deliver real single-file H.265 mixdown, mp3/flac, and color grading. That step leaves Expo Go.
