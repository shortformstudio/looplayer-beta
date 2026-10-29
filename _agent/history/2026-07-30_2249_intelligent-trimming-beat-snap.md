# Intelligent Trimming — Audio Analysis + Beat Snap

**Timestamp:** 2026-07-30 22:49
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer

## Request
Begin implementing the "make trimming intelligent" phase of the LoopLayer audit: real audio analysis, BPM detection, beat-aware trim snapping, tactile feel for phone loop recording.

## Actions
Created `artifacts/mobile/utils/audio-analysis.ts`:
- `analyzeAudio(uri)` — web: decodes PCM via Web Audio API, computes a real RMS loudness envelope (80-point waveform), onset-strength envelope, autocorrelation-based BPM detection (60–200 BPM, prefers slower tempo when a double-lag peak exists), beat-phase fitting producing `beatTimesMs`. Native: degrades to a deterministic `syntheticWaveform` (Expo Go has no PCM decoder). Never throws.

Modified `context/LoopContext.tsx`:
- `PendingLoop` gains `detectedBpm?: number | null`
- `onRecordingComplete` / `onRecordingCompleteWithRaw` accept optional `Partial<AudioAnalysis>`
- Local `generateWaveform` replaced with `syntheticWaveform` from the analysis util

Modified `components/WaveformBars.tsx`:
- Optional `beatMarkers` (ratios 0..1) + `markerColor` props; grid lines drawn beneath bars

Rebuilt `components/TrimEditor.tsx`:
- Real waveform + beat grid overlay
- Snap-to-beat drag with per-handle magnet (0.35-beat zone) and haptic ticks on engage
- BPM stepper (−/+), first press lands on 120, reset-to-detected icon, SNAP toggle
- 4th time readout cell (BEATS)
- `MIN_LOOP_MS = 250` replaces the old 5% ratio floor so short loops are possible
- `onConfirm` now reports `gridBeats` (integer beat count of the selection when snapped)

Modified `components/TimelineBrowser.tsx`:
- `beatsPerLoop` prop; bracket release snaps to the master beat grid (enables offset layer starts)
- Master beat subdivision grid rendered inside the bracket

Modified `app/(tabs)/camera.tsx`:
- Runs `analyzeAudio` after every recording (web + native paths) before completing
- `handleConfirmLoop` adopts `beatsPerLoop` from the grid only when it's a standard meter (2/4/8/16)
- Count-in cadence now ticks at the true beat tempo (`masterDuration / beatsPerLoop` instead of `/4`)
- TrimEditor receives `detectedBpm`; both TimelineBrowser usages receive `beatsPerLoop`
- TimelineWidget receives the real master waveform

Modified `components/CountInOverlay.tsx`:
- Countdown labels now derive from `beatCount` (were hardcoded for exactly 4 beats)

Modified `components/TimelineWidget.tsx`:
- Real waveform data via new `waveform` prop; deterministic fallback bars (was `Math.random()` every render → flicker)

## Output
`tsc -p tsconfig.json --noEmit` passes clean in `artifacts/mobile`.

Behavior now:
- First loop: recording → audio decoded (web) → real waveform + detected BPM → trim handles snap to a beat grid with haptic confirmation → master tempo lands on an integer number of musical beats; beatsPerLoop adopts the meter
- Subsequent loops: bracket snaps to the master beat grid; master beat subdivisions visible inside the bracket
- Native (Expo Go): synthetic waveform; beat snapping available once the user sets a BPM via the stepper
- Count-in cadence follows the loop's true beat tempo for any beats-per-loop setting

## Known limits
- True PCM analysis is web-only today; native needs a JSI decoder (react-native-audio-api / ffmpeg) in a dev build
- BPM detection returns null for non-percussive/ambient audio (strength threshold 0.28) — falls back to manual BPM
