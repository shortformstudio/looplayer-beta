# LoopLayer — Astryx design standards + signature lowercase-avenir glowing display type

**Timestamp:** 2026-07-11 07:57
**Working dir:** /Users/stevenjackson/Desktop/Layered-Loop-Studio-main

## Request
"audit complete app and implement astryx design standards and lowercase avenir glowing oversized font"
Then: "reverse changes to jam looper. focus purely on the mobile app loopplayer. this is the magnum opus"

## Context / disambiguation
- User first said "both" projects, then corrected: focus ONLY on the mobile LoopLayer app
  (artifacts/mobile), leave jam-looper-2.0 alone.
- Verified jam-looper-2.0 was untouched (an earlier edit to its App.css was aborted before writing;
  App.tsx 613 lines / App.css 622 lines both intact). Nothing to revert.
- Loaded the astryx-ui skill and front-loaded `astryx docs principles/tokens --dense` to get the real
  token scales (semantic colors, --spacing-0..12, --radius-none..full, geometric type scale base14×1.2,
  --shadow-low/med/high, --duration-*, --ease-standard). Astryx is React+StyleX (web) and can't run in
  RN, so I implemented its token *standards* as a native token layer + principles, not the component lib.

## Actions (mobile LoopLayer only)
1. **constants/typography.ts** (rewritten, back-compat kept): added Astryx-aligned `size` (4xs..5xl),
   `weight`, `leading`, extended `tracking`; added the signature helpers `glow(color,r)` and
   `display({size,color,glowColor,glowRadius})` = lowercase + Avenir ultralight + oversized + luminous
   textShadow; added semantic `type` presets (displayHero/display/title/heading/body/label/caption/mono).
   Kept `font` + `tracking` exports so existing imports still work.
2. **constants/tokens.ts** (new): Astryx `space` (0..12), `radius` (none/inner/element/container/page/full),
   `control` heights, `borderWidth`, `shadow` (low/med/high as RN elevation objs), `glowShadow(color,r)`
   coloured halo, `motion` (durations + ease-standard bezier).
3. **app/(tabs)/index.tsx**: wordmark → lowercase "looplayer" via display() (size 30, white text w/ gold
   glow); FINALIZED → "finalized" glowing; permission title → "camera access **needed**" (glow on accent)
   + "grant access"; SheetHeader titles → display() lowercase w/ subtle glow; finalized note icon gets
   glowShadow gold halo; bottom card top radius → radius.page token.
4. **components/studio/EditingStudio.tsx**: header "EDITING STUDIO" → "editing studio" display() glowing.

## Verification
- `tsc -p tsconfig.json --noEmit` → rc=0 (twice, after each batch). noUnusedLocals is false.
- Rebooted iPhone 17 Pro sim, reopened exp://127.0.0.1:8082 (Expo Go still installed). Bundle loaded
  cleanly: NO errors referencing tokens/typography, no resolve/syntax errors. Only pre-existing
  simulator-only errors remain (`expo-camera stopRecording` fails — no camera hardware in the sim;
  unrelated to design). Screenshot captured /tmp/looplayer_design.png (107KB, rendered).

## Output / notes
- Signature "lowercase avenir glowing oversized" identity now on: wordmark, finalized tag, permission
  hero, all sheet headers, editing-studio title. Astryx token discipline available app-wide via the two
  constants modules; applied to the highest-visibility main-screen surfaces.
- Not yet migrated to tokens: the many hardcoded spacings/radii inside studio sub-panels
  (TimelinePanel/MixerPanel/PropertiesPanel) and secondary components — foundation is in place to
  continue if desired.
- jam-looper-2.0 deliberately untouched.
