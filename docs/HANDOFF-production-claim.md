# handoff — production claim: where the audit landed and what starts next

**date:** 2026-10-19 · **branch:** `dev/looplayer-2.0` @ `f7ebb1e` · **scope:** IN_SCOPE `/Users/stevenjackson/Documents/DEVELOPMENT/02-mobile/expo/looplayer`
(relocated from `~/Documents/DEVELOPMENT/CURRENT/looplayer` per `RELOCATION_MAP.md`)

this file is the working handoff for the production-claim audit and the native audio-clock work. the full forensic report is `docs/AUDIT_IMPLEMENTED_VS_BANDAID.md` — read that first; this document carries the state, the wiring findings, and the start of the native engine fix.

---

## 1. state at interruption

| item | state |
|------|-------|
| audit report | `docs/AUDIT_IMPLEMENTED_VS_BANDAID.md` — written, 159 lines, anchored to file:line evidence |
| this handoff | written this session |
| git tree | 85 dirty entries on `dev/looplayer-2.0` @ `f7ebb1e` — **resolved: working tree clean at `15461f7`, three commits below** |
| verification baseline (this session) | `tsc -p tsconfig.json --noEmit` exit 0 · `jest` 28/28 (2 suites, 5.6 s) |

**audit headline:** the web product is real (audio-clock-locked buffer mix, 28 unit tests, M00–M13 green on Chromium). the native product is a JS-timer-chased playback scaffold plus 587 lines of native render engine that **cannot compile in any build this repo can produce**.

---

## 2. native module wiring — inspection results (2026-10-19)

### 2.1 what exists

```
modules/looplayer-engine/
  expo-module.config.json            platforms: ios + android, module classes wired
  package.json                       name "looplayer-engine", main index.ts
  index.ts                           JS face — renderCompositionNative() only
  ios/LooplayerEngine.podspec        name LooplayerEngine, deps ExpoModulesCore, ios 15.1
  ios/LooplayerEngineModule.swift    195 lines — getCapabilities + renderComposition (AVFoundation composite)
  android/build.gradle               expo-modules-core gradle plugin applied, minSdk 24 / target 35
  android/.../LooplayerEngineModule.kt   30 lines — getCapabilities + renderComposition
  android/.../LooplayerRenderer.kt   315 lines — PCM mixdown + root-video passthrough
```

### 2.2 autolinking: resolves today, and only today

`npx expo-modules-autolinking resolve` returns:

```
packageName:  looplayer-engine
podName:      LooplayerEngine
podspecDir:   …/looplayer/modules/looplayer-engine/ios
modules:      [{ class: 'LooplayerEngineModule' }]
```

the resolution succeeds because the files are on disk. it is machine-local:

- `.gitignore:13` `ios/` and `.gitignore:14` `android/` are **bare patterns (no leading `/`)**, so they match `modules/looplayer-engine/ios/**` and `modules/looplayer-engine/android/**` at any depth. `git ls-files` therefore tracked **0** native sources. *(both patterns are now rooted — `/ios/` + `/android/` — and the 9 files are committed; see §4 phase A.)*
- a fresh clone loses the Swift, the Kotlin, the podspec, and the gradle file — the module degrades to three JSON/TS config files that autolinking cannot satisfy.
- **no `ios/` or `android/` directory exists at the repo root**: `ls ios android` → both missing. prebuild has never been committed or scripted.

### 2.3 config plugins (Expo SDK 57)

`app.json` plugins: `expo-router`, `expo-camera` (camera + mic permission strings, `recordAudioAndroid: true`), `expo-video`, `expo-audio`.

- all four are stock plugins — **none of them is a config plugin for `looplayer-engine`**, and the module needs none: expo autolinking picks up `expo-module.config.json` automatically during prebuild.
- `sdkVersion` field: absent (expo infers `~57.0.19` from `package.json`).
- missing from the plugin/config surface: nothing native is *blocked* by config. the blockers are build-path and gitignore, both below.

### 2.4 build path: absent — *(built, §4 phase A)*

| requirement | state |
|---|---|
| `expo-dev-client` dependency | **missing** from `package.json` and from `node_modules` |
| `prebuild` script | **missing** — scripts are only `start`, `start:tunnel`, `build` (web export), `typecheck`, `test` |
| `eas.json` | **missing** |
| Expo Go | the only runnable target → cannot load a custom native module |

