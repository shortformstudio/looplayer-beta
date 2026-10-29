# LoopLayer — Musician-Led Arm Flow (no auto-arm after keep)

**Timestamp:** 2026-08-18 (session 5, mid-test)
**Working dir:** ~/Documents/DEVELOPMENT/LoopLayer

## Request
"after we press done recording, the loop should begin playing and loop continuously, continuing after the user presses record next loop, and the rest of the time left in the loop will be highlighted glowing and minimize as it gets to the end of the loop, thus signaling for the user to begin their playing"

## Actions
- Removed the auto-arm timeouts from `handleConfirmLoop` and `handleBrowserConfirm` in `camera.tsx` — after a take is kept, the stack plays and loops continuously with no rush into the next take.
- The arm cycle is now musician-led: pressing "next layer" (or tapping anywhere) arms the take; the loop keeps playing underneath; the ArmRing glows with the remaining loop time and shrinks toward the boundary; recording begins automatically as it closes — the closing light is the cue to start playing.
- Confirmed supporting behavior already in place: confirm restarts playback from the top (continuous loop), video visuals drop while armed/recording but audio keeps looping (overdub), ArmRing trigger fires 130ms pre-boundary.

## Output
Typecheck clean; iOS bundle compiles (11.2MB). Live in Expo Go on :8081 after reload.
