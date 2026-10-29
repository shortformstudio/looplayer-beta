# looplayer — implemented vs bandaid: a forensic audit

**date:** 2026-10-18 · **branch:** `dev/looplayer-2.0` @ `f7ebb1e` · **scope:** IN_SCOPE `/Users/stevenjackson/Documents/DEVELOPMENT/CURRENT/looplayer`

audit of the claim carried by commit `d22819b` — *"complete Expo SDK 57 migration (expo-video + expo-audio) with 5-track DAW engine, state machine v2, and hardened web recorder"* — against the bytes on disk. every verdict below is anchored to a file:line or a command result.

**evidence base:** 93 tracked files · 78 dirty entries (52 M, 4 D, 22 ??) · `tsc --noEmit` exit 0 · `jest` 28/28 (2 suites, 60s) · playwright M00–M13 all `match: true` (2026-10-11, both Chromium projects) · `expo-modules-autolinking search` resolves `looplayer-engine` locally · `git ls-files` returns **zero** native sources · error watcher holds three 0-byte files.

---

## 1. claimed features vs true status

| # | claim | verdict | evidence |
|---|-------|---------|----------|
| 1 | Expo SDK 57 migration (expo-video + expo-audio) | **implemented** | deps exact (`expo-video ~57.0.3`, `expo-audio ~57.0.4`, RN 0.86.3, react 19.2.3); typecheck clean |
| 2 | State machine v2 | **implemented** | `lib/loopMachine.ts` — 710-line pure reducer, guard table, typed intents, effect list, unit-tested (28/28) |
| 3 | 5-track DAW engine (web) | **implemented** | `utils/webMixEngine.ts` + `utils/webAudioGraph.ts` — one AudioContext, one AudioBufferSourceNode per layer, `loopStart/loopEnd` phrase windows, joined at `ctx.currentTime + 0.03` (`webMixEngine.ts:193`). relative phase is locked by construction. always active on web (`VideoStack.tsx:488` `engineAudio={onWeb}`) |
| 4 | 5-track DAW engine (native live playback) | **bandaid** | `components/VideoStack.tsx` — 5 independent expo-video players chased by per-layer `setTimeout` boundary seeks (`SEEK_LEAD_MS = 150`, `:15-16`), drift corrected by ±0.5 % `playbackRate` bending (`:275-300`), 12 ms gain-dip seam masking (`:292`), hard re-anchor every 30 loops (`:16`). all scheduling lives in the JS timer domain |
| 5 | master clock | **mixed** | `context/LoopClockProvider.tsx` — monotonic `nowMs()` + epoch + modulo phase is the right model (Ableton Link precedent); the UI tick is `setInterval(…, 100)` (`:44-49`) and drift is sampled **once per loop boundary**, not continuously. PLL correction capped at ±6 ms × 0.2 weight (`:69-75`) |
| 6 | native click / metronome | **bandaid** | `utils/clickTrack.ts:128-156` — `setTimeout(remainingMs - 8)` then async import → `createAudioPlayer` → `seekTo(0)` → `play()`. the `-8 ms` constant presumes fixed bridge latency. the web path is the opposite: 25 ms scheduler with 120 ms lookahead on the audio clock (`:42-55`) — genuinely correct |
| 7 | native 5-track render engine (`modules/looplayer-engine`) | **ghost at runtime · half-ghost in git** | 540 lines of real, good Swift/Kotlin (iOS: full AVMutableComposition composite; Android: PCM mixdown + root-video passthrough). but `.gitignore:13-14` bare `ios/` + `android/` swallow **every native source file** — a fresh clone loses the engine entirely. no `ios/`/`android/` dirs at root, no prebuild script, no `eas.json`, no `expo-dev-client` dependency: there is no build path on which the module can ever compile |
| 8 | composite export on native | **staged ghost** | `utils/export-clips.ts:547-580` — engine absent → the "composite" is a JSON manifest handed to the user (`mimeType: "application/json"`); `ExportPanel.tsx:185-198` guards the dead-end share. the mp4 exists only in a build that does not exist |
| 9 | hardened web recorder | **implemented** | `utils/web-recording.ts` + duration probing (`useRecording.ts:16-44`) — real fixes, unit of the web surface |
| 10 | E2E verification (M00–M13 green) | **real on web · fabricated on audio** | both playwright projects are Chromium with mobile UAs — the native bridge is never touched. `e2e/observation.helper.ts:148-161` fabricates the audio observation: `hasAudioTrack = !!navigator.mediaDevices` (API existence), `blobSize` hardcoded `1024`, `waveformPoints` defaults to `80`, `isSilence` hardcoded `true` |
| 11 | error watcher / falsifier gates | **unarmed** | `~/.config/opencode/looplayer-errors/` — `inbox.jsonl`, `seen.ids`, `watch.log` all 0 bytes since 2026-10-10. `utils/deviceErrorTrap.ts` forwards `[device-error]` in dev, but nothing has ever collected. every "falsifying evidence (>30 ms abandons native clicks)" comment in the tree is an untested promise |

