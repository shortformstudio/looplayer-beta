# LoopLayer functionality audit — directives, UX, workflow, export

**Timestamp:** 2026-08-13
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile

## Request
Perform a functionality audit looking for UX issues and workflow bugs; ensure all agenda directives are followed; ensure an exported video with all layers is exportable.

## Actions
Read every screen, component, context, and utility in artifacts/mobile (camera.tsx, index.tsx, _layout, LoopContext, VideoStack, TimelineWidget, LayerStrip, TrimEditor, TimelineBrowser, EditingStudio + all studio panels, ExportPanel, export-clips, web-recording, audio-analysis, MonitorControls, RecordButton). Checked Metro log for launch behavior.

## Launch status
- The app now boots, hydrates, and navigates (log shows hydration done + expo-av Video mounting) after the TEMP DEBUG permission-hook removal.
- The earlier "entrance render" spam (31+ renders) happened with permission hooks present; with hooks removed the run reached navigation. Root cause of the render loop is still unproven — debug code is still in the tree and must be resolved, not shipped.
- TEMP DEBUG regressions currently in index.tsx: reanimated stripped (no entrance fade/guide animation), audio-mode effect disabled, expo-av import removed, permission gate UI removed, MILESTONE console.logs in _layout/LoopContext/index.

## Directive compliance

### 1. Architecture & Navigation
- FAIL — Tab/nav structure unchanged: EditingStudio tabs TIMELINE/MIXER/PROPERTIES (components/studio/EditingStudio.tsx:36-40, 204-234); camera bottom card + LayerStrip pills still the primary layer UI. No single vertical column layout.
- FAIL — Subtitle "MULTI-TRACK VIDEO LOOPER" under the wordmark (app/(tabs)/index.tsx:115-117) and guide desc "Capture your first loop to set the master tempo" (index.tsx:25) still present. Agenda: remove subtitle beneath capture copy.
- PASS — "Continue Session" retained (index.tsx:200).
- FAIL — "Cancel" button still present (components/TimelineBrowser.tsx:255); "Discard" in TrimEditor.tsx:398 (same ask). Agenda: remove Cancel.
- FAIL — No "Save" button below the core controls (camera bottom card has only hint text).
- FAIL — Monitor button still has text label "Monitor On"/"No Monitor" (MonitorControls.tsx:67-77) plus a separate "MONITOR" row label (49-51), full-width button. Agenda: icon-only, smaller, left-aligned.

### 2. Playback & Audio Engine
- PASS (partial) — Auto-continuous looping after the first recording is confirmed: LoopContext.confirmLoop sets phase "playing" + isGlobalPlaying true (context/LoopContext.tsx:337-339); VideoStack auto-plays layers.
- FAIL — Strict time envelopes: VideoStack uses per-layer JS drift-compensated timers (VideoStack.tsx:41-85), each layer independent, no shared audio clock, no onPlaybackStatusUpdate enforcement — layers drift apart (self-resync only every 30 loops), and a stalled decode plays past the envelope. No rigid real-time boundary enforcement.
- WARN — Stop halts immediately (pauseAsync), but Play resets to the phrase start (epoch reset). Position is not preserved across pause/resume.
- FAIL — BPM is still an editable parameter in TrimEditor (BPM +/- controls, TrimEditor.tsx:299-356) and tappable/cycling in TimelineWidget (onPressBpm). Agenda: remove tempo-adjustment DSP mechanics, BPM read-only for DAWs/export. (Note: no actual time-stretching DSP exists today; BPM only drives grid math.)
- FAIL — "Start" element not renamed to "BPM" (TrimEditor time row still labels START/END/LENGTH/BEATS at TrimEditor.tsx:361-380; TimelineBrowser START/END/LOOP at TimelineBrowser.tsx:233-245).

