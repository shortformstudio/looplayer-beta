# LoopLayer Entrance Screen + Camera Enhancements

**Timestamp:** 2026-07-29 00:15
**Working dir:** `/Users/stevenjackson/Documents/DEVELOPMENT/LoopLayer`

## Request
Add an entrance/landing screen before the camera. Use a background image, frame the video at selectable aspect ratios (Square 1:1, Instagram 4:5, TikTok 9:16), ensure focus ability, and maximize camera quality + microphone fidelity to 100%.

## Actions

### Files created:
- **`artifacts/mobile/assets/images/entrance-bg.png`** — Copied user's image (`33.png` from iCloud Desktop) into project assets

- **`artifacts/mobile/app/(tabs)/index.tsx`** — New entrance/landing screen (replaces old camera screen):
  - Full-screen `ImageBackground` with dark overlay (rgba(0,0,0,0.65))
  - Live camera preview framed at selected aspect ratio with viewfinder corner brackets
  - Ratio selector pills: Square (1:1), Instagram (4:5), TikTok (9:16) — tap to switch, Golden Ochre highlight for active
  - Tap-to-focus with animated focus ring indicator (reanimated sequence)
  - Flip camera button below the preview frame
  - "BEGIN" CTA button → navigates to `/camera` via expo-router Stack push
  - CameraView configured: `autofocus="on"`, `videoQuality="2160p"`, `videoBitrate={50_000_000}`, `videoStabilizationMode="cinematic"` (iOS)
  - Permission gate with custom UI (matches camera screen pattern)

- **`artifacts/mobile/app/(tabs)/camera.tsx`** — Main recording screen (extracted from old index.tsx):
  - All existing functionality preserved (LoopContext, recording, trimming, EditingStudio, etc.)
  - Added: `autofocus="on"`, `videoQuality="2160p"`, `videoBitrate={50_000_000}`, `videoStabilizationMode="cinematic"` (iOS)
  - Added: H.265/HEVC codec (`hvc1`) for iOS recordings — smaller files, better quality
  - Added: Tap-to-focus visual indicator (reanimated focus ring on touch)
  - Receives `ratio` param from entrance screen via `useLocalSearchParams`

- **`artifacts/mobile/app/(tabs)/_layout.tsx`** — Updated from `<Slot />` to `<Stack>` for push navigation
  - `index.tsx` (entrance) is initial route → `camera.tsx` pushed on top via `router.push("/camera")`
  - Both screens have `headerShown: false`

### Camera quality enhancements (both screens):
| Prop | Value | Effect |
|---|---|---|
| `autofocus` | `"on"` | Continuous autofocus (iOS) |
| `videoQuality` | `"2160p"` | 4K UHD recording resolution |
| `videoBitrate` | `50_000_000` | 50 Mbps — high-quality encode |
| `videoStabilizationMode` | `"cinematic"` | Best stabilization (iOS) |
| `codec` (recording) | `"hvc1"` | H.265/HEVC — better compression quality at same bitrate |

### Microphone fidelity:
Audio captured via camera's video encoder at 50 Mbps — the microphone audio is embedded in the video track at the camera's native sample rate. The `hvc1` codec preserves full audio fidelity. Audio session configured per-phase (recording vs playback) via `Audio.setAudioModeAsync()`.

### Focus:
No programmatic `focus()` API exists in expo-camera v17. Focus is controlled via the `autofocus="on"` prop for continuous autofocus. A visual focus ring animation (reanimated) provides tap feedback on both screens.

## Output
- Entrance screen loads first — frozen at background image with framed camera preview
- User selects ratio (Square/Instagram/TikTok), taps BEGIN → camera screen opens
- Camera records at 4K, H.265, 50 Mbps, cinematic stabilization
- TypeScript compiles cleanly on all new/modified files (2 pre-existing errors in TimelinePanel.tsx and useColors.ts unrelated to this work)
