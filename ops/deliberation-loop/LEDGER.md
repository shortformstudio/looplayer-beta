# the deliberation ledger — looplayer

every decision, its candidate, its falsifying evidence still standing, and the
proof tier reached. the conductor reads this first; a fired falsifier returns
its deliberation to the queue.

| # | question | decision | falsifier (standing) | proof |
|---|---|---|---|---|
| 01 | clock truth | monotonic system clock + predictive lookahead | system↔audio drift >10ms in a 5-minute block → audio-thread clock | source + 18/18 jest |
| 02 | quantized overdub landing | predictive early start, post-trim at the stamped boundary | expo-video pop at non-zero offset loops (android sdk 57) | source + 18/18 jest |
| 03 | web audio clock of record | hybrid routing — createMediaElementSource graph, monotonic master stays | fixed uncorrectable graph latency, or 5 sources refused | source (baseLatency logged) |
| 04 | punch-in spin-up | adaptive post-trim only, 130ms lead fixed, true boundary stamp | boundaryoffsetms inaccurate >5ms on native android | source + dev log `[record] boundary offset` |
| 05 | export path | offline determinism — OfflineAudioContext render, live graph fallback | offline video↔audio sync impossible on web | source + 18/18 jest |
| 06 | native mixing parity | accept divergence — web is the performance surface | speaker-damaging pops on ios | decision recorded |
| 07 | waveform fidelity | peak envelope, bucket-max decimation, math-locked grid | 16ms frame drop on a 5-minute peak scan → worker | source + 22/22 jest |
| 08 | native composite export | custom native module (ios full composite, android mixdown v1) | native libs cut without re-encoding keyframes | swiftc -parse + autolink search |
| 09 | monitor path | direct zero-latency — mic never enters the graph | performers reject the dry monitor → worklet effects bus | decision recorded |
| 10 | bpm detection | dropped — human truth, boundaries are the punch-in/out | performers can't close loops without auto-quantize | source |
| 11 | session persistence | schema v2 — OPFS + relative paths + storagePath | safari ios opfs quota <50MB | source + 22/22 jest |
| 12 | finalize shape | dual-context — bundle internal, one file external | native composite render >60s → background queue | source + 22/22 jest |
| 13 | fx architecture | per-layer track fx via standard web audio nodes | 5 convolvers → 150ms browser buffering | source + 22/22 jest |
| 14 | metronome | web lookahead oscillators, native scheduled wav, monitor-only | native bridge jitter >30ms on the click | source |
| 15 | song slots | five isolated slots, halt-and-rehydrate load | opfs rehydrate >3s on average device | source + 22/22 jest |
| 16 | tempo/grid | mathematical re-windowing — beats editable post-lock | grid misalignment makes overdubding impossible | source + 22/22 jest |
| 17 | instrument memory | split device-global (click, monitor) vs slot (fx, tempo, windows) | performers expect default fx on every new slot | source + 22/22 jest |
| 18 | first-take journey | ghost envelope + explicit interaction gate | permission delay → count-in fires before grant | sheet `18-first-take-journey.pdf` |

queued deliberations live in `NEXT.md`; a row lands here only when the decision
ships.

## proof tiers

- **source + jest** — implemented, typechecked, unit-covered
- **source** — implemented, typechecked, behavior unproven at runtime
- **parse** — syntax-verified only (swiftc -parse); runtime proof needs a device build
- **sheet** — rendered explainer sheet exists in `sheets/`