### 3. Timeline & Layer Management
- FAIL — Bento box UI remains: LayerStrip pills on the camera screen (camera.tsx:720-725) + boxed rows in TimelinePanel. Agenda: full-width horizontal stacked waveforms, root loop anchored at BOTTOM (current TimelinePanel anchors layer 1 at TOP, ruler above).
- FAIL — No playhead anywhere (0 matches for playhead across components). Agenda requires a live synchronized progress line across all visible waveforms.
- FAIL — Tapping a layer's timeline only selects it (TimelinePanel onSelect → EditingStudio selection); re-edit lives behind the PROPERTIES panel. Agenda: tap routes directly to the choose-section phase for non-destructive trim/delete.
- WARN — Trim drag clamping exists (TrimEditor.tsx:150-152, 174-176) but the drag math ignores the initial touch offset (startRef + gs.dx/waveW) — handles jump at grant, the classic "sticking" feel. Same pattern in TimelineBrowser.tsx:105. Overshoot beyond screen edge is clamped, but no velocity/momentum smoothing.
- FAIL — "Loop Time" label not renamed to "Time" (EditingStudio transport "LOOP" at EditingStudio.tsx:321; TimelineWidget labels). Precise readouts everywhere: TrimEditor formatMs "3.20s", TimelineBrowser badge "Layer N · 2.4s", EditingStudio header "2.40s loop" (EditingStudio.tsx:167), ExportPanel windows — agenda says remove precise duration readouts.
- FAIL — No per-layer volume control in the choose-section phase (TimelineBrowser has none).

### 4. Live Recording Workflow
- WARN — Quantized overdub is partially built: armRecording + count-in to the next boundary (camera.tsx:322-334), playback continues while armed. But native beginRecording calls Audio.setAudioModeAsync(allowsRecordingIOS: true) mid-playback — the audio-session switch can interrupt the running layers, breaking "must not interrupt playback". Trigger depends on the CountInOverlay finishing, not on the playback clock directly.
- FAIL — No visual metronome: RecordButton pulses only during recording; no continuous BPM-synced pulsing UI.

## Export verdict: "an exported video with all layers"
- FAIL — No composite export exists. ExportPanel + export-clips.ts materialize per-layer clips only. A single video containing ALL layers is not exportable today.
- Web per-layer export works via captureStream + MediaRecorder (utils/export-clips.ts:68-145) but has real risks: hidden <video> with audio plays unmuted (`video.play()` at export-clips.ts:112) — browser autoplay policy can reject it outside a user gesture, and the hard timeout silently truncates.
- Native per-layer export is untrimmed full-take copies (export-clips.ts:147-167, flagged untrimmed) — no AVFoundation trim module. A composite on native is not possible in this managed build.
- Web could composite all layers via canvas/captureStream; that path does not exist yet.

## Other bugs / hazards found
- expo-av is deprecated and slated for removal (warning in Metro log); Video + Audio should migrate to expo-video/expo-audio for SDK 54+ longevity.
- KeyboardAwareScrollViewCompat imports react-native-keyboard-controller (not bundled in Expo Go) — currently unused dead code, but it would throw if ever mounted. Remove or gate.
- ExportPanel native path skips the file copy when the destination exists (export-clips.ts:157) — re-exporting a re-edited layer number silently returns a stale file.
- VideoStack layers never unmount their expo-av Video when loops change — old videos may keep decoding until removed; loops removed mid-play keep native players alive briefly.
- Camera unmounts whenever not recording/armed (camera.tsx:415) — every new record remounts CameraView; on web this re-negotiates the stream (the "Camera stream not ready" alert path).
- Reduced Motion is ON on the dev device — reanimated suppresses some animations; entrance animation design must account for it.
- index.tsx entrance no longer has its permission gate (debug removal) — camera.tsx still gates, but the entrance flow silently lost its CAMERA & MIC ACCESS screen.

## Output
Full findings above. Top implementation order for the agenda: (1) finish launch-crash root cause + remove debug code, (2) composite all-layer export, (3) single-column layout + full-width stacked waveform timeline with playhead, (4) read-only BPM + label renames + monitor/button revisions, (5) per-layer volume in choose-section + tap-to-edit routing, (6) metronome + native-safe overdub audio session.
