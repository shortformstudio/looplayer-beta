# LoopLayer — adaptive trim preview + rename first-loop stage to "trim"

**Timestamp:** 2026-07-11 09:02
**Working dir:** /Users/stevenjackson/Desktop/Layered-Loop-Studio-main/artifacts/mobile

## Request
1. When editing the trim perimeter edges, the audio preview must adapt to the edit so the user can
   review the resulting trimmed loop and finalize with confidence before moving to the next loop.
2. Rename the first-loop stage header to "trim" with "this sets the project tempo" underneath.

## Actions
1. **TrimEditor.tsx (first loop)**
   - `handleStatus`: now clamps the preview to BOTH edges — re-seeks to start when the playhead passes
     the end edge OR falls before the (possibly newly-moved-in) start edge. Previously it only looped
     at the end, so dragging the start inward kept playing audio outside the trimmed region.
   - Added `previewFromStart()` and call it on release of either handle → the trimmed loop auto-plays
     from its new start, so the user immediately hears exactly the trimmed result.
   - Tip copy → "Release a handle to preview the trimmed loop · this length sets the project tempo".
2. **TimelineBrowser.tsx (subsequent loops / re-edit)** — same treatment: both-edge clamp in
   `handleStatus`, `previewFromStart()` on bracket release so sliding the window restarts the preview
   inside the new section.
3. **index.tsx** — first-loop trim Modal `SheetHeader` renamed: title `"trim"` (renders lowercase
   glowing via display()), subtitle `"this sets the project tempo"`.

## Verification
- `tsc --noEmit` rc=0.
- Rebuilt real expo-router iOS bundle: HTTP 200, ~11.1 MB, no error envelope.
- Device Fast-Refreshes on exp://192.168.4.40:8082.