**net:** the web product is real. the native product is a timer-chased sketch with a render engine that cannot exist in any build the repo can produce.

---

## 2. architectural bottlenecks

### 2.1 three engines, one clock — two of them pretend

the codebase runs three playback engines simultaneously:

1. **web buffer mix** — audio-clock-locked, sample-accurate, production-grade (`webMixEngine.ts`). video elements are muted picture heads.
2. **native media chase** — independent expo-video players, boundary `setTimeout` seeks, rate bending (`VideoStack.tsx:240-300`).
3. **native offline renderer** — 540 lines that never execute.

only (1) deserves the word "engine". (2) is a drift-correction scaffold that history already flagged: *"device verification pending — web cannot reproduce os category flips or native seek drops"* (2026-10-09_1330).

### 2.2 the JS timer domain is the native audio clock — and it lies

native sync path, in order, every loop, per layer:

```
setTimeout(delay = boundary − 150ms − nowMs())        // VideoStack.tsx:251
  → p.currentTime = startTrim / 1000                  // bridge round-trip, latency unbounded
  → playbackRate = 1 ± 0.005 correction               // from a once-per-loop phase sample
  → dipLayer(12ms)                                    // mask the re-attack click
```

failure mechanics:

- **setTimeout jitter under load** (5 layers × timers × reanimated × react renders) lands seeks late by an unmeasured amount; the 150 ms lead is a constant guess.
- **seek + play latency is unbounded** across the bridge and the OS media pipeline; it is absorbed nowhere.
- **drift is observed once per loop at the boundary** (`RESYNC_EVERY_N_LOOPS = 30` re-anchor) — the history file for clock-truth says it plainly: *"web can't read audio context time through expo-video, so drift is observed once per loop at the boundary sample."*
- **±0.5 % rate bend cannot converge** on a media clock that is off by more than 0.5 % — those layers only ever get seek-anchored, audibly, every boundary.
- **the root layer steers the master** (`nudgePhase(err)`, `VideoStack.tsx:283-285`): a jittery root media clock drags the whole musical timeline with it.
- **the native click** adds `async import + player create + seekTo + play` inside a `setTimeout(remaining − 8 ms)` — three sources of variable latency compensated by one constant.

the web engine disproves the architecture: when audio is scheduled on the audio clock, none of this machinery is needed.

### 2.3 gitignore eats the native engine

```
.gitignore:13  ios/          → ignores modules/looplayer-engine/ios/**  (Swift + podspec)
.gitignore:14  android/      → ignores modules/looplayer-engine/android/** (Kotlin + gradle)
```

bare patterns without a leading `/` match at any depth. `git check-ignore -v` confirms all 6 native files ignored; `git ls-files` confirms 0 native sources tracked of 93 files. `expo-modules-autolinking search` resolves the module **on this machine only because the files exist on disk**. clone the repo anywhere else and the "engine" is three config files.

