# LoopLayer — Layout + Gesture Hardening + Full E2E Workflow Verification

**Timestamp:** 2026-08-16
**Working dir:** `/Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
1. Camera square → rectangle extending up to just below the LOOPLAYER title, bottom kept, negative space underneath for the layered timelines.
2. Harden the app: 4 loop layers max.
3. "volume fader for monitor on right side is very glitchy. harden all envelopes and fader logics. use modern innovation and cutting edge code"
4. Test completely the workflow, concurrent audio playback, and monitor.

## Actions
- **Camera frame:** `alignSelf: stretch` + computed `marginBottom` = (stageH − stageW)/2 — top reaches just below the title, bottom sits exactly where the old square's bottom was, negative space below preserved. Back button (top-left) added.
- **Layer cap:** `MAX_LOOPS` 6 → 4; entrance copy updated.
- **Fader/envelope hardening (root cause of glitch):** PanResponders were being recreated on every state change mid-gesture (dropped gestures + re-read values = jitter). Now: created ONCE via `useMemo([])`; all live values flow through refs (`valueRef`, `onChangeRef`, `heightRef`, `applyBracketRef`, `jumpToRef`, `syncRef`, `bracketRatioRef`, `beatsRef`, `safeDurationRef`); grant-time snapshots only; 0.5% emission deadband; `onPanResponderTerminate` cleanup. Applied to VerticalFader + TimelineBrowser bracket/volume pans. TrimEditor already had the snapshot fix.
- **Sync bugs found by E2E and fixed:**
  1. expo-av re-applies `shouldPlay={false}` on re-renders → silently paused transport-driven playback (the "frozen layer"). Removed the prop; coordinator owns transport.
  2. Boundary safety net only fired 250ms after the end → an ended layer sat paused until the next shared wrap. Now fires at `position >= endTrim || didJustFinish` and resumes playback.
  3. Joined layers got no verification → added a settle pass after join (re-anchor >90ms off).
- **E2E (Playwright, fake camera/mic, 390×844):** full journey — new loop → record → trim → set loop 1 → arm → count-in → auto-record layer 2 → browse → keep take → two layers → monitor sheet + test tone → play/stop freeze/resume → saved sessions. **12/12 PASS, 0 page errors.** Phase lock measured: 32ms relative drift over 5s (post-wrap re-anchors land within ~270ms identically on both layers).
- Committed `29bdb9a`, pushed (8047f5e..29bdb9a).