consequence: `LooplayerEngineModule` has never executed. `utils/export-clips.ts:547` imports it, and on any build reachable from this repo it returns `null` → the export degrades to a JSON manifest staging (audit §1 row 8).

**one more gap:** `modules/looplayer-engine/index.ts:6` points at `utils/nativeEngine.ts` as the fallback wrapper — that file does not exist. `export-clips.ts` imports the module directly.

---

## 3. why loops drift on device (audit §3, one screen)

native sync, per layer, every loop:

```
setTimeout(boundary − 150ms − nowMs())  →  bridge seek  →  ±0.5% rate bend  →  12ms gain dip
```

1. `setTimeout` jitter is produced by the very contention (5 layers × reanimated × renders) it tries to correct.
2. seek + play latency across the bridge is unbounded and absorbed nowhere.
3. phase is sampled **once per loop boundary**, corrected within ±6 ms × 0.2 (`LoopClockProvider.tsx:69-75`).
4. the root layer's media clock steers the master (`nudgePhase`), so one clock's error becomes the ensemble's.
5. native click: `async import → createAudioPlayer → seekTo(0) → play()` inside `setTimeout(remaining − 8)` — three variable latencies compensated by one constant.
6. the 100 ms `setInterval` tick (`LoopClockProvider.tsx:44-49`) is the UI notifier, and in the native path it is also the scheduling substrate.

web never touches any of it: `utils/webMixEngine.ts` schedules all five buffers on `AudioContext.currentTime` at `ctx.currentTime + 0.03`.

---

## 4. the fix being started: audio-clock scheduling in `looplayer-engine`

**goal:** loop scheduling reads the native audio hardware clock; `setInterval` shrinks to a UI notifier and nothing else.

### phase A — build path (prerequisite) — **done, verified**

1. `.gitignore:13-14` → `/ios/` + `/android/` so only the repo-root prebuild output is ignored; `git add -n modules` now lists **9** files (Swift, Kotlin, gradle, podspec, manifest, config, TS).
2. `expo-dev-client ~57.0.20` added; scripts `prebuild` (`expo prebuild`) and `run:ios`; `eas.json` with `development` / `preview` / `production`.
3. `expo prebuild --platform ios` generated `ios/` (bundle id `com.healthspin.looplayer`), `pod install` completed: **118 dependencies**, and `Podfile.lock` carries `LooplayerEngine (from ../modules/looplayer-engine/ios)`.
4. **wiring bug found and fixed during that install:** the podspec lived *inside* `ios/` while declaring `s.source_files = 'ios/**/*.{h,m,swift}'`, which resolves to a nonexistent `ios/ios/` tree — the pod target was linked but compiled **zero** Swift files. now `'**/*.{h,m,swift}'`, and `Pods.xcodeproj/project.pbxproj` references `LooplayerEngineModule.swift`.
5. environment limit: this machine has CommandLineTools only (`xcodebuild` unselected) and no JVM, so **no compile, no device run** — linking is proven at the Xcode-project level, not at the binary level.

### phase B — the clock — **implemented, js-verified, device-unverified**

new definitions on `LooplayerEngine` (both platforms):

| api | meaning |
|---|---|
| `audioNowMs()` (sync) | monotonic milliseconds — `mach_absolute_time` via `mach_timebase_info` on iOS, `System.nanoTime()` on Android. the same clock family `AVAudioTime.hostTime` and `AudioTimestamp.nanoTime` report from. |
| `startTimeline(md, epoch, lead)` | native anchors a musical timeline in that domain and arms a repeating warning at `boundary − lead` |
| `syncTimeline(md, epoch)` | re-anchor after a seek, pause, or epoch nudge |
| `stopTimeline()` | teardown |
| `onLoopBoundary` event | `{ intendedAtMs, firedAtMs, latenessMs, boundaryMs, positionMs }` — the intended fire time travels with the event, so the receiver measures its own delivery lateness instead of guessing it |

