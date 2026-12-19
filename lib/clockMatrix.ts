/**
 * clockMatrix — the one place loop phase is computed.
 *
 * Looplayer has exactly one musical timeline: a monotonic epoch and a master
 * loop length. Everything else — recorded takes, buffer voices, clicks,
 * picture heads, the paused playhead — is a projection of that timeline.
 * When each subsystem does its own modular arithmetic with its own clock
 * sample, the projections disagree by (read time) + (dispatch time) and the
 * layers slide against each other by a handful of milliseconds per take.
 * That is the "slight mismatch every so often".
 *
 * The rules this module enforces:
 *
 *   1. phase is measured from a single (epoch, masterDuration) pair;
 *   2. anything scheduled on the audio clock is projected to the SAME
 *      future instant — one lead, one phase sample, every voice;
 *   3. a recording's phase-zero is stamped at the instant the recorder
 *      truly started capturing, never at the dispatch tap;
 *   4. pause freezes the projected playhead, resume rebuilds the epoch
 *      from it.
 *
 * No React, no platform code, no wall-clock reads — every time value is
 * passed in, so the whole matrix is deterministic and unit-testable.
 */

/** The master timeline: phase(t) = ((t − epoch) mod md + md) mod md. */
export interface MasterClock {
  /** monotonic ms at which the loop head last passed (js/clock domain) */
  epochMs: number;
  /** loop length, ms — strictly positive */
  masterDurationMs: number;
}

/** Wrap a signed millisecond value into [0, span). */
export function normalizePhase(ms: number, span: number): number {
  if (!Number.isFinite(ms) || !Number.isFinite(span) || span <= 0) return 0;
  const r = ms % span;
  return r < 0 ? r + span : r;
}

/** Master playhead at an instant. */
export function phaseAt(clock: MasterClock, atMs: number): number {
  return normalizePhase(atMs - clock.epochMs, clock.masterDurationMs);
}

/**
 * Milliseconds from `atMs` to the next loop head (0 when exactly on it).
 * This is the recording anchor: the boundary the take is quantized to.
 */
export function msUntilNextBoundary(clock: MasterClock, atMs: number): number {
  const p = phaseAt(clock, atMs);
  return p === 0 ? 0 : clock.masterDurationMs - p;
}

/**
 * The take's phase-zero, expressed as milliseconds into the captured media.
 *
 * `captureStartMs` is when the recorder began capturing — measured at the
 * MediaRecorder `start` event, not when the UI tapped record. The variable
 * gap between those two instants (getUserMedia + encoder spin-up, 20–400 ms
 * depending on the take) is what made successive layers land at different
 * offsets. Anchoring to the capture instant removes it.
 *
 * `inputLagMs` compensates the capture pipeline itself: the first sample in
 * the file was heard by the mic this many milliseconds after the recorder's
 * start event. Subtracting it pulls the window back so the performed note
 * sits where the performer intended.
 */
export function capturePhaseZeroOffsetMs(
  clock: MasterClock,
  captureStartMs: number,
  inputLagMs = 0
): number {
  const effectiveStart = captureStartMs + Math.max(0, inputLagMs);
  const until = msUntilNextBoundary(clock, effectiveStart);
  return until;
}

/**
 * Exact overdub phrase-window offset (ms into the recorded file) compensating
 * full round-trip playback -> speaker/earbud -> performer -> mic -> encoder latency.
 *
 * Physics:
 *   1. Recorder `onstart` fires at monotonic instant `captureStartMs`.
 *   2. The master clock reaches Beat 1 (`phase = 0`) `u = msUntilNextBoundary(clock, captureStartMs)` ms later.
 *   3. Output DAC/earbuds + input ADC/encoder delay the captured transient by `+roundTripLatencyMs`.
 *   4. Therefore, the performed Beat 1 transient lands in the recorded media at:
 *        offsetMs = u + roundTripLatencyMs
 *      (wrapped by masterDurationMs only if u === 0 and roundTripLatencyMs === 0).
 */
