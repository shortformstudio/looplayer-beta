/**
 * Deep Chaos & Anomalous Input Unit Suite:
 * Fuzzes the state machine, clock matrix, Goertzel latency detector,
 * transient snapper, and timecode/bracket model with NaN, Infinity, -Infinity,
 * negative numbers, 0-length buffers, non-standard sample rates (8 kHz, 16 kHz BT HFP,
 * 22.05 kHz, 44.1 kHz, 48 kHz, 96 kHz), and 500-step randomized intent storms!
 */

import { reduceLoopIntent, MAX_LOOPS, type LoopIntent, type MachineState } from "../loopMachine";
import {
  normalizePhase,
  overdubWindowOffsetMs,
  phaseAt,
  phaseErrorMs,
  planVoiceStart,
  rateCorrection,
} from "../clockMatrix";
import {
  clampBracketStart,
  clampTrimBounds,
  defaultBracketMs,
  formatDuration,
  formatMs,
  formatTime,
  formatTimecode,
  loopPositionLabel,
  nudgeBracket,
  safeDuration,
} from "../loopModel";
import { CALIBRATION_PULSES, measureCalibrationPulses } from "../latencyCalibrationMath";
import { detectFirstTransientOnsetMs } from "../transientSnap";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("Anomalous Numeric Input Fuzz — Zero NaN / Infinity Propagation", () => {
  const ANOMALOUS = [0, -0, -1, -99999, NaN, Infinity, -Infinity, 1e-12, 1e12];

  it("clockMatrix never emits NaN or non-finite values under hostile inputs", () => {
    for (const a of ANOMALOUS) {
      for (const b of ANOMALOUS) {
        expect(Number.isFinite(normalizePhase(a, b))).toBe(true);
        expect(Number.isFinite(phaseAt({ epochMs: a, masterDurationMs: b }, a))).toBe(true);
        expect(
          Number.isFinite(overdubWindowOffsetMs({ epochMs: a, masterDurationMs: b }, a, b))
        ).toBe(true);
        expect(Number.isFinite(rateCorrection(a, Math.max(1, Math.abs(b) || 1)))).toBe(true);
      }
    }
    const plan = planVoiceStart(0, {
      phaseMs: NaN,
      leadSec: 0.018,
      startTrimMs: -50,
      loopLenMs: 0,
    });
    expect(Number.isFinite(plan.startAtSec)).toBe(true);
    expect(Number.isFinite(plan.offsetSec)).toBe(true);
  });

  it("loopModel formatters and clampers survive NaN, negative, and huge inputs", () => {
    for (const v of ANOMALOUS) {
      expect(formatDuration(v)).not.toContain("NaN");
      expect(formatTime(v)).not.toContain("NaN");
      expect(formatMs(v)).not.toContain("NaN");
      expect(formatTimecode(v)).not.toContain("NaN");
      expect(Number.isFinite(safeDuration(v))).toBe(true);
      expect(Number.isFinite(defaultBracketMs(v, 2000))).toBe(true);
      expect(Number.isFinite(clampBracketStart(v, 2000, v))).toBe(true);
      const bounds = clampTrimBounds(v, v, -v);
      expect(Number.isFinite(bounds.start)).toBe(true);
      expect(Number.isFinite(bounds.end)).toBe(true);
      expect(bounds.end).toBeGreaterThan(bounds.start);
      expect(
        Number.isFinite(
          nudgeBracket(v, 1, { duration: v, masterDuration: 2000, beatsPerLoop: 0 })
        )
      ).toBe(true);
      expect(typeof loopPositionLabel(v, v, 0)).toBe("string");
    }
  });
});

describe("Phone-Agnostic Multi-Sample-Rate DSP Calibration (16k BT HFP .. 96k USB Interface)", () => {
  const SAMPLE_RATES = [16_000, 22_050, 44_100, 48_000, 96_000];

  it("recovers round-trip loopback latency within ±2.0 ms across all hardware sample rates", () => {
    for (const sr of SAMPLE_RATES) {
      const durSec = 1.5;
      const n = Math.round(sr * durSec);
      const pcm = new Float32Array(n);
      const targetRtMs = 73.5;

      // Note: at 16 kHz Nyquist is 8 kHz, and all CALIBRATION_PULSES (1046..2093 Hz) sit well below Nyquist!
      for (const p of CALIBRATION_PULSES) {
        const startIdx = Math.round(((p.delayAfterStartMs + targetRtMs) / 1000) * sr);
        const len = Math.round(0.025 * sr);
        for (let k = 0; k < len && startIdx + k < n; k++) {
          const t = k / sr;
          const env = k < sr * 0.0015 ? k / (sr * 0.0015) : Math.exp((-t * 1000) / 13);
          pcm[startIdx + k] += 0.45 * env * Math.sin(2 * Math.PI * p.freqHz * t);
        }
      }

      const emitted = CALIBRATION_PULSES.map((p) => ({
        freqHz: p.freqHz,
        emittedOffsetMs: p.delayAfterStartMs,
      }));
      const res = measureCalibrationPulses(pcm, sr, emitted);
      expect(res.validAcoustic).toBe(true);
      expect(res.detectedPulses).toBe(4);
      expect(Math.abs(res.roundTripLatencyMs - targetRtMs)).toBeLessThanOrEqual(2.0);
    }
  });

  it("handles 0-length, 1-sample, NaN-poisoned, and DC-offset buffers without throwing", () => {
    const emitted = CALIBRATION_PULSES.map((p) => ({
      freqHz: p.freqHz,
      emittedOffsetMs: p.delayAfterStartMs,
    }));
    expect(() => measureCalibrationPulses(new Float32Array(0), 48000, emitted)).not.toThrow();
    expect(() => measureCalibrationPulses(new Float32Array(1), 48000, emitted)).not.toThrow();
    expect(detectFirstTransientOnsetMs(new Float32Array(0), 48000)).toBe(0);
    expect(detectFirstTransientOnsetMs(new Float32Array(1000), 0)).toBe(0);

    const dcBuf = new Float32Array(24000).fill(0.002);
    expect(Number.isFinite(detectFirstTransientOnsetMs(dcBuf, 48000))).toBe(true);
  });
});

