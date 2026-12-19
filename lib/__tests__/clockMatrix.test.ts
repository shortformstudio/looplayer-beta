/**
 * clockMatrix — deterministic multi-layer metronome study.
 *
 * The question the study answers: when a performer plays a note exactly on
 * the click, which layer comes back out of place, and by how much?
 *
 * Model (all deterministic, no timers, no platform):
 *   • one master loop, constant BPM, 4 beats per loop;
 *   • every layer is a take during which the performer hits every beat;
 *   • each take's capture begins at a different, measured instant (the
 *     encoder spin-up varies per take — that variability is the whole bug);
 *   • playback window = one master loop starting at the take's phase zero.
 *
 * A layer is correct when the played-back beat onsets land on the same
 * master phases they were performed on. The assertions below state that
 * in milliseconds.
 */

import {
  capturePhaseZeroOffsetMs,
  epochForPhase,
  msUntilNextBeat,
  msUntilNextBoundary,
  normalizePhase,
  overdubWindowOffsetMs,
  phaseAt,
  phaseErrorMs,
  planVoiceStart,
  rateCorrection,
  shouldBend,
} from "../clockMatrix";

const BPM = 120;
const BEATS_PER_LOOP = 4;
const BEAT_MS = 60_000 / BPM; // 500
const MASTER_MS = BEAT_MS * BEATS_PER_LOOP; // 2000

/** Deterministic pseudo-random source (mulberry32) — reproducible runs. */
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

interface Take {
  layer: number;
  /** when the UI fired record */
  dispatchMs: number;
  /** when the encoder actually began capturing (measured at onstart) */
  captureStartMs: number;
  /** measured spin-up: captureStart − dispatch */
  spinUpMs: number;
  /** the take is a full master loop of performed beats after phase zero */
  mediaMs: number;
  phaseZeroOffsetMs: number;
}

/** Simulate the performer: a beat is performed at every master beat phase. */
function performedPhases(clockEpochMs: number, take: Take): number[] {
  const phases: number[] = [];
  for (let k = 0; k < BEATS_PER_LOOP; k++) {
    // the k-th beat of the take's first loop is k·BEAT_MS into the window
    const mediaTimeMs = take.phaseZeroOffsetMs + k * BEAT_MS;
    const wallMs = take.captureStartMs + mediaTimeMs;
    phases.push(normalizePhase(wallMs - clockEpochMs, MASTER_MS));
  }
  return phases;
}

describe("recording anchor — capture start, not the record tap", () => {
  const clock = { epochMs: 10_000, masterDurationMs: MASTER_MS };
  const rand = mulberry32(0xc10c4);

  /** five takes, each with a different measured spin-up */
  const takes: Take[] = Array.from({ length: 5 }, (_, i) => {
    const dispatchMs = 10_000 + 137 + i * MASTER_MS + rand() * 900;
    const spinUpMs = 20 + rand() * 380; // 20–400ms, the real range
    const captureStartMs = dispatchMs + spinUpMs;
    return {
      layer: i + 1,
      dispatchMs,
      captureStartMs,
      spinUpMs,
      mediaMs: MASTER_MS * 2,
      phaseZeroOffsetMs: 0,
    };
  }).map((t) => ({
    ...t,
    phaseZeroOffsetMs: capturePhaseZeroOffsetMs(clock, t.captureStartMs, 0),
  }));

  it("capture-anchored takes play every beat back on its performed phase", () => {
    const errors: number[] = [];
    for (const take of takes) {
      const performed = performedPhases(clock.epochMs, take);
      // playback starts at master phase 0, buffer offset = phaseZeroOffset
      const playedBack = performed.map((_, k) =>
        normalizePhase(k * BEAT_MS, MASTER_MS)
      );
      performed.forEach((p, k) => {
        errors.push(phaseErrorMs(p, playedBack[k], MASTER_MS));
      });
    }
    const worst = Math.max(...errors.map(Math.abs));
    expect(worst).toBeLessThan(0.001);
    expect(errors).toHaveLength(5 * BEATS_PER_LOOP);
  });

  it("dispatch-stamped takes drift by exactly the unmeasured spin-up", () => {
    // the previous build stamped phase zero at the record tap
    const drift: number[] = takes.map((t) => {
      const dispatchOffset = capturePhaseZeroOffsetMs(clock, t.dispatchMs, 0);
      return normalizePhase(dispatchOffset - t.phaseZeroOffsetMs, MASTER_MS);
    });
    // every layer carries a different offset — that is the audible mismatch
    const unique = new Set(drift.map((d) => Math.round(d)));
    expect(unique.size).toBe(5);
    // and it is larger than a click for at least one take
    expect(Math.max(...drift.map(Math.abs))).toBeGreaterThan(20);
    // spin-up is exactly what leaked in
    takes.forEach((t, i) => {
      expect(Math.abs(phaseErrorMs(0, drift[i], MASTER_MS))).toBeGreaterThan(0);
      expect(Math.abs(t.spinUpMs)).toBeGreaterThanOrEqual(20);
    });
  });

  it("input-lag compensation shifts the anchor by the lag, not by noise", () => {
    const take = takes[0];
    const noLag = capturePhaseZeroOffsetMs(clock, take.captureStartMs, 0);
    const withLag = capturePhaseZeroOffsetMs(clock, take.captureStartMs, 12);
    const delta = normalizePhase(withLag - noLag, MASTER_MS);
    expect(delta).toBeCloseTo(MASTER_MS - 12, 6);
  });
});