### 2.4 no native build path exists

`package.json` scripts: `expo start` (Expo Go), `expo export --platform web`. no `prebuild`, no `expo-dev-client` dependency, no `eas.json`, no CI build. the engine's own journey doc (`docs/native-engine-journey.md`) is honest — *"runtime verification pending a device/dev-client build"* — but the commit message and handoffs shipped the claim as done. expo-audio recording is likewise Expo-Go-blocked for the composite path (*"native audio-only still engine-blocked (Expo Go)"*, 2026-10-09_1600).

### 2.5 state duplication in the provider

`context/LoopStateProvider.tsx` (1003 lines) holds the machine's state **twice**: `loops/phase/pendingLoop/masterDuration/editingLoop` each exist as `useState` (lines 188-199) **and** as a mirrored `useRef` (lines 206-216) plus dispatch refs (`:348`). the reducer is pure and correct; the provider re-implements a mutable shadow copy to dodge stale closures. the "single source of truth" property is structural on paper and duplicated in memory.

### 2.6 verification theatre

- playwright asserts the web choreography only; audio fields in the observation are constants (`observation.helper.ts:155`: `blobSize: hasBlob ? 1024 : null`, `waveformPoints: wave || 80`, `isSilence: true`).
- the 2026-10-09 performance audit (read-only, suspended for EXECUTE) found 19 duplicate modules (~505 lines), 13 dead-code items, 10 intervals / 23 timeouts, and 3 hazards — of which the native click-player leak was fixed and the rest remain open.
- the error watcher that every falsifier comment depends on has collected nothing.

---

## 3. failure-mode isolation: why loops drift and seams click on device

ordered by contribution:

