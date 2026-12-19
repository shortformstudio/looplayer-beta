import { detectFirstTransientOnsetMs } from "../transientSnap";

describe("detectFirstTransientOnsetMs — Layer 1 dead-air transient & zero-crossing snap", () => {
  const SR = 48_000;

  it("returns 0 ms when the performer's note begins immediately at sample 0", () => {
    const buf = new Float32Array(SR);
    for (let i = 0; i < SR * 0.1; i++) {
      buf[i] = 0.5 * Math.sin((2 * Math.PI * 261.63 * i) / SR);
    }
    expect(detectFirstTransientOnsetMs(buf, SR)).toBe(0);
  });

  it("snaps cleanly to a downbeat transient after 82 ms of dead air within ±1.5 ms", () => {
    const buf = new Float32Array(SR);
    const startIdx = Math.round(0.082 * SR);
    for (let i = startIdx; i < startIdx + SR * 0.15; i++) {
      const k = i - startIdx;
      const env = Math.min(1, k / (SR * 0.002));
      buf[i] = 0.48 * env * Math.sin((2 * Math.PI * 261.63 * k) / SR);
    }
    const onset = detectFirstTransientOnsetMs(buf, SR);
    expect(Math.abs(onset - 82)).toBeLessThanOrEqual(1.5);
  });

  it("does not trim intentional musical rests past maxSearchMs (650 ms)", () => {
    const buf = new Float32Array(SR * 2);
    const lateStart = Math.round(0.92 * SR);
    for (let i = lateStart; i < lateStart + SR * 0.1; i++) {
      buf[i] = 0.5 * Math.sin((2 * Math.PI * 440 * (i - lateStart)) / SR);
    }
    expect(detectFirstTransientOnsetMs(buf, SR, 650)).toBe(0);
  });
});
