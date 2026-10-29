# deliberation 20 — seam ownership shipped + d19 regression found

**timestamp:** 2026-10-06 (night) | **working dir:** deliberation clone (looplayer, branch deliberate/mux9v8fd-crep3z)
**scope:** IN_SCOPE clone; original repo untouched

## request
"keep going" — run deliberation 20 (seam ownership). then: brief app explanation + roadmap after this turn.

## deliberation 20 (consult_deepseek, deep thinking, confidence 0.74 → merged to 0.85)
- deepseek recommended: replace the 12ms dip with a 12ms EQUAL-POWER crossfade via dual media-element sources per layer; SEEK_LEAD_MS 150→30.
- cross-exam (deepseek, second send) REJECTED the crossfade on two counts: (1) a live crossfade needs two <video> decoders per layer — ten for five layers; (2) equal-power crossfade is wrong for correlated content: a loop joining its own tail bumps +3dB at the midpoint. equal-gain (or a dip, which produces a notch) is correct there. kept the 40ms lead (30ms too tight for slow decoders), and the better falsifier: FFT the seam of a correlated loop-frequency sine — a dip shows a notch, an equal-power crossfade shows a +3dB bump.
- merged decision: KEEP the 12ms gain-dip (correct shape for correlated content), FIX the real defect it was masking, DOCUMENT the seam in the manifest.

## what shipped in the clone
- components/VideoStack.tsx: SEEK_LEAD_MS 150 → 40. The lead was not just a truncation — every layer ran a constant 150ms AHEAD of the master clock (audio led the click and the ui grid) AND the phrase's last 150ms never played. 40ms ≈ 15 render quanta of scheduling margin; late timers (>20ms) log via [seam] so the lead stays falsifiable on device.
- lib/compositionManifest.ts: seam field per layer { type: gain-dip, durationMs: 12, curve: linear, seekLeadMs: 40 }.
- **regression found and fixed**: deliberation 19's offline renderer scheduled every phrase at startSec = masterDuration — at the very END of the render — so the exported composite carried only its fx tail and NO loop body. placement is now utils/layerSchedule.ts, pure and pinned to startSec = 0, with 3 tests. gates: typecheck clean, jest 31/31 in the clone.

## falsifiers now standing
- 20: FFT the seam of a correlated loop-frequency sine — a seam peak > steady-state rms +1dB means the mask is failing; [seam] timer logs flooding means the 40ms lead is too tight.
- deferred by explicit note: decode-and-loop playback (AudioBufferSourceNode loop=true, no seeks at all) is the deeper answer to the seam and deserves its own deliberation — not a patch.

## output
deliberation 20 shipped (clone, sheet mux9v8fd-crep3z.pdf). original repo untouched. consult budget: 7 used, 3 remaining. queued: 21 native live playback, 22 time axis.