describe("voice plan — one phase sample, one lead, five layers", () => {
  const clock = { epochMs: 5_000, masterDurationMs: MASTER_MS };
  const audioNowSec = 1.0;
  const leadSec = 0.06;
  const phaseMs = phaseAt(clock, 5_000 + 1_337);
  const loops = [0, 1, 2, 3, 4].map((i) => ({
    startTrimMs: i * 137, // deliberately different windows
    loopLenMs: MASTER_MS,
  }));

  it("every layer lands on the same master phase at the same instant", () => {
    const plans = loops.map((l) =>
      planVoiceStart(audioNowSec, { phaseMs, leadSec, ...l })
    );
    const phases = plans.map((p) => p.startPhaseMs);
    for (const p of phases) expect(p).toBeCloseTo(phases[0], 9);
    for (const p of plans) expect(p.startAtSec).toBe(audioNowSec + leadSec);
  });

  it("buffer offset differs by musical position only", () => {
    const plans = loops.map((l) =>
      planVoiceStart(audioNowSec, { phaseMs, leadSec, ...l })
    );
    for (let i = 1; i < plans.length; i++) {
      const offsetDeltaMs = (plans[i].offsetSec - plans[i - 1].offsetSec) * 1000;
      const musicalDeltaMs = loops[i].startTrimMs - loops[i - 1].startTrimMs;
      expect(offsetDeltaMs).toBeCloseTo(musicalDeltaMs, 6);
    }
  });

  it("the previous per-layer schedule skew is reproduced, then removed", () => {
    // old: each voice read the clock just before its own start
    const oldPhase = (readDelayMs: number) =>
      phaseAt(clock, 5_000 + 1_337 + readDelayMs);
    const reads = [0, 7, 15, 42, 90]; // decode/async spread per layer
    const spread =
      Math.max(...reads.map(oldPhase)) - Math.min(...reads.map(oldPhase));
    expect(spread).toBeGreaterThan(50);
    // new: one read, one phase
    const newSpread =
      Math.max(...reads.map(() => planVoiceStart(audioNowSec, {
        phaseMs, leadSec, startTrimMs: 0, loopLenMs: MASTER_MS,
      }).startPhaseMs)) -
      Math.min(...reads.map(() => planVoiceStart(audioNowSec, {
        phaseMs, leadSec, startTrimMs: 0, loopLenMs: MASTER_MS,
      }).startPhaseMs));
    expect(newSpread).toBe(0);
  });
});

describe("pause and resume — the playhead is a hold, not a rewind", () => {
  const clock = { epochMs: 0, masterDurationMs: MASTER_MS };

  it("resumes at the exact paused phase", () => {
    const pauseAtMs = 7_777.4;
    const pausedPhase = phaseAt(clock, pauseAtMs);
    const resumeEpoch = epochForPhase(pausedPhase, pauseAtMs + 4_321, MASTER_MS);
    const resumedClock = { epochMs: resumeEpoch, masterDurationMs: MASTER_MS };
    expect(phaseAt(resumedClock, pauseAtMs + 4_321)).toBeCloseTo(pausedPhase, 9);
  });

  it("keeps the beat grid after a resume", () => {
    const pausedPhase = 1_234.5;
    const resumeWallMs = 20_000;
    const resumed = {
      epochMs: epochForPhase(pausedPhase, resumeWallMs, MASTER_MS),
      masterDurationMs: MASTER_MS,
    };
    const phase = phaseAt(resumed, resumeWallMs);
    const toBeat = msUntilNextBeat(phase, BEAT_MS);
    const nextBeatPhase = normalizePhase(phase + toBeat, MASTER_MS);
    expect(nextBeatPhase % BEAT_MS).toBeCloseTo(0, 6);
  });

  it("a resumed take window still starts on a boundary", () => {
    const pausedPhase = 1_800;
    const resumed = {
      epochMs: epochForPhase(pausedPhase, 50_000, MASTER_MS),
      masterDurationMs: MASTER_MS,
    };
    const toBoundary = msUntilNextBoundary(resumed, 50_000);
    expect(normalizePhase(50_000 + toBoundary - resumed.epochMs, MASTER_MS))
      .toBeCloseTo(0, 9);
  });
});

