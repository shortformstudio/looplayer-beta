# LoopLayer — First Loop Plays Immediately on Stop

**Timestamp:** 2026-08-16
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"The first loop still does not start playing its loop frame immediately after pressing stop recording. it should also continue to loop and play, with the record button initiating recording at the next beat, quantized."

## Fix (`components/TrimEditor.tsx`)
- Preview now AUTO-PLAYS on mount (`isPlaying` initial true, `shouldPlay={isPlaying}`) — the take starts looping its frame the instant the trim editor opens after stop; no play-press needed.
- Loop clamp upgraded to both edges: wraps at `end − 80ms` AND recovers when a handle drag leaves the playhead before the new start (`position < startEdge − 80` → seek to start). Loop length readout + pause/play toggle retained.
- Confirm button lowercased to "set as loop 1" (buttons-lowercase directive).
- Verified: after confirm, `confirmLoop → startPlayback(0)` keeps it looping globally, and the record button arms + count-ins to the next beat (existing quantized path, unchanged).

Typecheck clean. Dev server on 8081 hot-reloads.
