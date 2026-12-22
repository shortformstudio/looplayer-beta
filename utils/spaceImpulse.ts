/**
 * Seeded Space Impulse, Loop-Aware Tail Folding & Export Repeat Math
 * (Deliberation 19 — `render_fx_faithfully_seeded` + Social Loop Multiplier).
 *
 * Pure, AudioContext-agnostic DSP math so live playback (`webAudioGraph.ts`)
 * and deterministic offline export (`export-clips.ts`) share the exact same
 * seeded impulse response, FX parameter clamping, tail estimation, and
 * seamless circular tail-folding / N-cycle social tiling.
 */

import type { LayerFx } from "@/lib/loopTypes";

/** Fixed canonical seed for Looplayer's room space so live and offline renders match bit-for-bit. */
export const LOOPLAYER_SPACE_SEED = 0x4d4f4f4e; // "MOON"
export const LOOPLAYER_SPACE_SECONDS = 2.2;

export type ExportLoopRepeat = 1 | 4 | 8;
export const EXPORT_LOOP_REPEATS: readonly ExportLoopRepeat[] = [1, 4, 8] as const;

export function sanitizeLoopRepeat(repeat: number | undefined | null): ExportLoopRepeat {
  if (repeat === 4) return 4;
  if (repeat === 8) return 8;
  return 1;
}

/**
 * Mulberry32 — fast, deterministic 32-bit PRNG returning uniform floats in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate deterministic stereo exponential-decay impulse channels without needing an AudioContext.
 * Channel 0 and Channel 1 draw sequentially from the seeded PRNG (matching the live loop order),
 * producing a wide, identical stereo space across every render.
 */
export function generateSeededSpaceChannels(
  sampleRate: number,
  seconds = LOOPLAYER_SPACE_SECONDS,
  seed = LOOPLAYER_SPACE_SEED
): [Float32Array, Float32Array] {
  const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
  const sec = Number.isFinite(seconds) && seconds > 0 ? seconds : LOOPLAYER_SPACE_SECONDS;
  const len = Math.max(1, Math.floor(sec * sr));
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  const rand = mulberry32(seed);

  for (let i = 0; i < len; i++) {
    const env = Math.pow(1 - i / len, 2.4);
    left[i] = (rand() * 2 - 1) * env;
  }
  for (let i = 0; i < len; i++) {
    const env = Math.pow(1 - i / len, 2.4);
    right[i] = (rand() * 2 - 1) * env;
  }
  return [left, right];
}

/**
 * Build an AudioBuffer on any BaseAudioContext (live `AudioContext` or `OfflineAudioContext`)
 * populated with the deterministic seeded stereo room impulse.
 */
export function buildSeededSpaceImpulse(
  ctx: BaseAudioContext,
  seconds = LOOPLAYER_SPACE_SECONDS,
  seed = LOOPLAYER_SPACE_SEED
): AudioBuffer {
  const [left, right] = generateSeededSpaceChannels(ctx.sampleRate, seconds, seed);
  const buffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
  buffer.getChannelData(0).set(left);
  buffer.getChannelData(1).set(right);
  return buffer;
}

/** Normalized FX parameter bundle shared identically between live and offline Web Audio graphs. */
export interface NormalizedLayerFx {
  active: boolean;
  wantSpace: boolean;
  wantEcho: boolean;
  filterHz: number;
  delaySec: number;
  delayMs: number;
  feedback: number;
  mix: number;
}

export function normalizeLayerFx(fx: LayerFx | null | undefined): NormalizedLayerFx {
  if (!fx || fx.preset === "dry") {
    return {
      active: false,
      wantSpace: false,
      wantEcho: false,
      filterHz: 20000,
      delaySec: 0.26,
      delayMs: 260,
      feedback: 0,
      mix: 0,
    };
  }
  const wantSpace = fx.preset === "space" || fx.preset === "space+echo";
  const wantEcho = fx.preset === "echo" || fx.preset === "space+echo";
  const filterHz = Math.max(80, Math.min(20000, Number.isFinite(fx.filterHz) ? (fx.filterHz as number) : 3200));
  const delayMs = Math.max(10, Math.min(1950, Number.isFinite(fx.delayMs) ? (fx.delayMs as number) : 260));
  const feedback = Math.max(0, Math.min(0.9, Number.isFinite(fx.feedback) ? (fx.feedback as number) : 0.42));
  const mix = Math.max(0, Math.min(1, Number.isFinite(fx.mix) ? (fx.mix as number) : 0.45));
  return {
    active: true,
    wantSpace,
    wantEcho,
    filterHz,
    delaySec: delayMs / 1000,
    delayMs,
    feedback,
    mix,
  };
}

/**
 * Estimate the -60 dB decay tail duration (ms) for a layer's FX chain so the
 * offline render allocates enough post-loop headroom to capture the full reverb
 * and feedback-echo decay before folding it back into the loop head.
 *
 * - Space convolver impulse is `LOOPLAYER_SPACE_SECONDS` (2,200 ms).
 * - Echo feedback `fb` decays by `fb^k` per tap of `delayMs`:
 *   reaches -60 dB (`1e-3`) after `k = ceil(ln(1e-3) / ln(fb))` taps.
 * - Capped at 12,000 ms so extreme `fb = 0.9, delay = 1950 ms` settings stay bounded.
 */