1. **boundary seeks are JS-timed** — `setTimeout` + bridge seek latency, per layer, per loop. audible seam is the default; the 12 ms dip masks the click, which is proof the click happens.
2. **audio session is global mutable state** — the 2026-10-09_1330 round found mode flips under freshly kicked players (child effects outrunning the parent's `setAudioModeAsync`); fixed by sequencing, class of bug remains: camera recording, players, and monitor routing all race one OS resource.
3. **phase sampled once per loop, corrected at ±0.5 %** — slow to see, bounded to correct, hard-seeks when the bound is exceeded.
4. **root-layer master steering** — one media clock's error becomes the ensemble's clock error.
5. **five parallel timer chains** — the contention that causes the jitter is produced by the mechanism that tries to correct it.
6. **native click latency is unmeasured** — the `-8 ms` fudge and the `>30 ms abandons` gate were never armed because the watcher is empty.

web is spared all six because audio never leaves the AudioContext.

---

## 4. remediation plan to production grade

### phase 0 — stop the bleeding (≈ half a day, no behavior change)

1. **un-ignore the engine:** change `.gitignore:13-14` to `/ios/` + `/android/`, commit `modules/looplayer-engine/**` in full (Swift, Kotlin, gradle, podspec). verify with `git check-ignore` + `git ls-files modules`.
2. **create the build path:** add `expo-dev-client`, an `expo prebuild` script, and `eas.json` with `development` + `preview` profiles. Expo Go stays the web/demo surface; the dev client becomes the native target. update `docs/native-engine-journey.md` endpoints to reference it.
3. **arm or delete the error watcher:** point `deviceErrorTrap` at a sink that a dev-client build can reach; run `watch.sh` during device sessions; every `>30 ms` / `±0.5 %` falsifier comment becomes a logged measurement. a 0-byte log is worse than no log.

### phase 1 — one playback architecture on every platform (1–2 weeks, the real fix)

4. **move native live audio into the custom module** — mirror the proven web design on device:
   - iOS: `AVAudioEngine` + scheduled file nodes (or PCM buffers) with 5 mixable voices;
   - Android: `AudioTrack`/`AudioTrack`-per-voice into a mixing sink, or `MediaCodec` decode → float mix (the mixer half already exists in `LooplayerRenderer.kt`);
   - schedule each voice against **one hardware master start time** in the sample domain — phrase windows and volumes come from the same `compositionManifest` the offline renderer already consumes.
5. **capture takes with audio separated** — record the mic track (expo-audio `useAudioRecorder`) alongside the camera video, decode once at commit (the PCM pipeline exists in the Android renderer + `utils/wav.ts`), hand the mixer PCM. video elements become muted picture heads exactly as on web (`VideoStack.tsx:131-136` already implements this mode behind `engineAudio`).
6. **retire the chase on native** — delete the boundary-seek / rate-bend / dipLayer path behind a capability flag once the mixer is verified; keep it only as the Expo Go fallback.
7. **keep the offline renderer as the export path** — iOS full composite and Android root-passthrough ship behind the capability flags they already report; android overlay composite is the flagged v2.

### phase 2 — clock unification

8. **one `Clock` interface, two implementations:** `WebAudioClock` (ctx.currentTime — the graph already exists) and `NativeClock` (`mach_absolute_time` / `System.nanoTime` exposed by the module, sampled from the audio thread). the 100 ms `setInterval` tick (`LoopClockProvider.tsx:44`) remains a UI notifier only — audio paths read the clock on demand.
9. **make the PLL real:** sample audio-vs-master error every 100–250 ms from the native clock (not once per loop), fold with measured gains; publish the error histogram to the watcher so `nudgePhase`'s caps are data-derived.

### phase 3 — verification that tells the truth

10. **fix the fabricated audio assertions** — `observation.helper.ts:148-161`: decode the actual blob (`decodeAudioData(...).duration`), compute waveform points from real peak data, probe exported artifacts for size + duration. silence checks by offline analysis, a constant is a passing test that proves nothing.
11. **add a device lane** — Maestro or Detox specs against the dev client covering M00–M13 native equivalents; playwright stays the web lane. the two lanes are compared, the gap is the bridge.
12. **instrument drift as a first-class metric** — log media-vs-master error per layer per loop to the watcher; set the existing falsifier thresholds (`>30 ms`, `±0.5 %`) from the histogram.

### phase 4 — export parity

13. **CI dev-client builds** (eas build preview, both platforms) so the engine compiles on every push; run the journey doc's parity test: one manifest → ios/android/web artifacts, windows aligned within one frame.
14. **surface capability honestly in the UI** — `getCapabilities()` already reports `videoComposite: full | root-only | none`; show it in the export sheet instead of discovering a root-only video after the fact.

### phase 5 — debt retirement (execute the suspended 2026-10-09 perf audit)

15. collapse the 19 duplicate modules (~505 lines) and 13 dead-code items;
16. replace the provider's shadow state with one store (useReducer-hosted machine state or zustand) so `LoopStateProvider` stops mirroring;
17. MMKV for session persistence; OPFS blob lifecycle (the audit's "never deleted" hazard);
18. trim the 10 intervals / 23 timeouts inventory against the new clock (most boundary timers die with phase 1).

---

## 5. the honest scoreboard

| surface | status | bar to "production" |
|---------|--------|---------------------|
| web playback | production-grade engine | phase 3 truth-telling + phase 5 cleanup |
| web export | works (wav + composite + manifest) | artifact probing in e2e |
| native playback | timer-chased bandaid | phase 1 mixer + phase 2 clock |
| native export | ghost (JSON staging) | phase 0 build path + phase 4 CI |
| state machine | genuine, tested | phase 5 store consolidation |
| verification | green on web, fabricated on audio, empty on device | phase 3, entirely |

the shortest path to a production claim is narrow and concrete: **un-ignore the module, give the repo a native build, put audio on a native audio clock the way the web engine already puts it on the audio clock, and make the tests measure bytes instead of constants.** everything else in the tree is either done or scheduled debt.
