# LoopLayer — Armed Count-In as Light, Opaque Record Frame, Sweeping Metronome, Next Layer Button

**Timestamp:** 2026-08-18 (session 4, mid-test)
**Working dir:** ~/Documents/DEVELOPMENT/LoopLayer

## Request
1. Remove the count-in window. Count-in no longer counts by number — it illuminates the rest of the loop to be played, highlighting the remaining time length as it closes in on the end; recording begins when it closes.
2. Change the 'save' button (which brings the next loop layer) to say 'next layer'.
3. During a new loop's recording, the last video must not play at all — the frame stays the dark gradient instead of a faded last-loop video.
4. Metronome moves up and down to the loop timing, beginning to end.

## Actions
- **New `components/ArmRing.tsx`** — SVG ring around the record button: fixed track + beat-grid ticks; a glowing armed-yellow arc represents the remaining loop segment, closing in toward 12 o'clock (reanimated dashoffset + rotation, 110ms linear smoothing).
- **camera.tsx** — deleted CountInOverlay (file removed) + all count-in state/machinery. Armed phase now subscribes to the playback clock: `armRemainingFrac` drives the ring; fires `handleArmTrigger` (→ beginRecording) 130ms before the boundary so the camera spins up onto the downbeat.
- **Camera stage** — fully opaque now (was 0.58 during armed/recording); video stack container gets `opacity: 0` while armed/recording (audio continues, visuals drop away).
- **Metronome.tsx** — rewritten: dot rides a 160px rail top→bottom across the loop (beginning→end), snaps back to top at the boundary, still pulses at each beat; reduced-motion falls back to opacity flash.
- **Save button** — now `next layer` (arrow-forward icon) while layers remain → arms the next take; at max layers it becomes `save` → finalizes. Hidden during armed/recording.
- Hint text updated: "armed — the rest of the loop is lit; recording begins as it closes (tap to cancel)".
- `recordWrap` style added around the record button.
- Typecheck clean; iOS bundle compiles (11.2MB) with new code present.

## Output
Hot-reload live in the Expo Go session on :8081. QR hub still shows looplayer online.
