# LoopLayer Entrance Screen — Glassmorphic Rewrite

**Timestamp:** 2026-08-15
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"begin dev on looplayer. lets make the entrance screen way more glassmorphic and smooth gradiented. ensure the steps outlined are simply intro instructions, not on carousel tabs but a static column that simply fades in and out as the app loads, showing the user the rough steps"

## Actions
- Rewrote `app/(tabs)/index.tsx` (entrance screen).
- Removed the 2.8s cycling carousel (GUIDE_STEPS + dot indicators). Replaced with `INTRO_STEPS` — a static glass column (01 Record / 02 Layer / 03 Export, each with a one-line instruction).
- Background: `expo-linear-gradient` base (navy #0A0D14 → #111A2E → #0A0F1E), gold top sheen, and three `GlowOrb` components (concentric-circle radial falloff in gold / indigo / sienna) drifting slowly via reanimated `withRepeat`.
- Glass: `expo-blur` BlurView (intensity 48) inside the steps card and (intensity 28) inside the secondary button; hairline cream borders, top sheen gradient, gold wordmark rule. Web falls back to translucent navy overlays (BlurView unsupported on web).
- Load choreography: wordmark fades in (900ms) → steps column fades in (900ms @ 600ms delay), holds ~1.9s, fades out (650ms) → action buttons fade in (800ms @ 3.7s). All animations skipped under reduced motion.
- New Loop button now a gold gradient pill; Continue Session a frosted glass pill.
- Verified with `pnpm exec tsc -p tsconfig.json --noEmit` — clean.

## Output
Entrance screen now glassmorphic with smooth gradient depth; intro steps render as a static instruction column that fades in and out during the app load, revealing the action buttons afterward.
