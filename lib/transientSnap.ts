/**
 * Pure DSP onset & zero-crossing detector for Layer 1 root takes.
 *
 * When a musician taps Record without a pre-set BPM count-in, there is almost
 * always 15–350ms of finger-leaving-screen dead air before their first struck
 * chord or beatbox kick. If `[0 -> fullDur]` is committed un-trimmed, Beat 1
 * sits late inside the bar and every visual metronome flash lags behind the
 * actual downbeat.
 *
 * `detectFirstTransientOnsetMs` finds the first clean musical attack above the
 * ambient floor (within the first 650ms of the take so intentional rests aren't
 * eaten) and walks backward to the nearest zero-crossing so the loop start is
 * 100% click-free.
 */

export function detectFirstTransientOnsetMs(
  monoSamples: Float32Array,
  sampleRate: number,
  maxSearchMs = 650
): number {
  const len = monoSamples.length;
  if (len < 128 || !(sampleRate > 0)) return 0;

  const win = Math.max(32, Math.round(0.004 * sampleRate)); // 4ms RMS/peak envelope
  const hop = Math.max(16, Math.round(0.001 * sampleRate)); // 1ms hop
  const maxSample = Math.min(len - win, Math.round((maxSearchMs / 1000) * sampleRate));
  if (maxSample <= win) return 0;

  let globalPeak = 0;
  for (let i = 0; i < len; i++) {
    const a = Math.abs(monoSamples[i]);
    if (a > globalPeak) globalPeak = a;
  }
  // Ignore near-silent takes
  if (globalPeak < 0.015) return 0;

  // Estimate initial 12ms ambient floor (if the player was ALREADY playing at sample 0,
  // initialPeak is high and we return 0 immediately!)
  const initSamples = Math.min(len, Math.round(0.008 * sampleRate));
  let initPeak = 0;
  for (let i = 0; i < initSamples; i++) {
    const a = Math.abs(monoSamples[i]);
    if (a > initPeak) initPeak = a;
  }
  const onsetThreshold = Math.max(0.012, globalPeak * 0.14);
  if (initPeak >= onsetThreshold) {
    return 0;
  }

  let hitSample = -1;
  for (let s = 0; s <= maxSample; s += hop) {
    let wPeak = 0;
    for (let i = 0; i < win; i++) {
      const a = Math.abs(monoSamples[s + i]);
      if (a > wPeak) wPeak = a;
    }
    if (wPeak >= onsetThreshold) {
      // Refine sample-by-sample inside [s, s + win]
      const fineThresh = Math.max(0.006, onsetThreshold * 0.45);
      hitSample = s;
      for (let i = 0; i < win; i++) {
        if (Math.abs(monoSamples[s + i]) >= fineThresh) {
          hitSample = s + i;
          break;
        }
      }
      break;
    }
  }

  if (hitSample <= 0) return 0;

  // Walk backward up to 3ms to find the closest zero-crossing so the cut is click-free
  const maxBack = Math.min(hitSample, Math.round(0.003 * sampleRate));
  let zeroIdx = hitSample;
  for (let b = 0; b < maxBack; b++) {
    const idx = hitSample - b;
    const cur = monoSamples[idx];
    const prev = monoSamples[idx - 1];
    if (Math.abs(cur) < 0.0015 || (cur >= 0 && prev <= 0) || (cur <= 0 && prev >= 0)) {
      zeroIdx = idx;
      break;
    }
  }

  return Math.max(0, Math.round(((zeroIdx / sampleRate) * 1000) * 10) / 10);
}
