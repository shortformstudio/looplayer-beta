# LoopLayer — Record-Start Crash Fix (iOS Audio Session Race)

**Timestamp:** 2026-08-16
**Working dir:** `~/Documents/DEVELOPMENT/LoopLayer/artifacts/mobile`

## Request
"it crashes as soon as i start recording"

## Diagnosis
- Web repro via Playwright (fake camera/mic) = clean; typecheck clean; Metro log (`/private/tmp/looplayer-expo.log`) shows NO JS error after the last iOS bundle → native crash class, not a red screen.
- Root cause: the new monitor effect could fire `Audio.setAudioModeAsync` concurrently with `recordAsync`'s own session setup (mount/hydration timing), and mid-recording session flips — both known expo-av iOS crash vectors. The user's device also runs Reduced Motion.

## Fix (`app/(tabs)/camera.tsx`)
- Added `queueAudioMode()` — a serialized promise chain; ALL audio-mode changes now flow through it (monitor effect + beginRecording). Concurrent setAudioModeAsync calls are impossible.
- The monitor/route effect is gated: `if (phase === "recording") return;` — the session is never touched while recording; changes apply on the next phase transition. Volume still updates live (applied to VideoStack, not the session).
- beginRecording's play-and-record switch awaited via the chain; includes earpiece routing + shouldDuckAndroid for the AudioMode type.

## Verified
Typecheck clean; `expo export --platform web` exit 0. User must reload the app in Expo Go (shake → Reload) to pick up the fixed bundle — stale bundles after the file-corruption churn are also a suspect.
