# looplayer 2.0 — custom native engine, bounded journey (deliberation 08 engine)

**timestamp:** 2026-10-06 (afternoon) | **working dir:** ~/Documents/DEVELOPMENT/CURRENT/looplayer
**scope:** IN_SCOPE ~/Documents/DEVELOPMENT/CURRENT/looplayer (branch dev/looplayer-2.0)

## request
user chose the custom native module over ffmpeg-kit and asked for a fully capable 5-track DAW engine with a bounded journey and determinative endpoints.

## actions
- lib/compositionManifest.ts (new): deterministic contract — buildCompositionManifest, validateCompositionManifest, defaultLayerOpacity; the single argument set for all three renderers.
- modules/looplayer-engine/ (new local Expo module):
  - expo-module.config.json + package.json + index.ts (lazy requireNativeModule, web-safe)
  - ios/LooplayerEngineModule.swift — full 5-track AVFoundation composite (windows, AVAudioMix volumes, opacity + cover-fit video composition, export session); capability full/full
  - android LooplayerEngineModule.kt + LooplayerRenderer.kt — bounded v1: full PCM mixdown (decode per layer, window, volume, AAC encode) + root-video passthrough; capability full/root-only
- utils/export-clips.ts: exportCompositeOnNative now routes engine → manifest staging fallback using the shared manifest builder.
- lib/__tests__/compositionManifest.test.ts (new): 4 tests.
- docs/native-engine-journey.md (new): bounded stages, determinative endpoints, honest verification matrix.
- verified: typecheck clean · jest 22/22 · expo-modules-autolinking resolves the module · swiftc -parse clean (swift 6.1) · web bundle 200.

## output
engine module staged and autolinked; ios full composite source-verified by parser; android v1 source complete (unverified — no android sdk on this box); manifest staging fallback keeps expo go working. next endpoints: ios dev-client render proof, android gradle build proof, android v2 overlay composite, cross-platform parity test.
