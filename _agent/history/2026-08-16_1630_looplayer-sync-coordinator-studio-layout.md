# LoopLayer — Studio Camera Layout + Verified Concurrent Layer Sync

**Timestamp:** 2026-08-16
**Working dir:** `/Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
1. "there's a problem when multiple loops are on the project, stopping and starting actually desyncs them. harden the mechanics around persistent time-bound syncopation and verified concurrent timing."
2. "enclose the camera square even further into a smaller version so that the metronome visualizer can fit on the left, the monitor settings and volume can fit on the right (volume fader + headphone icon button to select device or turn off)"

## Actions
**VideoStack sync coordinator (full rewrite):**
- Single epoch anchor: on play, all layers pause → seek to `startTrim + pos0` with the SAME `pos0` → all `playAsync` fired together (no per-layer stagger).
- Shared wrap chain: one wall-clock timer per loop boundary re-seeks EVERY layer to its startTrim at the same instant — error cannot accumulate past one loop (persistent time-bound syncopation).
- Verified settle: ~350ms after start, reads each player's real position via `getStatusAsync` and re-anchors outliers (>90ms) once — verification, not constant correction.
- New layers join in phase mid-session; per-layer fallback safety net at +250ms overshoot.
- Module-level registry (`handlesById`/`loadedById`) via register/unregister/markLoaded callbacks.

**Studio camera layout (camera.tsx):**
- Camera enclosed in a smaller SQUARE frame (flex:1, aspectRatio 1, rounded border) inside dark navy stage, flanked by rails.
- LEFT rail: "metro" label + Metronome visualizer + live BPM readout.
- RIGHT rail: "monitor" label + headset button (tap = MonitorSheet device select, long-press = monitor on/off, gold when on) + new `VerticalFader` (drag vertical volume, thumb + fill, % readout).
- Bottom-card monitor/metronome cluster now only renders when the camera is hidden (playback phase).
- Live record timeline (LiveRecordTimeline: web = real WebAudio analyser levels via new WebRecorder level probe; native = real-time fill), storage line (green/yellow), back button, navy root — carried from prior batch.
- Tap-to-focus: expo-camera v17 removed programmatic focus — autofocus stays continuous; tap shows the focus ring (honest note).

## Verified
- Typecheck clean; expo export web exit 0.
- Committed `8047f5e`, pushed (e7f0803..8047f5e).
