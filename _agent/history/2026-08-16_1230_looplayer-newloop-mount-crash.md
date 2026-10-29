# LoopLayer — New Loop Mount Crash Fix (iOS audio-session/camera race)

**Timestamp:** 2026-08-16
**Working dir:** `/Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"looplayer crashes after pressing new loop"

## Diagnosis
- "new loop" button → `goToCamera()` → router.push("/camera") → camera screen mount.
- Metro log showed no JS error after the iOS bundle (only reanimated/worklet warnings) → native crash class.
- Web repro via Playwright: /camera route renders with zero console/page errors — crash is iOS-native.
- Root cause: the monitor/audio-session effect fired `Audio.setAudioModeAsync` on mount while CameraView was starting its capture session — same expo-av race class as the Aug 16 record-start crash, now on screen entry.

## Fix (app/(tabs)/camera.tsx)
- Audio-session effect skips its first run on mount.
- Initial audio-mode application moved to `onCameraReady` via `applyAudioModeRef` — the mode call now happens after the capture session is up, through the serialized queueAudioMode chain.
- Subsequent monitor/route/phase changes behave as before.

## Verified
- Typecheck clean; `expo export --platform web` exit 0.
- Committed `2f12591`, pushed to shortformstudio/Layered-Loop-Studio (b74cd41..2f12591).

## Output
User must reload the app in Expo Go (shake → Reload) to pick up the fixed bundle, then press "new loop" again.

## Round 2 (still crashing) — root cause found via mount beacons
- Beacons showed: entrance → camera render ×3 → expo-av Video mounts (hydrated loop, file exists) → worklet warnings ×2 → death. CameraView never mounted (showCamera=false with loops present).
- Root cause: `StackedTimeline`'s `useFrameCallback` worklet captured `posRef`/`mdRef` while the render body mutated their `.current` every render — a reanimated 4 worklet violation that crashes the UI thread on iOS Fabric. The two warnings = the two refs.
- Fix (`441e7a1`): removed `useFrameCallback`; playhead now driven by `subscribePlayback` (JS clock) writing `playheadX.value` with `withTiming` smoothing. No worklet captures any mutable ref.
- Supporting hardening (`c69f0e6`): dead-file filter drops hydrated loops whose video file is missing; VideoLayer waits for loaded status before seeking; staggered per-layer playback starts; debug beacons kept.

## Advisory
- Pre-existing Worklets warnings ("Tried to modify key `current` of an object passed to a worklet") appear twice on app load — unrelated to this crash, worth auditing later.
- expo-av is deprecated in SDK 54 (expo-audio/expo-video migration pending).
