# APP GUIDE — LOOPLAYER (LOOPLAYER 2.0)

**Location:** `02-mobile/expo/looplayer` & `06-webhost/looplayer`  
**Canonical Active Repo:** `/Volumes/Seagate Backup Plus Drive/shortform git/active/looplayer/mobile/looplayer` (branch `dev/looplayer-2.0`)  
**Standing Port:** `8086` (Metro bundler)  
**Primary Framework:** React Native / Expo SDK 57 (`expo-video`, `expo-audio`, `expo-camera`) / TypeScript / React Native Gesture Handler / Jest / Swift & Kotlin Native Engine Modules

---

## 1. Executive Summary & Purpose
LoopLayer is a high-precision, low-latency mobile and web layered video/audio looper and micro-DAW studio. It enables musicians to record up to 5 synchronized video and audio overdub loops. It features native hardware clock scheduling (`mach_absolute_time` / `System.nanoTime`), zero-latency initial loop playback, and an interactive waveform length envelope.

---

## 2. Key Architecture & File Map

### Core State Machine & Transports (`lib/` & `context/`)
- `lib/loopMachine.ts`: Pure functional state machine governing recording phases (`idle`, `armed`, `recording`, `playing`), overdub layering, and transport clock state.
  - Initial take logic: First take bracket spans the complete recording (`start = 0` to `end = fullDur`) and commits immediately into `phase: "playing"` without modal trim sheets.
  - `isMasterLocked`: Remains `false` while tweaking the Loop 1 envelope, allowing live master duration changes; locks permanently to `true` on checkmark Done or upon arming the next overdub take (`ARM`).
- `context/LoopContext.tsx` & `context/LoopStateProvider.tsx`: State machine actions and reactive React contexts.
- `lib/nativeClock.ts`: Session-frozen hardware clock anchor (`performance.now() - audioNowMs()`). Translates JS timeline timestamps into native audio clock domains without phase-jumping or drift under thermal load.

### UI & Gesture Timeline Components (`components/` & `app/`)
- `components/LoopEnvelope.tsx`: The interactive timeline length envelope.
  - Multi-touch `PanResponder`: Supports two-finger pinch to expand/contract loop length, start/end boundary handle dragging, and body panning to shift start/stop points across the full recording while preserving duration.
  - Visual Grid: 60fps live playhead, dynamic beat grid markers, and timecode chips (START, END, LOOP).
- `components/Transport.tsx`: Morphing single glass orb transport control with breathing invite halo, ArmRing count-in ring, downbeat flash, and clean playback state transitions.
- `components/VideoStack.tsx`: Renders and synchronizes the active layered video grid, seeking to `masterPositionMs` without stutter.
- `app/(tabs)/camera.tsx`: Camera recording interface, permission gates, concurrent audio analysis and media duration probing, and Transport / Envelope integration.
- `looplayer_timeline_and_glitch_forensics.html`: Interactive engineering dossier detailing the October 2026 development chronicle, the async camera stop latency trap, and clock desynchronization fixes.

### Native Hardware Audio Engine (`modules/looplayer-engine/`)
- `modules/looplayer-engine/ios/LooplayerEngineModule.swift`: High-precision native clock module using `mach_absolute_time` for sub-millisecond timeline scheduling.
- `modules/looplayer-engine/ios/LooplayerEngine.podspec`: CocoaPods integration linking the Swift engine into the Xcode project target.

---

## 3. Development, Run & Test Commands

```bash
cd "02-mobile/expo/looplayer"
# or:
cd "06-webhost/looplayer"

# Start Metro Bundler (port 8086)
npx expo start --port 8086

# Run TypeScript Validation
npx tsc --noEmit

# Run Jest Test Suite (36/36 tests)
npx jest

# Export Web Production Bundle
npx expo export --platform web

# View 30-Day Development Chronicle & Forensics Report
open looplayer_timeline_and_glitch_forensics.html
```

---

## 4. Key Architectural Decisions
1. **Concurrent Media Probing:** Never run audio analysis and duration probing serially after stopping recording. `analyzeAudio(uri)` and `measureMediaDuration(uri)` run concurrently with `Promise.all()`, reducing post-recording lag from ~450ms down to ~20ms.
2. **Whole-Take Default on Loop 1:** Never truncate the user's initial take to `[duration/2 → duration]`. The initial take bracket spans the whole recording (`[0 → fullDur]`) and loops immediately.
3. **Master Duration Anchored in Media Truth:** Master duration is strictly grounded in `rawDuration` (measured from the media container metadata/AVAsset), never from JS stopwatch intervals (`performance.now()`), eliminating seam clicks.
4. **Master Tempo Lock on ARM:** The song's master loop duration is unlocked while adjusting the initial envelope, but locks automatically when arming the next overdub take (`ARM`) or tapping Done.

---

## 5. Next Steps & To-Dos for Incoming Agents
1. **AVCaptureAudioDataOutput RAM Caching:** Migrate iOS native audio recording to hold raw PCM samples in RAM ring buffers to bypass disk finalization entirely during overdub takes.
2. **Haptic Detent Snapping:** Add subtle haptic ticks (`Haptics.impactAsync`) when dragging envelope handles across integer musical beat grid divisions (4, 8, 16 beats).
3. **Stem Mixer Export:** Hook up multi-track audio stem rendering for wav/mp4 export directly from `VideoStack`.
