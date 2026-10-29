# LoopLayer — Monitor Settings Mechanic (Hardened)

**Timestamp:** 2026-08-16
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"serious mechanic - monitor settings... option setting space to the left of the record button in the recording phase. ensure the monitor can be changed and verifies whether its through headphones or bluetooth etc... visual metronome still activates no matter what... monitor out while also recording video and sound. this is essential, we must harden this mechanic"

## Built
- `utils/monitor-test.ts` — 440Hz test tone: JS-generated 16-bit PCM WAV written via expo-file-system's NEW `File`/`Paths` API (legacy API removed in SDK 54 — caught by typecheck), played through the live expo-av session; Web Audio oscillator on web.
- `components/MonitorSheet.tsx` — glass bottom sheet: monitor out toggle, volume slider, route verification (test tone + where-you-heard-it chips: auto/headphones/bluetooth/speaker/earpiece), feedback-risk warning while recording, iOS honesty note (physical route is Control Center's), lowercase labels.
- `components/MonitorCompact.tsx` — monitor control LEFT of the record button (all phases with loops): tap = instant toggle, long-press = full settings sheet; glyph mirrors the verified route (bluetooth/headset/volume icons).
- `Metronome` — new `prominent` prop: larger dot while recording; visual beat grid works regardless of monitor (clock-driven, not audio-driven).
- `camera.tsx` — audio-session hardening: `allowsRecordingIOS: audioRecordMode.current` now rides along with monitor/route changes so toggling the monitor MID-RECORDING never drops the play-and-record category (previously it would have killed the mic on iOS); `playThroughEarpieceAndroid` wired to the earpiece route; monitor volume + route persisted (`looplayer_monitor_volume`, `looplayer_monitor_route`); old `MonitorControls` row removed (component deleted).

## Incident handled
`open -e` reveals of source files let keystrokes corrupt files (TextEdit buffers overwrote newer edits — "Pnow for" in index.tsx, "Make su" in TrimEditor.tsx, earlier "P " too). Both restored: TrimEditor line-1 fixed; index.tsx rewritten in full with ALL accumulated features (fade-and-stay steps, leaving fade, settings cog + monitor toggle, new copy, lowercase buttons). Full-file corruption scan of app/components/context/hooks/lib/utils/constants = clean. Going forward: reveal via `open -R` (Finder) only.

## Verified
Typecheck clean; `expo export --platform web` exit 0.