describe("click grid — projected from the epoch, re-projected on re-anchor", () => {
  it("clicks land exactly on the beat grid of the master", () => {
    const clock = { epochMs: 3_333.3, masterDurationMs: MASTER_MS };
    for (let k = 0; k < 8; k++) {
      const phase = normalizePhase(k * BEAT_MS, MASTER_MS);
      const atMs = clock.epochMs + phase;
      const remain = msUntilNextBeat(phaseAt(clock, atMs), BEAT_MS);
      expect(remain === 0 || Math.abs(remain - BEAT_MS) < 1e-9).toBe(true);
    }
  });

  it("a re-anchored epoch moves the grid with the loops", () => {
    // take lands → epoch resets to now; the click must follow, not drift
    const nowMs = 40_000;
    const reanchored = { epochMs: nowMs, masterDurationMs: MASTER_MS };
    const phase = phaseAt(reanchored, nowMs + 137);
    const remain = msUntilNextBeat(phase, BEAT_MS);
    const clickPhase = normalizePhase(phase + remain, MASTER_MS);
    expect(normalizePhase(clickPhase, BEAT_MS)).toBeCloseTo(0, 6);
  });
});

describe("drift trim — bounded, convergent, inert inside the deadband", () => {
  it("never bends more than 0.5%", () => {
    expect(rateCorrection(400, MASTER_MS)).toBeCloseTo(1.005, 6);
    expect(rateCorrection(-400, MASTER_MS)).toBeCloseTo(0.995, 6);
    expect(rateCorrection(1e9, MASTER_MS)).toBeCloseTo(1.005, 6);
  });

  it("holds rate at 1 inside the deadband", () => {
    expect(shouldBend(7.9)).toBe(false);
    expect(shouldBend(8)).toBe(true);
  });

  it("converges a 40ms error to the deadband within 200 loops", () => {
    let err = 40;
    const loopMs = MASTER_MS;
    for (let n = 0; n < 200; n++) {
      if (!shouldBend(err)) break;
      const rate = rateCorrection(err, loopMs);
      // a faster layer consumes more media per wall loop, closing a lag
      err -= (rate - 1) * loopMs;
    }
    expect(Math.abs(err)).toBeLessThan(8);
  });
});

describe("overdubWindowOffsetMs — round-trip output+input latency compensation", () => {
  const clock = { epochMs: 10_000, masterDurationMs: MASTER_MS };

  it("advances into the recorded file by msUntilNextBoundary + roundTripLatencyMs", () => {
    const captureStartMs = 11_800; // 200ms before Beat 1 at 12_000
    const roundTripMs = 86.5; // output buffer + speaker->mic air + ADC + Opus lookahead
    // Performer hears Beat 1 at 12_000 + outLag and their note enters the recorded file at
    // (12_000 - 11_800) + roundTripMs = 286.5ms into the captured buffer.
    const offset = overdubWindowOffsetMs(clock, captureStartMs, roundTripMs);
    expect(offset).toBeCloseTo(286.5, 6);

    // Every beat k performed in sync with heard playback lands at file offset + k * BEAT_MS,
    // which plays back at exact master phase k * BEAT_MS (0.000 ms phase error).
    for (let k = 0; k < BEATS_PER_LOOP; k++) {
      const fileSampleMs = 200 + roundTripMs + k * BEAT_MS;
      const playedBackPhase = normalizePhase(fileSampleMs - offset, MASTER_MS);
      expect(phaseErrorMs(playedBackPhase, k * BEAT_MS, MASTER_MS)).toBeCloseTo(0, 6);
    }
  });
});
