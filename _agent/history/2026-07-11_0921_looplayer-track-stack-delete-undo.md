# LoopLayer — DAW track stack + delete/undo, replacing pill badges

**Timestamp:** 2026-07-11 09:21
**Working dir:** /Users/stevenjackson/Desktop/Layered-Loop-Studio-main/artifacts/mobile

## Request
Bring app-design + mobile-DAW expertise. Make each loop easily visible as a STACK OF TIMELINES
(not miniature "bento circles with x's"). Allow deletion AND undo-deletion. Revise how loops are
reviewed before/after recording & trim selection. Be thorough.
(Prior micro-task in same turn: TimelineBrowser confirm button → lowercase "next layer ›".)

## Actions
1. **context/LoopContext.tsx — undoable delete**
   - Added `PendingDelete { loop, index, masterDuration }` + `pendingDelete` state.
   - `removeLoop` now stashes the removed loop (+ original index + masterDuration) before mutating.
   - `undoRemoveLoop()` re-inserts the loop at its original index, re-indexes layerIndex, restores the
     master tempo if deleting the last loop had cleared it, returns to "playing".
   - `clearPendingDelete()`; `clearAll` also clears it. All exposed on context.
2. **components/TrackStack.tsx (new)** — vertical stack of DAW track lanes (ScrollView, maxHeight 232).
   Each lane: index badge (+"M" for master, colour-coded newest=primary/master=secondary), a full-take
   `WaveformBars` with the loop's selected region highlighted (its "clip", measured width via onLayout),
   duration, mute toggle (volume icon), and delete (trash). Tap the waveform → re-edit section. Dimmed
   when muted or another track is soloed. Header row "layers  n / m".
3. **components/UndoSnackbar.tsx (new)** — inline pill in the bottom card: "Removed layer N" + UNDO,
   auto-dismiss 5s (timer resets on label change). Rendered whether or not loops remain (so deleting the
   last loop is still undoable). Inline chosen because top has the metronome and bottom is control-dense.
4. **app/(tabs)/index.tsx** — replaced `LayerStrip` (pills) + the 4-item mini-timeline strips with
   `<TrackStack>`; added `<UndoSnackbar>`; added `handleToggleMute` (via updateLoopTrack); destructured
   `undoRemoveLoop/clearPendingDelete/pendingDelete/updateLoopTrack`; `beginRecording` now
   `clearPendingDelete()` on start so a stale undo can't resurface. Per-loop delete is instant+undo;
   the top-bar trash (clear whole project) keeps its confirm Alert.

## Verification
- `tsc --noEmit` rc=0.
- Rebuilt expo-router iOS bundle: HTTP 200, ~11.1 MB, no error envelope; TrackStack.tsx & UndoSnackbar.tsx
  present in bundle. Device Fast-Refreshes (exp://192.168.4.40:8082).

## Notes / possible next
- LayerStrip.tsx is now unused (left in tree; can delete later).
- Could add drag-to-reorder lanes and inline solo on each lane; studio still owns full mixing.
- Delete has no confirm by design (undo is the safety net) — matches modern mobile/DAW pattern.
