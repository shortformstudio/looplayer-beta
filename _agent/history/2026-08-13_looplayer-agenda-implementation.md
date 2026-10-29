# LoopLayer — agenda implementation (single-column looper rebuild)

**Timestamp:** 2026-08-13
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile

## Request
Begin implementing the development agenda to the highest caliber: single vertical column layout, playback engine with strict envelopes, stacked waveform timeline with playhead, live recording workflow, and an exportable all-layers video.

## Actions
**Playback core**
- `context/LoopContext.tsx` — new shared playback clock: single `clockEpoch` anchors every layer (position = (now − epoch) % masterDuration); `clockPausedOffset` preserves residual position across pause so play resumes mid-phrase; `subscribePlayback` fan-out channel (100ms); `startPlayback`/`stopPlayback`/`toggleGlobalPlayback`; `getNextLoopBoundary` now reads the clock epoch (fixed stale-epoch bug); `confirmBracket` accepts per-layer volume; removed legacy `playbackEpochRef`.
- `components/VideoStack.tsx` — full rewrite. Three enforcement rails: status rail (onPlaybackStatusUpdate seeks back 60ms before the end boundary — never plays past the envelope), clock rail (100ms subscription compares actual vs expected media position, re-seeks on >120ms drift — all layers locked to one epoch), transport rail (run-token-guarded kickoff/pause, position-preserving resume). Memoized with stable context callbacks.

**Timeline UI**
- `components/StackedTimeline.tsx` (new) — full-width horizontal waveform rows stacked vertically, root loop anchored at the BOTTOM, live playhead sweeping all rows via reanimated `useFrameCallback` (UI-thread, no re-renders), inline S/M + delete per row, phrase-window waveform slice + beat grid. Tap a row → re-edit choose-section.
- `components/Metronome.tsx` (new) — beat pulse locked to the shared clock, reduced-motion aware (opacity flash fallback).

**Screen + controls**
- `app/(tabs)/camera.tsx` — single vertical column: top bar (layer count, wordmark, read-only BPM, export, trash) → icon-only left-aligned MonitorControls → StackedTimeline → transport (metronome · record · play/stop) → Save button below the controls → hint. Overdub audio: one category switch per session (stays in play-and-record between takes; clock rail drift-corrects after settle). Removed studio modal, TimelineWidget, LayerStrip.
- `components/MonitorControls.tsx` — icon-only 26px toggle, slim slider, no text labels, left-aligned.
- `app/(tabs)/index.tsx` — entrance restored with reduced-motion-safe fade; subtitles removed (wordmark subtitle + guide descriptions); "Continue Session" retained; permission gate moved entirely to camera screen.
- `components/TrimEditor.tsx` — BPM read-only (derived from trim length), time row is now BPM | TIME, coarse integer-second readouts, silent beat snapping to detected tempo, Cancel/Discard button removed (header ✕ escapes), BPM +/- controls removed.
- `components/TimelineBrowser.tsx` — Cancel button removed, LAYER VOLUME slider added (live for re-edits, applied on confirm for new layers), LOOP → TIME, coarse readouts.

**Export**
- `utils/export-clips.ts` — `exportCompositeOnWeb`: one master-loop pass compositing every layer in order onto a canvas (COVER fit, per-layer opacity), audio via AudioContext media sources + per-layer gain (immune to element muting), videos started muted then unmuted (autoplay-safe), tight clock-synced rAF + hard guard. Native per-layer copy now deletes stale files before copying.
- `components/studio/ExportPanel.tsx` — primary "VIDEO · ALL LAYERS" composite card with Export/Save Video; per-layer clips retained; coarse readouts.

**Cleanup** — deleted dead components (TimelineWidget, LayerStrip, EditingStudio, TimelinePanel, MixerPanel, PropertiesPanel, KeyboardAwareScrollViewCompat); all debug milestones removed.

## Output
- `pnpm run typecheck` — clean.
- `npx expo export --platform web` — builds (dist).
- Metro on :8081 live for device testing.

## Notes
- Composite export is web-only; native managed build lacks an AVFoundation trim/composite module (per-layer native export is untrimmed full takes — documented in UI).
- Overdub on Expo Go still incurs one AVAudioSession category switch at first overdub take; true gapless requires a native audio engine. Clock drift-correction re-locks layers immediately after.