export function computeLayerTailMs(
  fx: LayerFx | null | undefined,
  spaceSeconds = LOOPLAYER_SPACE_SECONDS
): number {
  const n = normalizeLayerFx(fx);
  if (!n.active || n.mix <= 0) return 0;

  let spaceMs = 0;
  if (n.wantSpace) {
    spaceMs = Math.ceil(spaceSeconds * 1000);
  }

  let echoMs = 0;
  if (n.wantEcho) {
    if (n.feedback <= 0.001) {
      echoMs = Math.ceil(n.delayMs);
    } else {
      const tapsTo60dB = Math.ceil(Math.log(0.001) / Math.log(n.feedback));
      echoMs = Math.ceil(Math.max(1, tapsTo60dB) * n.delayMs);
    }
  }

  // When both space and echo run in parallel from the lowpass filter (`webAudioGraph.ts` topology),
  // the combined tail is the maximum of the two parallel wet branches.
  return Math.min(12_000, Math.max(spaceMs, echoMs));
}

/** Maximum FX tail (ms) across all non-muted layers in a composition. */
export function computeCompositionTailMs(
  layers: ReadonlyArray<{ muted?: boolean; volume?: number; fx?: LayerFx | null }>,
  spaceSeconds = LOOPLAYER_SPACE_SECONDS
): number {
  let maxTail = 0;
  for (const l of layers) {
    if (l.muted || (l.volume ?? 1) <= 0) continue;
    const tail = computeLayerTailMs(l.fx, spaceSeconds);
    if (tail > maxTail) maxTail = tail;
  }
  return maxTail;
}

/**
 * Fold an extended single-pass render (`loopSamples + tailSamples`) into one
 * steady-state seamless loop cycle of exact length `loopSamples`:
 *
 *   out[i] = rendered[i] + rendered[i + loopSamples] + rendered[i + 2*loopSamples] + ...
 *
 * Because convolution, lowpass filtering, and feedback delay are Linear Time-Invariant (LTI)
 * systems, folding all post-boundary tail energy modulo `loopSamples` produces the exact
 * mathematical steady-state periodic loop response — zero seam truncation, zero dry gap at bar 1!
 */
export function foldTailIntoLoop(
  rendered: Float32Array,
  loopSamples: number
): Float32Array {
  const L = Math.max(1, Math.floor(loopSamples));
  const out = new Float32Array(L);
  const total = rendered.length;
  for (let i = 0; i < total; i++) {
    out[i % L] += rendered[i];
  }
  return out;
}

/**
 * Soft-limiting peak safeguard: leaves signals within [-0.85, 0.85] completely untouched
 * (preserving sample-identical null tests on normal levels) and smoothly `tanh`-knees
 * hot multi-layer sums + folded reverb tails across a 0.148 headroom cushion so 16-bit
 * WAV / AAC encoding never hard-clips or saturates abruptly.
 */
export function softLimitChannelInPlace(samples: Float32Array): Float32Array {
  const knee = 0.85;
  const ceiling = 0.998;
  const headroom = ceiling - knee; // 0.148 (~1.4 dB smooth knee)
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    if (x > knee) {
      samples[i] = knee + headroom * Math.tanh((x - knee) / headroom);
    } else if (x < -knee) {
      samples[i] = -knee - headroom * Math.tanh((-x - knee) / headroom);
    }
  }
  return samples;
}

/**
 * Tile a steady-state single-cycle loop buffer `repeat` times (`1×`, `4×`, or `8×`)
 * for social media / DAW export. Because `cycle` already has its reverb/echo tail
 * folded modulo `L`, every cycle seam `k * L` is phase- and tail-continuous!
 */
export function tileLoopChannel(
  cycle: Float32Array,
  repeat: ExportLoopRepeat
): Float32Array {
  const r = sanitizeLoopRepeat(repeat);
  if (r === 1) {
    const copy = new Float32Array(cycle.length);
    copy.set(cycle);
    return copy;
  }
  const L = cycle.length;
  const out = new Float32Array(L * r);
  for (let k = 0; k < r; k++) {
    out.set(cycle, k * L);
  }
  return out;
}

/**
 * Wire a single layer's FX chain inside an `OfflineAudioContext`, matching
 * `webAudioGraph.ts` (`setLayerFx`) node-for-node:
 *
 *   - Dry (`!fx` or `preset === "dry"`): `source → gain → destination`
 *   - Active FX (`space`, `echo`, `space+echo`):
 *       `source → gain → lowpassFilter → destination` (filtered dry)
 *       + parallel `lowpassFilter → delay (↔ feedback) → delayGain(mix) → destination`
 *       + parallel `lowpassFilter → convolver(sharedImpulse) → wetGain(mix) → destination`
 */
export function connectOfflineLayerGraph(
  ctx: BaseAudioContext,
  source: AudioNode,
  destination: AudioNode,
  volume: number,
  fx: LayerFx | null | undefined,
  sharedImpulse: AudioBuffer | null
): void {
  const gain = ctx.createGain();
  gain.gain.value = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
  source.connect(gain);

  const norm = normalizeLayerFx(fx);
  if (!norm.active) {
    gain.connect(destination);
    return;
  }

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = norm.filterHz;
  filter.Q.value = 0.6;
  gain.connect(filter);
  filter.connect(destination);

  if (norm.wantEcho && norm.mix > 0) {
    const delay = ctx.createDelay(2.0);
    delay.delayTime.value = norm.delaySec;
    const delayGain = ctx.createGain();
    delayGain.gain.value = norm.mix;
    const feedback = ctx.createGain();
    feedback.gain.value = norm.feedback;

    filter.connect(delay);
    delay.connect(delayGain);
    delayGain.connect(destination);
    delay.connect(feedback);
    feedback.connect(delay);
  }

  if (norm.wantSpace && norm.mix > 0 && sharedImpulse) {
    const convolver = ctx.createConvolver();
    convolver.buffer = sharedImpulse;
    const wet = ctx.createGain();
    wet.gain.value = norm.mix;

    filter.connect(convolver);
    convolver.connect(wet);
    wet.connect(destination);
  }
}
