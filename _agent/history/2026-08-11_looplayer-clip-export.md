# LoopLayer — clip export feature (trimmed per-layer phrases)

**Timestamp:** 2026-08-11
**Working dir:** /Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile

## Request
Finalize previously only wrote loop metadata JSON to AsyncStorage — no export existed. The studio's "Export" card was a label. Export = materialize each layer's loop phrase (startTrim→endTrim window, the envelope/phrasing decisions) as its own video clip, for however many layers were recorded, from the daw-like timeline studio.

## Actions
- Installed `expo-file-system ~19.0.23` + `expo-sharing ~14.0.8` (via `expo install`).
- `utils/web-recording.ts` — exported `getSupportedMimeType()` (was module-private).
- `utils/export-clips.ts` (new):
  - Web: hidden `<video>` seeks to trim start, `captureStream()` + MediaRecorder re-record the window [startTrim, endTrim], producing a fresh blob: URL. Output container = browser-supported (webm on Chrome, mp4 where supported). rAF tight-cut at end + hard timeout guard. Support-check error message for browsers without captureStream.
  - Native: copies the take via expo-file-system new API into `Paths.document/LoopLayer Exports/`, flagged `untrimmed: true` — true trimming needs a native AVFoundation/MediaCodec module unavailable in this managed build.
  - `exportAllClips()` — layer order (layerIndex sort), per-layer progress callback.
- `components/studio/ExportPanel.tsx` (new): bottom sheet listing every layer — LAYER N · window mono readout (start→end, file name once ready) · per-row Save (web anchor download, direct user gesture to dodge browser multi-download guards) / Share (native expo-sharing) · "Export All Clips" with progress ("materializing layer 2/4…") · blob URLs revoked when sheet closes · FULL TAKE tag + native note on device.
- `components/studio/EditingStudio.tsx` — header share-outline button (disabled with 0 loops) opens ExportPanel; `exportBtn` style added.

## Output
- `pnpm run typecheck` — clean.
- `expo export --platform web` production bundle builds; verified strings captureStream / "Export All Clips" / exportLoopClip / untrimmed present in the shipped bundle.
- Deployment note: production deploy uses `scripts/build.js` (Replit env vars REPLIT_INTERNAL_APP_DOMAIN etc.) — unchanged, not run locally. Native trim remains a known platform gap.