export function overdubWindowOffsetMs(
  clock: MasterClock,
  captureStartMs: number,
  roundTripLatencyMs = 0
): number {
  const span = clock.masterDurationMs;
  if (!(span > 0) || !Number.isFinite(captureStartMs)) return 0;
  const lag = Number.isFinite(roundTripLatencyMs) ? Math.max(0, roundTripLatencyMs) : 0;
  const until = msUntilNextBoundary(clock, captureStartMs);
  return until + lag;
}

/**
 * A scheduled audio-clock start, resolved into a buffer offset.
 *
 * `phaseMs` is the master phase sampled at the same instant the audio clock
 * was read. `leadSec` is how far in the future the voice is scheduled.
 * Because every voice of a mix passes the same phase sample and the same
 * lead, their computed offsets differ only by musical position — never by
 * how long their preparation took.
 */
export interface VoicePlanInput {
  /** master phase (ms) at the audio-clock sample instant */
  phaseMs: number;
  /** seconds between the audio-clock sample and the scheduled start */
  leadSec: number;
  /** phrase window start inside the buffer, ms */
  startTrimMs: number;
  /** phrase length, ms (normally the master duration) */
  loopLenMs: number;
}

export interface VoicePlan {
  /** audio-clock seconds at which the voice starts */
  startAtSec: number;
  /** seconds into the buffer to start at */
  offsetSec: number;
  /** the master phase the voice's window start lands on */
  startPhaseMs: number;
}

/**
 * Project a voice onto the timeline. The window's content at `startTrimMs`
 * is master phase 0, so it must be playing at the moment the master phase
 * equals `startPhaseMs`.
 */
export function planVoiceStart(
  audioNowSec: number,
  input: VoicePlanInput
): VoicePlan {
  const leadSec = Math.max(0, input.leadSec);
  const startAtSec = audioNowSec + leadSec;
  const startPhaseMs = normalizePhase(
    input.phaseMs + leadSec * 1000,
    input.loopLenMs
  );
  return {
    startAtSec,
    offsetSec: Math.max(0, input.startTrimMs + startPhaseMs) / 1000,
    startPhaseMs,
  };
}

/** Shortest signed distance from `actual` to `expected` on a loop of `span`. */
export function phaseErrorMs(
  expectedPhaseMs: number,
  actualPhaseMs: number,
  spanMs: number
): number {
  if (!(spanMs > 0)) return 0;
  const half = spanMs / 2;
  let err = normalizePhase(actualPhaseMs - expectedPhaseMs, spanMs);
  if (err > half) err -= spanMs;
  return err;
}

/** Epoch that makes `phaseMs` the playhead at `nowMs` — pause → resume. */
export function epochForPhase(phaseMs: number, nowMs: number, spanMs: number): number {
  return nowMs - normalizePhase(phaseMs, spanMs);
}

/** Milliseconds from `phaseMs` to the next beat (0 on the beat). */
export function msUntilNextBeat(phaseMs: number, beatMs: number): number {
  if (!(beatMs > 0)) return 0;
  const p = normalizePhase(phaseMs, beatMs);
  return p === 0 ? 0 : beatMs - p;
}

/**
 * Per-layer correction factor for a media clock running behind/ahead.
 * Returns a playbackRate in [1−maxBend, 1+maxBend]; a velocity trim is
 * inaudible while it converges, where a seek would click.
 */
export function rateCorrection(errorMs: number, loopLenMs: number, maxBend = 0.005): number {
  if (!(loopLenMs > 0) || !Number.isFinite(errorMs)) return 1;
  const raw = errorMs / loopLenMs;
  return 1 + Math.max(-maxBend, Math.min(maxBend, raw));
}

/** A converged layer is within this band — inside it, hold rate at 1. */
export const RATE_DEADBAND_MS = 8;

export function shouldBend(errorMs: number): boolean {
  return Math.abs(errorMs) >= RATE_DEADBAND_MS;
}
