import { CALIBRATION_PULSES, measureCalibrationPulses } from "../latencyCalibrationMath";

function synthesizeLoopbackBuffer(
  sampleRate: number,
  durationSec: number,
  roundTripLatencyMs: number,
  jitterPerPulseMs: readonly number[] = [0, 0, 0, 0]
): Float32Array {
  const n = Math.round(sampleRate * durationSec);
  const buf = new Float32Array(n);
  // Subtle ambient noise floor (-66 dBFS)
  for (let i = 0; i < n; i++) {
    buf[i] = (((i * 2654435761) % 1024) / 512 - 1) * 0.0005;
  }

  CALIBRATION_PULSES.forEach((p, idx) => {
    const arrivalMs = p.delayAfterStartMs + roundTripLatencyMs + (jitterPerPulseMs[idx] ?? 0);
    const startSample = Math.round((arrivalMs / 1000) * sampleRate);
    const pulseSamples = Math.round(0.024 * sampleRate);
    for (let k = 0; k < pulseSamples && startSample + k < n; k++) {
      const t = k / sampleRate;
      const env =
        k < sampleRate * 0.0015
          ? k / (sampleRate * 0.0015)
          : Math.exp((-t * 1000) / 14);
      buf[startSample + k] += 0.45 * env * Math.sin(2 * Math.PI * p.freqHz * t);
    }
  });

  return buf;
}

describe("measureCalibrationPulses — multi-frequency Goertzel loopback detector", () => {
  const SR = 48_000;
  const emitted = CALIBRATION_PULSES.map((p) => ({
    freqHz: p.freqHz,
    emittedOffsetMs: p.delayAfterStartMs,
  }));

  it("recovers a 64.5 ms round-trip latency across 4 pulses within ±1.5 ms", () => {
    const pcm = synthesizeLoopbackBuffer(SR, 1.6, 64.5);
    const res = measureCalibrationPulses(pcm, SR, emitted);
    expect(res.validAcoustic).toBe(true);
    expect(res.detectedPulses).toBe(4);
    expect(Math.abs(res.roundTripLatencyMs - 64.5)).toBeLessThanOrEqual(1.5);
    expect(res.jitterMs).toBeLessThanOrEqual(1.0);
  });

  it("recovers a 92.0 ms round-trip latency with micro-jitter and rejects room noise", () => {
    const pcm = synthesizeLoopbackBuffer(SR, 1.6, 92.0, [-0.6, 0.4, 0.5, -0.3]);
    const res = measureCalibrationPulses(pcm, SR, emitted);
    expect(res.validAcoustic).toBe(true);
    expect(res.detectedPulses).toBe(4);
    expect(Math.abs(res.roundTripLatencyMs - 92.0)).toBeLessThanOrEqual(1.5);
    expect(res.jitterMs).toBeLessThan(1.5);
  });

  it("flags validAcoustic=false when microphone is isolated (silence/noise only)", () => {
    const silent = new Float32Array(Math.round(SR * 1.5));
    for (let i = 0; i < silent.length; i++) {
      silent[i] = (((i * 1103515245 + 12345) % 1024) / 512 - 1) * 0.0003;
    }
    const res = measureCalibrationPulses(silent, SR, emitted);
    expect(res.validAcoustic).toBe(false);
    expect(res.detectedPulses).toBe(0);
  });
});
