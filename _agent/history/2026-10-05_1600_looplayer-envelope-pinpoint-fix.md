# looplayer 2.0 — envelope anchoring + playhead pinpoint fix

**timestamp:** 2026-10-05 (afternoon) | **working dir:** ~/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE ~/Documents/DEVELOPMENT/CURRENT/looplayer (branch dev/looplayer-2.0)

## request
resumed interrupted session. last ask: "the pinpointing of the initial loop playback immediately after stopping recording is faulty — the envelope endpoint spawns after the audio ends but time continues past it; revise the timeline waveform display and loop envelope ui to be logical, seamless, interactive, responsive; the initial loop should appear as its entire waveform and spawn a loop envelope from endpoint to halfway point, editing loop length and placement clipped from the entire recording."

## diagnosis
1. bracket + master were computed from stopwatch elapsed (durationMs); MediaRecorder blobs are shorter than wall clock → envelope endpoint hung past the real audio tail, each loop iteration played a silence tail while the clock kept counting.
2. LoopEnvelope drew the playhead only for lockedLength (non-root); root head pinned at 0.
3. non-root head mapped across the full recording width instead of inside the bracket.
4. LoopClockProvider.getPlaybackPosition ignored the paused offset — head kept drifting while paused.
5. RESIZE_BRACKET clamped to loop.duration (elapsed), not the entire recording.

## actions
- utils/web-recording.ts: added measureMediaDuration (hidden video probe, 2.5s timeout).
- hooks/useRecording.ts: swapped to onRecordingCompleteWithRaw; web probes the blob's real duration, native passes elapsed.
- lib/loopMachine.ts: RECORDING_COMPLETE anchors both first and later takes to the media truth (rawDuration with sanity guard); first take envelope = [half → end] of the full recording; RESIZE_BRACKET clamps to fullRecordingDuration and emits new SAVE_LOOPS_DEBOUNCED effect.
- context/LoopClockProvider.tsx: paused position pins to clockPausedOffset.
- context/LoopStateProvider.tsx: handles SAVE_LOOPS_DEBOUNCED (persistLoops debounce); dispatch re-anchors the epoch on master-length change so root retime keeps the playhead's relative position (seamless live retime).
- components/LoopEnvelope.tsx: rewritten — playhead sweeps inside the bracket for every layer, beat grid inside the window, live start/length/head/end readouts, all drags clipped to the full recording.
- components/VideoStack.tsx: masterPositionMs pass-through so a newly landed layer seeks into the correct phrase spot; gentle path skips seek+restart on small trim deltas (audio stays continuous during envelope drags).
- components/StackedTimeline.tsx: phraseBars now samples against fullRecordingDuration.
- app/(tabs)/camera.tsx: passes onRecordingCompleteWithRaw, beatsPerLoop to LoopEnvelope, masterPositionMs to VideoStack.
- lib/__tests__/loopMachine.test.ts: replaced 2 stale pre-2.0 tests (trimming/browsing flow) with instant-commit assertions + 2 new tests (media-duration anchoring, full-recording resize clip). 16/16 pass.

## output
- `npm run typecheck` clean.
- `npx jest` 16/16.
- Metro dev server restarted (had died; 8090 now serves a different app) on canonical port 8086 — web bundle compiles clean (1558 modules), browser tab opened.
- commit left to the human — working tree holds all changes.
