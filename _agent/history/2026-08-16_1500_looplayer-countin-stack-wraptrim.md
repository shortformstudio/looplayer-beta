# LoopLayer — Trim Wrap Stutter + Count-In Pill + Solid Video Stacking

**Timestamp:** 2026-08-16
**Working dir:** `/Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"the count in is still weird. dont fade in a darker screen, and also the videos should not be overlapping... just like photoshop layers, the subsequent layers stack ontop"
"there's a bug on the first loop if I trim off the first little bit — the red line stutters at the beginning of the timeline... and then it's an uncut error promise"

## Actions
- **CountInOverlay:** removed the full-screen dark scrim; beats now float in a compact glass pill centered over the live stage (camera/video fully visible during count-in).
- **VideoStack:** removed blended opacity compositing — solid photoshop-style stacking, later layers cover earlier ones (zIndex = layer index + 1, opacity 1). Audio from covered layers still plays.
- **Trim stutter fix (TrimEditor):** wrap seeks on just-recorded files were frame-exact (expensive stalls) with a recovery branch that could re-fire mid-stall and had no catch → uncaught promise. Now: toleranceMillisBefore/After 120 on wrap seeks, 300ms seek cooldown, recovery threshold widened to startEdge - 300 (wider than tolerance so a short landing can't oscillate), try/catch around all player awaits.
- **TimelineBrowser:** same loose-tolerance + catch on its wrap seek; togglePlay wrapped in try/catch.
- **VideoLayer kickoff:** playAsync wrapped in catch.

## Verified
- Typecheck clean; expo export web exit 0.
- Committed `e7f0803`, pushed (9ac7a6e..e7f0803).
