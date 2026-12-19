/**
 * Pure DSP analyzer for Acoustic Input <-> Playback Round-Trip Latency Check.
 *
 * Kept platform-free (no react-native / WebAudio imports) so Jest unit tests
 * and offline WAV analyzers can execute directly in Node.
 *
 * Emits 4 short, orthogonal calibration pulses (C6, E6, G6, C7) spaced 280ms
 * apart so room reverb from pulse k can never bleed into pulse k+1, then runs
 * a 0.5ms-hop Hann-windowed Goertzel rising-edge detector to measure round-trip
 * latency and inter-pulse consistency (jitter) to sub-millisecond accuracy.
 */

export const CALIBRATION_PULSES = [
  { freqHz: 1046.5, delayAfterStartMs: 180 }, // C6
  { freqHz: 1318.51, delayAfterStartMs: 460 }, // E6
  { freqHz: 1567.98, delayAfterStartMs: 740 }, // G6
  { freqHz: 2093.0, delayAfterStartMs: 1020 }, // C7
] as const;

export interface PulseMeasurement {
  freqHz: number;
  emittedOffsetMs: number;
  detectedOnsetMs: number | null;
  roundTripMs: number | null;
  snrDb: number;
}

export interface LatencyCheckResult {
  /** Measured round-trip latency in ms (input <-> playback), rounded to 0.1 ms */
  roundTripLatencyMs: number;
  /** Standard deviation across detected pulses (consistency metric in ms) */
  jitterMs: number;
  /** Number of pulses cleanly detected above SNR threshold */
  detectedPulses: number;
  totalPulses: number;
  /** "acoustic" when live mic heard playback pulses; "hardware-estimate" when mic was isolated */
  source: "acoustic" | "hardware-estimate";
  pulses: PulseMeasurement[];
  measuredAt: number;
}

/**
 * Given mono PCM samples, sampleRate, and each pulse's `{ freqHz, emittedOffsetMs }`
 * (where `emittedOffsetMs = pulseHostEmitMs - captureStartMs`), returns the
 * sub-millisecond round-trip latency and consistency statistics.
 */
export function measureCalibrationPulses(
  monoSamples: Float32Array,
  sampleRate: number,
  emittedPulses: ReadonlyArray<{ freqHz: number; emittedOffsetMs: number }>
): Omit<LatencyCheckResult, "source" | "measuredAt"> & { validAcoustic: boolean } {
  const winSamples = Math.max(64, Math.round(0.012 * sampleRate)); // 12ms window
  const hopSamples = Math.max(1, Math.round(0.0005 * sampleRate)); // 0.5ms resolution (24 samples @ 48k)
  const nHops = Math.max(1, Math.floor((monoSamples.length - winSamples) / hopSamples));

  const pulses: PulseMeasurement[] = [];
  const validRts: number[] = [];

  for (const p of emittedPulses) {
    const omega = (2 * Math.PI * p.freqHz) / sampleRate;
    const coeff = 2 * Math.cos(omega);
    const energies = new Float32Array(nHops);

    // Search window: [emittedOffsetMs - 15ms, emittedOffsetMs + 420ms]
    const minHop = Math.max(
      0,
      Math.floor((((p.emittedOffsetMs - 15) / 1000) * sampleRate) / hopSamples)
    );
    const maxHop = Math.min(
      nHops - 1,
      Math.ceil((((p.emittedOffsetMs + 420) / 1000) * sampleRate) / hopSamples)
    );

    let bestHop = -1;
    let bestEnergy = -1;

    for (let h = 0; h < nHops; h++) {
      const start = h * hopSamples;
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < winSamples; i++) {
        const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winSamples - 1)));
        s0 = monoSamples[start + i] * w + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
      energies[h] = power;
      if (h >= minHop && h <= maxHop && power > bestEnergy) {
        bestEnergy = power;
        bestHop = h;
      }
    }

    const sorted = Array.from(energies).sort((a, b) => a - b);
    const noiseFloor = Math.max(1e-12, sorted[Math.floor(sorted.length * 0.4)] ?? 1e-12);
    const snrDb =
      bestEnergy > 0 ? Math.round(10 * Math.log10(bestEnergy / noiseFloor) * 10) / 10 : -99;

    if (bestHop >= 0 && snrDb >= 11) {
      // Walk backward from energy peak to 20% rising-edge threshold for exact attack instant
      const threshold = bestEnergy * 0.2;
      let onsetHop = bestHop;
      while (onsetHop > minHop && energies[onsetHop - 1] >= threshold) {
        onsetHop--;
      }
      // For a 12ms Hann-windowed Goertzel filter on a 2ms-attack pulse, the 20% rising-edge
      // energy threshold occurs ~6.0ms (0.50 * winSamples) before the physical pulse start
      // sample reaches the window center. Adding 0.50 * winSamples calibrates to 0.0ms bias.
      const windowLeadCompMs = ((winSamples * 0.5) / sampleRate) * 1000;
      const onsetMs =
        Math.round((((onsetHop * hopSamples * 1000) / sampleRate) + windowLeadCompMs) * 10) / 10;
      const rtMs = Math.round((onsetMs - p.emittedOffsetMs) * 10) / 10;
      if (rtMs >= -5 && rtMs <= 420) {
        validRts.push(rtMs);
        pulses.push({
          freqHz: p.freqHz,
          emittedOffsetMs: Math.round(p.emittedOffsetMs * 10) / 10,
          detectedOnsetMs: onsetMs,
          roundTripMs: rtMs,
          snrDb,
        });
        continue;
      }
    }

    pulses.push({
      freqHz: p.freqHz,
      emittedOffsetMs: Math.round(p.emittedOffsetMs * 10) / 10,
      detectedOnsetMs: null,
      roundTripMs: null,
      snrDb,
    });
  }

  if (validRts.length === 0) {
    return {
      roundTripLatencyMs: 0,
      jitterMs: 0,
      detectedPulses: 0,
      totalPulses: emittedPulses.length,
      pulses,
      validAcoustic: false,
    };
  }

  // Median reject outliers, then compute jitter std across clean pulses
  const ordered = [...validRts].sort((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  const median =
    ordered.length % 2 === 1 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
  const inliers = validRts.filter((v) => Math.abs(v - median) <= 18);
  const activeSet = inliers.length > 0 ? inliers : validRts;
  const mean = activeSet.reduce((a, b) => a + b, 0) / activeSet.length;
  const variance =
    activeSet.length > 1
      ? activeSet.reduce((acc, v) => acc + (v - mean) ** 2, 0) / activeSet.length
      : 0;

  return {
    roundTripLatencyMs: Math.max(0, Math.round(median * 10) / 10),
    jitterMs: Math.round(Math.sqrt(variance) * 10) / 10,
    detectedPulses: validRts.length,
    totalPulses: emittedPulses.length,
    pulses,
    validAcoustic: validRts.length >= 2,
  };
}
