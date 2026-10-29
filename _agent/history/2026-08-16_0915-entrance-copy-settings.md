# LoopLayer — Entrance Copy + Settings Cog + Lowercase Buttons

**Timestamp:** 2026-08-16
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
Intro copy: RECORD — play till you find the loop; LAYER — select the next loop layer by recording over the composition; EXPORT — up to 6 layers of video and sound compile and save on your camera roll. Rename continue session → saved. Add settings cog top right. New loop lowercase. All buttons lowercase.

## Actions
- `app/(tabs)/index.tsx`:
  - INTRO_STEPS details replaced with the new copy (titles render uppercase via style).
  - "new loop" (was New Loop), "saved" (was Continue Session), accessibility label "Open saved session".
  - Settings cog top-right (glass circle, `settings-outline`, z:30) → transparent fade-in glass modal with a real `monitor` toggle wired to `useLoops().monitorOn/setMonitorOn` (persisted), and a lowercase "done" button. BlurView glass on native.
- `app/(tabs)/camera.tsx`: Save button lowercased ("save" / "saved · auto-stored").
- Typecheck clean; dev server on 8081 hot-reloads.
