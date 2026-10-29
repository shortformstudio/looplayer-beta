# looplayer: first-loop glitch eliminated + interactive timeline length envelope & master duration lock

**timestamp:** 2026-10-26 03:45 UTC | **working dir:** `/Volumes/Seagate Backup Plus Drive/shortform git/active/looplayer/mobile/looplayer` (branch `dev/looplayer-2.0`)

## request
Resolve the first-loop recording glitch and implement the interactive timeline length envelope:
1. Review `looplayer_timeline_and_glitch_forensics.html` (forensic timeline, async stop latency trap, clock skew).
2. Fix post-recording glitch: immediate playback in entirety with zero perceptible lag or modal interruptions. Eliminate wall-clock stopwatch skew by grounding master loop length strictly in measured media duration (`measureMediaDuration` / `probeNativeMediaDuration`).
3. Build/refine interactive Loop Envelope component (`components/LoopEnvelope.tsx` / `components/Transport.tsx`):
   - Full waveform displays immediately on the timeline upon recording stop.
   - Draggable / pinchable envelope overlay with start/end handles and body pan.
   - Pinching / dragging handles dynamically expands or contracts loop duration.
   - Moving envelope left or right shifts start and stop positions across recorded waveform preserving loop length.
4. Master Duration Lock:
   - Dynamic update of master loop duration while shaping Loop 1 envelope.
   - Locks automatically upon confirmation (checkmark on envelope) or arming the next overdub take (`ARM`).
5. Verify with `tsc --noEmit`, Jest unit tests (`jest`), and document in `_agent/history/`.

## forensics & root cause
1. **The Async Media Finalization & Stopwatch Latency Trap:**
   - Previous flow invoked `stopAndMeasure()` only after the asynchronous container finalization (`recordAsync` / `recorder.start`) resolved (150-400ms file flush). This added hundreds of milliseconds of dead time to `elapsed`, causing wall-clock stopwatch skew vs the recorded media asset.
   - Audio analysis ran serially before duration probing, causing an additional 150-300ms delay before playback could start.
   - Initial take logic in `lib/loopMachine.ts` truncated the first take to `[duration/2, duration]`, cutting the user's initial take in half and creating an artificial seam.

2. **Root Fixes Applied:**
   - **Parallelized Probing & Analysis:** In `hooks/useRecording.ts`, `Promise.all([analyzeAudio, measureMediaDuration/probeNativeMediaDuration])` executes concurrently, reducing pipeline latency to ~20ms. `pollUntil` check interval was optimized to 20ms.
   - **Full Media Truth Duration:** `lib/loopMachine.ts` grounds `masterDuration` strictly in the probed media duration (`rawDuration`), spanning `[0, fullDur]` in its entirety without modal sheets or trim popups.
   - **Dynamic Master Retiming & Master Duration Lock:** Added `isMasterLocked` to `MachineState` and `LoopContext`. While `isMasterLocked === false` on Loop 1, adjusting the envelope dynamically updates `masterDuration` and recalculates song BPM/beat-grid in real time. Once confirmed (Done checkmark) or upon arming the next take (`ARM`), `isMasterLocked` locks permanently for the session, fixing the tempo grid for all subsequent overdub takes.
   - **Interactive Multi-Touch Envelope Gestures:** `components/LoopEnvelope.tsx` now supports two-finger pinch (dynamic duration expansion/contraction when unlocked), single-finger start/end handle drags, and body pan (sliding start/stop across the full recording while preserving loop length). The active window renders over a full dimmed waveform strip with live 60fps playhead tracking.

## verification
- `npx tsc --noEmit`: 0 errors, completely clean.
- `npx jest`: 3 suites, 36/36 tests passing (expanded `lib/__tests__/loopMachine.test.ts` to 26 unit tests covering full-take initial envelope, dynamic retiming, locked length sliding, `LOCK_MASTER`, and `ARM` lock triggers).
- Native clock and composition manifest unit tests all green.
