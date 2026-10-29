# deliberation 21 — native live playback: documented asymmetry + two latent bugs caught

**timestamp:** 2026-10-06 (late) | **working dir:** deliberation clone (looplayer, branch deliberate/muxanaa5-i3fj4h)
**scope:** IN_SCOPE clone; original untouched

## request
"keep going lets go this" — run deliberation 21 (does native ever own live playback?).

## deliberation 21 (consult_deepseek, deep thinking, confidence 0.78)
- decision: status quo as a DOCUMENTED, REVERSIBLE asymmetry — native stays export-and-share — plus a forward-compatible PlaybackContract in the manifest (master length, layer order, seam shape, latency budget) so the decision can be reversed by measurement, not re-argued.
- three structural blockers named: (1) native end-to-end latency on target devices is UNMEASURED and commodity-android realtime audio needs custom scheduling; (2) expo-video exposes no clock injection (currentTime/playbackRate only) and the fallback — speed-shifting video — would degrade the visual loop, which is the product; (3) AVAudioEngine has no convolver, so fx cannot be ported without a custom render block, and Oboe-class low latency needs NDK wiring the managed workflow does not expose.
- falsifier: target-device measurements under 20ms end-to-end reopen it.
- open human question: fund a bounded device-latency spike before treating the asymmetry as permanent?

## shipped in the clone
- lib/compositionManifest.ts: PlaybackContract added and emitted (latencyBudgetMs: null — honestly unmeasured)
- utils/webAudioGraph.ts: header records deliberation 21 with the blockers and the falsifier
- gates: typecheck clean, jest 31/31, committed, sheet muxanaa5-i3fj4h.pdf

## two latent bugs caught by the loop's own machinery (worth noting)
1. **stale-read in the consult lane**: settleLoop treated "the last message is stable and the page idle" as a completed answer with no check that a NEW message appeared after the send. A silently-failed send (consent banner / dead composer) returned the PREVIOUS answer as if fresh — it nearly fed deliberation 21 a recycled response. fixed with a pre-send baseline fingerprint; settleLoop now returns status send_failed (never 'complete') when nothing new appears.
2. **the clone sync clobbered uncommitted work**: deliberate_record rsync'd the original into the clone with --delete, which wiped the d20 work (layerSchedule.ts, the regression test, the 40ms seek lead reverted to 150). restored from the d20 commit and hardened: the sync now uses --ignore-existing so it never overwrites what the clone already holds; the original's working tree is input, the clone's is output. verified with a sentinel.

## output
deliberation 21 shipped in the clone. consult budget: 10/10 spent (reset needed before 22). queue: 22 — the time axis in the data model. one human question outstanding: fund the device-latency spike?