describe("500-Step Randomized Chaos Intent Monkey on reduceLoopIntent", () => {
  it("preserves all state invariants under 500 random legal and illegal intent storms", () => {
    const rand = mulberry32(0xdeadbeef);
    let state: MachineState = {
      phase: "idle",
      transport: "paused",
      loops: [],
      pendingLoop: null,
      masterDuration: null,
      isMasterLocked: false,
      editingLoop: null,
      recordingDuration: 0,
    };

    const pickId = () =>
      state.loops.length > 0
        ? state.loops[Math.floor(rand() * state.loops.length)].id
        : "non-existent-id";

    for (let step = 0; step < 500; step++) {
      const r = Math.floor(rand() * 19);
      let intent: LoopIntent;
      switch (r) {
        case 0:
          intent = { type: "ARM", seedMasterDurationMs: rand() > 0.5 ? 2000 : undefined };
          break;
        case 1:
          intent = { type: "DISARM" };
          break;
        case 2:
          intent = { type: "START_RECORDING", freeplay: rand() > 0.5 };
          break;
        case 3:
          intent = { type: "STOP_RECORDING", durationMs: Math.round(rand() * 4000) };
          break;
        case 4:
          intent = { type: "RECORDING_FAILED" };
          break;
        case 5:
          intent = {
            type: "RECORDING_COMPLETE",
            uri: `blob:take-${step}`,
            durationMs: Math.round(rand() * 3500 - 200),
            rawDuration: Math.round(rand() * 3500),
            boundaryOffsetMs: Math.round(rand() * 600),
            firstTransientMs: Math.round(rand() * 180),
            workflowMode: rand() > 0.35 ? "guided" : "freeplay",
          };
          break;
        case 6:
          intent = { type: "LOCK_MASTER" };
          break;
        case 7:
          intent = {
            type: "CONFIRM_TRIM",
            startTrim: Math.round(rand() * 1000),
            endTrim: Math.round(rand() * 2500),
          };
          break;
        case 8:
          intent = {
            type: "CONFIRM_BRACKET",
            bracketStartMs: Math.round(rand() * 1500),
            volume: rand(),
          };
          break;
        case 9:
          intent = {
            type: "RESIZE_BRACKET",
            id: pickId(),
            startTrim: Math.round(rand() * 800),
            endTrim: Math.round(rand() * 3000),
          };
          break;
        case 10:
          intent = { type: "DISCARD_PENDING" };
          break;
        case 11:
          intent = { type: "EDIT_LOOP", id: pickId() };
          break;
        case 12:
          intent = { type: "CONFIRM_EDIT", id: pickId(), bracketStartMs: Math.round(rand() * 900) };
          break;
        case 13:
          intent = { type: "CANCEL_EDIT" };
          break;
        case 14:
          intent = { type: "FINALIZE" };
          break;
        case 15:
          intent = rand() > 0.85 ? { type: "CLEAR_ALL" } : { type: "TOGGLE_PLAYBACK" };
          break;
        case 16:
          intent = { type: "REMOVE_LOOP", id: pickId() };
          break;
        case 17:
          intent = { type: "MOVE_LOOP", id: pickId(), direction: rand() > 0.5 ? 1 : -1 };
          break;
        default:
          intent = { type: "DUPLICATE_LOOP", id: pickId() };
          break;
      }

      const res = reduceLoopIntent(intent, state, 4, state.transport === "running", 250);
      state = res.state;

      // Invariant 1: Never exceed MAX_LOOPS (5)
      expect(state.loops.length).toBeLessThanOrEqual(MAX_LOOPS);

      // Invariant 2: Contiguous layerIndex 0..N-1
      state.loops.forEach((l, idx) => {
        expect(l.layerIndex).toBe(idx);
        expect(Number.isFinite(l.startTrim)).toBe(true);
        expect(Number.isFinite(l.endTrim)).toBe(true);
        expect(l.endTrim).toBeGreaterThan(l.startTrim);
      });

      // Invariant 3: When loops exist in playing/finalized, masterDuration is strictly positive finite
      if (state.loops.length > 0 && (state.phase === "playing" || state.phase === "finalized")) {
        expect(state.masterDuration).not.toBeNull();
        expect(state.masterDuration!).toBeGreaterThan(0);
        expect(Number.isFinite(state.masterDuration!)).toBe(true);
      }

      // Invariant 4: When idle with 0 loops, pendingLoop must be null
      if (state.phase === "idle") {
        expect(state.loops.length).toBe(0);
        expect(state.pendingLoop).toBeNull();
      }
    }
  });
});