JS side: `lib/nativeClock.ts` resolves the module once (frozen for the session), converts between the js domain and the host domain through a single anchor taken on the first successful read (`offset = performance.now() − audioNowMs()`), and exposes `clockNowMs()` / `startNativeTimeline` / `syncNativeTimeline` / `stopNativeTimeline` / `subscribeLoopBoundaries`. `LoopClockProvider.nowMs()` reads it; `setEpoch`, `nudgePhase`, and `setMasterDuration` push the new anchor into the native timeline; a boundary warning pushes one extra position update into the render stream. the epoch, pause, modulo-phase, and PLL math are unchanged — the JS `setInterval(…, 100)` is now a UI notifier and nothing else.

**fallback contract:** no module (Expo Go / web) → `performance.now()`, byte-identical behaviour to today. a failed native read disables the native path permanently for the session with a single warning, and because of the anchor the fallback lands on the same domain — no phase jump. covered by `lib/__tests__/nativeClock.test.ts`.

### phase C — the mixer (device-verified, next session)

`AVAudioEngine` (iOS) / `AudioTrack`-per-voice mixing sink (Android), 5 voices scheduled against one hardware start time in the sample domain. `VideoStack.tsx` boundary seeks become *consumers* of native boundary events instead of `setTimeout` producers; video elements stay muted picture heads exactly as on web (`VideoStack.tsx:488`).

### phase D — honesty gates

- arm or delete the error watcher (`~/.config/opencode/looplayer-errors/` — three 0-byte files); the `>30 ms` and `±0.5 %` falsifier comments become logged measurements.
- replace the fabricated audio assertions in `e2e/observation.helper.ts:148-161` (`blobSize: 1024`, `waveformPoints: … || 80`, `isSilence: true`) with decoded-blob measurements.
- playwright stays the web lane; a Maestro/Detox lane covers the dev client.

---

## 5. honest scoreboard after this session

| surface | status |
|---|---|
| audit report + handoff | **done**, both in `docs/` |
| native module wiring | **inspected, fixed, documented** — autolinking resolved, podspec source bug fixed, pod links the Swift source |
| native sources in git | **done** — 9 files trackable and committed |
| native build path | **done** — dev-client + prebuild + eas.json; linking proven to `project.pbxproj` |
| audio-clock API | **implemented on both platforms + wired through `LoopClockProvider`** |
| device verification | **not started** — no claim is made about on-device behaviour anywhere in this handoff |

### verification record (2026-10-19)

| check | result |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `npx jest` | **33/33** — 3 suites (loopMachine, compositionManifest, nativeClock) |
| `swiftc -parse modules/looplayer-engine/ios/LooplayerEngineModule.swift` | exit 0 (syntax only — no type check without a build) |
| Kotlin `LooplayerEngineModule.kt` | **not compiled** — this machine has no JVM; unverified |
| `npx expo export --platform web` | exit 0, 4 web bundles |
| `expo prebuild --platform ios` + `pod install` | 118 dependencies, `LooplayerEngine` in `Podfile.lock`, `LooplayerEngineModule.swift` in `Pods.xcodeproj` |
| playwright `mobile-iPhone14` · `e2e/looplayer.spec.ts` | **11/11** |
| playwright `mobile-iPhone14` · `e2e/looplayer.journey.spec.ts` | **1/1** (full M00 → M13 with observation schema) |
| playwright `mobile-Pixel7` · `e2e/looplayer.spec.ts` | 9/11 — M10 and M14 failed under sequential load, **both pass on isolated rerun** (flake, recorded as flake) |
| secrets scan over the staged tree | no key material; `ops/deliberation-loop/.env` gitignored, only `.env.example` present |

### what phase C must still prove on a device

1. `expo run:ios` (needs full Xcode — this machine has CommandLineTools only) builds `LooplayerEngine` and `requireNativeModule("LooplayerEngine")` resolves inside the dev client.
2. `audioNowMs()` ticks at a rate within ppm of `performance.now()`, and `onLoopBoundary` reports `latenessMs` below the `>30 ms` falsifier threshold — the watcher at `~/.config/opencode/looplayer-errors/` must be armed first.
3. only then may `VideoStack.tsx` consume `subscribeLoopBoundaries()` in place of its `setTimeout(SEEK_LEAD_MS)` chain, and only after that may the chase path be retired.
