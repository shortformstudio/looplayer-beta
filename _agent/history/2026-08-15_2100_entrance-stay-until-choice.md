# LoopLayer — Entrance Instructions Stay Until Choice

**Timestamp:** 2026-08-15
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"ensure the directions that fade in *remain there* until user selects an option, then the screen fades to the next frame"

## Actions
- `app/(tabs)/index.tsx`:
  - Removed the auto fade-out of the intro steps (previously: in → hold 1.9s → out, then buttons). Steps now fade in (450ms delay, 900ms) and remain.
  - Buttons fade in at 1100ms and remain beneath the steps — both options visible with the instructions.
  - New `contentOpacity` shared value + `leaving` ref: on New Loop / Continue Session, the whole entrance fades out (380ms) then `router.push("/camera")`. Guarded against double-taps; reduced motion navigates immediately.
  - Wrapped content in `Animated.View` with `contentStyle`; pruned now-unused `withSequence` import.
- Verified: typecheck clean; `expo export --platform web` succeeds (earlier 600s timeout was Metro contention with the running dev server on port 8081; retry with fresh output dir completed).

## Output
Entrance choreography: wordmark → steps (stay) → buttons (stay); choosing an option fades the screen to the camera frame.
