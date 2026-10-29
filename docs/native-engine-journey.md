# the native engine — a bounded journey with determinative endpoints

the custom native module `looplayer-engine` renders the composition on device:
a fully capable 5-track render engine — every layer's phrase window, volume,
and opacity composited offline. this document is the boundary of the journey:
what exists, what proves each stage done, and where the road ends next.

## the contract (stage 1 — done)

`lib/compositionManifest.ts` — one deterministic shape, three renderers.

- `buildCompositionManifest(loops, masterDuration)` produces the argument set:
  layer order, post-trim windows (deliberation 04), volume (mute folded),
  opacity, master duration.
- `validateCompositionManifest` is the structural gate the engine trusts.
- endpoint: jest green (4 tests) + typecheck clean.

## the engine module (stage 2 — done)

`modules/looplayer-engine/` — a local expo module, autolinked from `modules/`.

- `expo-module.config.json` names the ios + android module classes.
- `index.ts` lazily requires the native module — the web bundle never
  touches the bridge.
- endpoint: `npx expo-modules-autolinking search` resolves it.

## ios — full composite (stage 3 — done, source-verified)

`ios/LooplayerEngineModule.swift` — avfoundation 5-track renderer.

- every layer's window inserted into an `AVMutableComposition`
- per-track volume via `AVAudioMix`, opacity + cover-fit transform via
  `AVMutableVideoComposition`
- `AVAssetExportSession` → mp4
- capability: `{ audioMix: full, videoComposite: full }`
- endpoint: `swiftc -parse` clean under swift 6.1.
  runtime verification pending a device/dev-client build (see matrix).

## android — bounded v1 (stage 4 — done, source only)

`android/…/LooplayerRenderer.kt` — framework-only engine (no external deps).

- full audio mixdown: every layer's window decoded to pcm, mixed at volume,
  aac-encoded
- root-layer video passthrough with corrected timestamps
- capability: `{ audioMix: full, videoComposite: root-only }` — overlay
  compositing is the flagged v2 endpoint
- endpoint: source complete. no android sdk on this box — runtime
  verification pending (see matrix).

## the wiring (stage 5 — done)

`utils/export-clips.ts` `exportCompositeOnNative`:

1. engine present → manifest → rendered mp4
2. engine absent (expo go) → same manifest staged to disk with the layers

one argument set, one fallback, no behavior fork in the ui.

## verification matrix (honest accounting)

| stage | proof available here | proof pending |
|---|---|---|
| manifest contract | jest 22/22 · typecheck | — |
| module autolinking | expo-modules-autolinking search | — |
| ios swift | swiftc -parse clean | device build + one composite render |
| android kotlin | source review | gradle build + one composite render |
| web | metro bundle 200 · offlineaudiocontext path | — |

## determinative endpoints (what "done" means next)

1. **ios dev-client render** — one manifest → one mp4 on a simulator;
   endpoint: file plays, windows audibly correct, opacity visible.
2. **android gradle build** — the module compiles under the prebuild;
   endpoint: mixdown mp4 with root video plays.
3. **android v2 overlay composite** — opengl/compositor replaces root-only;
   endpoint: capability flag flips to `videoComposite: full`.
4. **engine parity test** — same manifest rendered on ios, android, web;
   endpoint: aligned windows within one frame of each other.

until an endpoint's proof is checked, the engine stays behind the staging
fallback — the app degrades to the manifest, never to silence.
