/**
 * Looplayer state machine — pure reducer + guard table.
 *
 * Replaces the scattered phase-field pattern with a single source of truth.
 * Every UI action becomes an intent; the reducer computes the next state.
 * Illegal intents return the current state + a `rejected` reason the UI
 * renders as a toast. This structurally eliminates silent dead taps,
 * orphaned armed state, double-commits, and phase/transport confusion.
 *
 * No React, no platform code — fully unit-testable.
 */

import type { Phase, PendingLoop, Loop } from "@/lib/loopTypes";
import { clampBracketStart } from "@/lib/loopModel";

// ── Transport (independent of phase) ─────────────────────────────────────

export type Transport = "running" | "paused";

// ── Intents ──────────────────────────────────────────────────────────────

export type LoopIntent =
  | { type: "ARM"; seedMasterDurationMs?: number }
  | { type: "DISARM" }
  | { type: "START_RECORDING"; freeplay?: boolean }
  | { type: "STOP_RECORDING"; durationMs: number }
  | { type: "RECORDING_FAILED" }
  | {
      type: "RECORDING_COMPLETE";
      uri: string;
      durationMs: number;
      rawUri?: string;
      rawDuration?: number;
      detectedBpm?: number | null;
      waveformData?: number[];
      boundaryOffsetMs?: number;
      workflowMode?: "guided" | "freeplay";
      firstTransientMs?: number;
      storagePath?: string;
    }
  | { type: "LOCK_MASTER" }
  | { type: "CONFIRM_TRIM"; startTrim: number; endTrim: number }
  | { type: "CONFIRM_BRACKET"; bracketStartMs: number; volume?: number }
  | { type: "RESIZE_BRACKET"; id: string; startTrim: number; endTrim: number }
  | { type: "DISCARD_PENDING" }
  | { type: "EDIT_LOOP"; id: string }
  | { type: "CONFIRM_EDIT"; id: string; bracketStartMs: number }
  | { type: "CANCEL_EDIT" }
  | { type: "FINALIZE" }
  | { type: "CLEAR_ALL" }
  | { type: "REMOVE_LOOP"; id: string }
  | { type: "RERECORD_LAYER"; id: string }
  | { type: "MOVE_LOOP"; id: string; direction: -1 | 1 }
  | { type: "DUPLICATE_LOOP"; id: string }
  | { type: "TOGGLE_PLAYBACK" }
  | { type: "RECOVER" }
  | {
      type: "RESTORE_SNAPSHOT";
      loops: Loop[];
      masterDuration: number | null;
      isMasterLocked: boolean;
      phase: Phase;
    };

// ── Machine state ────────────────────────────────────────────────────────

export interface MachineState {
  phase: Phase;
  transport: Transport;
  loops: Loop[];
  pendingLoop: PendingLoop | null;
  masterDuration: number | null;
  isMasterLocked: boolean;
  editingLoop: Loop | null;
  recordingDuration: number;
  /** Target slot index when rerecording a layer in-place (preserves all other layers). */
  rerecordSlotIndex?: number | null;
  /** Previous take held during rerecord so cancel/abort restores it cleanly. */
  rerecordBackupLoop?: Loop | null;
}

// ── Reduction result ─────────────────────────────────────────────────────

export interface ReduceResult {
  state: MachineState;
  /** undefined = intent applied silently; string = rejected with reason */
  rejected?: string;
  /** Side-effects the caller must execute (never the reducer itself) */
  effects: MachineEffect[];
}

export type MachineEffect =
  | { type: "START_CLOCK"; fromPositionMs: number; keepRunningEpoch?: boolean }
  | { type: "STOP_CLOCK" }
  | { type: "SAVE_LOOPS"; loops: Loop[] }
  | { type: "SAVE_LOOPS_DEBOUNCED"; loops: Loop[] }
  | { type: "SAVE_MASTER"; duration: number }
  | { type: "CLEAR_MASTER" }
  | { type: "REVOKE_BLOB"; uri: string }
  | { type: "SET_DISARM_TIMER"; ms: number }
  | { type: "CLEAR_DISARM_TIMER" }
  | { type: "HAPTIC_WARNING" }
  | { type: "SHOW_TOAST"; message: string };

// ── Constants ────────────────────────────────────────────────────────────

export const MAX_LOOPS = 5;
const DISARM_TIMEOUT_MS = 10_000;
const MIN_WINDOW_MS = 250;

/** Build a Loop from a pending take — shared by trim/bracket/auto paths. */
export function makeLoop(
  pending: PendingLoop & { storagePath?: string },
  start: number,
  end: number,
  layerIndex: number
): Loop {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 9),
    videoUri: pending.uri,
    duration: pending.duration,
    startTrim: start,
    endTrim: end,
    waveformData: pending.waveformData,
    layerIndex,
    volume: 1.0,
    muted: false,
    videoOpacity: 0.85,
    fullRecordingUri: pending.fullRecordingUri ?? pending.uri,
    fullRecordingDuration: pending.fullRecordingDuration ?? pending.duration,
    bracketStartMs: start,
    ...(pending.storagePath ? { storagePath: pending.storagePath } : {}),
  };
}

// ── Guard predicates ─────────────────────────────────────────────────────

function canArm(s: MachineState): boolean {
  const currentCount = s.loops.length + (s.phase === "browsing" && s.pendingLoop ? 1 : 0);
  return (
    (s.phase === "idle" || s.phase === "playing" || s.phase === "browsing") &&
    s.masterDuration !== null &&
    s.masterDuration > 0 &&
    currentCount < MAX_LOOPS
  );
}

function canStartRecording(s: MachineState, freeplay = false): boolean {
  if (freeplay) {
    return (
      (s.phase === "idle" || s.phase === "playing" || s.phase === "armed") &&
      s.loops.length < MAX_LOOPS
    );
  }
  return s.phase === "armed" || (s.phase === "idle" && s.loops.length === 0);
}

function canStopRecording(s: MachineState): boolean {
  return s.phase === "recording";
}

function canConfirmTrim(s: MachineState): boolean {
  return s.phase === "trimming" && s.pendingLoop !== null;
}

function canConfirmBracket(s: MachineState): boolean {
  return s.phase === "browsing" && s.pendingLoop !== null && s.masterDuration !== null;
}

function canDiscardPending(s: MachineState): boolean {
  return s.phase === "trimming" || s.phase === "browsing";
}

function canEditLoop(s: MachineState): boolean {
  return s.phase === "playing" || s.phase === "finalized";
}

function canFinalize(s: MachineState): boolean {
  return (s.phase === "playing" || s.phase === "browsing") && (s.loops.length > 0 || s.pendingLoop !== null);
}

function canRemoveLoop(s: MachineState): boolean {
  return s.phase === "playing" || s.phase === "finalized";
}

function canRecover(s: MachineState): boolean {
  return s.phase === "recovering";
}

// ── The reducer ──────────────────────────────────────────────────────────

export function reduceLoopIntent(
  intent: LoopIntent,
  prev: MachineState,
  beatsPerLoop: number,
  clockRunning: boolean,
  /** Playhead to resume from on TOGGLE_PLAYBACK → play. Supplied by the
   *  provider (0 when the transport has never been paused). */
  resumeFromMs = 0
): ReduceResult {
  const effects: MachineEffect[] = [];
  const s = { ...prev };

  switch (intent.type) {
    // ── ARM ──────────────────────────────────────────────────────────
    case "ARM": {
      // Layer 1 pre-set Target BPM count-in: seed masterDuration before checking canArm
      if (
        s.loops.length === 0 &&
        s.masterDuration === null &&
        intent.seedMasterDurationMs &&
        intent.seedMasterDurationMs >= MIN_WINDOW_MS
      ) {
        s.masterDuration = intent.seedMasterDurationMs;
        effects.push({ type: "SAVE_MASTER", duration: intent.seedMasterDurationMs });
      }
      if (!canArm(s)) {
        if (s.loops.length >= MAX_LOOPS) {
          return { state: prev, rejected: `Max ${MAX_LOOPS} layers reached`, effects: [] };
        }
        if (!s.masterDuration) {
          return { state: prev, rejected: "Record a loop first to set the tempo", effects: [] };
        }
        return { state: prev, rejected: "Can't arm right now", effects: [] };
      }

      // Provisional commit: if arming while browsing, commit the pending take
      if (s.phase === "browsing" && s.pendingLoop && s.masterDuration) {
        const md = s.masterDuration;
        const pending = s.pendingLoop;
        const start = clampBracketStart(pending.duration, md, pending.duration - md);
        const endTrim = Math.min(start + md, pending.duration);
        const newLoop = makeLoop(pending, start, endTrim, s.loops.length);
        s.loops = [...s.loops, newLoop];
        s.pendingLoop = null;
        effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      }

      s.phase = "armed";
      s.isMasterLocked = true;
      effects.push({ type: "SET_DISARM_TIMER", ms: DISARM_TIMEOUT_MS });
      if (!clockRunning) {
        effects.push({ type: "START_CLOCK", fromPositionMs: 0 });
        s.transport = "running";
      }
      effects.push({ type: "HAPTIC_WARNING" });
      return { state: s, effects };
    }

    // ── DISARM ───────────────────────────────────────────────────────
    case "DISARM": {
      if (s.phase !== "armed") {
        return { state: prev, effects: [] };
      }
      effects.push({ type: "CLEAR_DISARM_TIMER" });
      if (s.rerecordBackupLoop) {
        const insertIdx = Math.max(0, Math.min(s.rerecordSlotIndex ?? s.loops.length, s.loops.length));
        const restored = [...s.loops];
        restored.splice(insertIdx, 0, s.rerecordBackupLoop);
        s.loops = restored.map((l, i) => ({ ...l, layerIndex: i }));
        s.rerecordSlotIndex = null;
        s.rerecordBackupLoop = null;
        s.phase = "playing";
        s.transport = "running";
        effects.push({ type: "SAVE_LOOPS", loops: s.loops });
        return { state: s, effects };
      }
      s.phase = s.loops.length > 0 ? "playing" : "idle";
      if (s.loops.length === 0) {
        // Disarming a Layer 1 pre-roll count-in parks back to blank idle
        s.masterDuration = null;
        s.isMasterLocked = false;
        s.transport = "paused";
        effects.push({ type: "STOP_CLOCK" });
        effects.push({ type: "CLEAR_MASTER" });
      }
      return { state: s, effects };
    }

    // ── START_RECORDING ──────────────────────────────────────────────
    case "START_RECORDING": {
      if (!canStartRecording(s, !!intent.freeplay)) {
        if (s.loops.length >= MAX_LOOPS) {
          return { state: prev, rejected: `Max ${MAX_LOOPS} layers reached`, effects: [] };
        }
        return { state: prev, rejected: "Not armed", effects: [] };
      }
      s.phase = "recording";
      s.recordingDuration = 0;
      effects.push({ type: "CLEAR_DISARM_TIMER" });
      if (intent.freeplay && clockRunning) {
        // Freeplay records each layer individually in isolation — pause the
        // stack while capturing so the performer has full modular control.
        s.transport = "paused";
        effects.push({ type: "STOP_CLOCK" });
      }
      return { state: s, effects };
    }

    // ── STOP_RECORDING ───────────────────────────────────────────────
    case "STOP_RECORDING": {
      if (!canStopRecording(s)) {
        return { state: prev, effects: [] };
      }
      s.recordingDuration = intent.durationMs;
      // Phase stays "recording" until RECORDING_COMPLETE provides the URI.
      return { state: s, effects };
    }

    // ── RECORDING_FAILED ─────────────────────────────────────────────
    // The recorder aborted mid-take (os interruption, camera error).
    // Park back where the transport was — never stranded in recording
    // with no recorder behind it.
    case "RECORDING_FAILED": {
      if (s.phase !== "recording") {
        return { state: prev, effects: [] };
      }
      s.recordingDuration = 0;
      effects.push({ type: "CLEAR_DISARM_TIMER" });
      if (s.rerecordBackupLoop) {
        const insertIdx = Math.max(0, Math.min(s.rerecordSlotIndex ?? s.loops.length, s.loops.length));
        const restored = [...s.loops];
        restored.splice(insertIdx, 0, s.rerecordBackupLoop);
        s.loops = restored.map((l, i) => ({ ...l, layerIndex: i }));
        s.rerecordSlotIndex = null;
        s.rerecordBackupLoop = null;
        s.phase = "playing";
        s.transport = "running";
        effects.push({ type: "SAVE_LOOPS", loops: s.loops });
        return { state: s, effects };
      }
      s.phase = s.loops.length > 0 ? "playing" : "idle";
      return { state: s, effects };
    }

    // ── RECORDING_COMPLETE ───────────────────────────────────────────
    // The take lands and starts looping immediately — no modal gate.
    // The envelope is anchored to the media's TRUE duration (rawDuration
    // measured from the blob), NOT the stopwatch elapsed — MediaRecorder
    // output is shorter than the wall clock, and anchoring to elapsed
    // leaves the endpoint hanging past the audio tail (silence each loop).
    // • first take (no master): envelope spawns from the halfway point to
    //   the endpoint of the full recording → the loop IS the second half,
    //   master = that length.
    // • later takes: envelope spawns as a master-length window anchored at
    //   the endpoint; the clock keeps running so the layer joins the next
    //   boundary without missing a beat.
    case "RECORDING_COMPLETE": {
      if (s.phase !== "recording") {
        return { state: prev, effects: [] };
      }
      const measured = intent.rawDuration ?? intent.durationMs;
      // Trust the media probe when it exists and is sane (not wildly past
      // the stopwatch); fall back to elapsed otherwise.
      const fullDur =
        measured > 0 && measured <= intent.durationMs * 2 + 2000
          ? Math.max(MIN_WINDOW_MS, measured)
          : Math.max(MIN_WINDOW_MS, intent.durationMs);
      const pending: PendingLoop & { storagePath?: string } = {
        uri: intent.uri,
        duration: fullDur,
        waveformData: intent.waveformData ?? [],
        fullRecordingUri: intent.rawUri ?? intent.uri,
        fullRecordingDuration: fullDur,
        detectedBpm: intent.detectedBpm ?? null,
        ...(intent.storagePath ? { storagePath: intent.storagePath } : {}),
      };
      if (intent.durationMs <= 0) {
        effects.push({ type: "REVOKE_BLOB", uri: intent.uri });
        s.phase = s.loops.length > 0 ? "playing" : "idle";
        return { state: s, effects };
      }

      // Freeplay mode: open the modular clip trimmer / section browser after
      // recording with full play/pause audition control before committing.
      if (intent.workflowMode === "freeplay") {
        s.pendingLoop = pending;
        s.transport = "paused";
        effects.push({ type: "STOP_CLOCK" });
        s.phase = s.masterDuration === null ? "trimming" : "browsing";
        return { state: s, effects };
      }

      if (s.masterDuration === null) {
        // First loop — snap startTrim to the first musical transient onset (if detected
        // within [0..650ms] and leaves >= MIN_WINDOW_MS) so finger-leaving-screen dead air
        // never shifts Beat 1 late!
        const rawSnap = intent.firstTransientMs ?? 0;
        const start =
          rawSnap > 0 && fullDur - rawSnap >= MIN_WINDOW_MS ? Math.round(rawSnap) : 0;
        const end = fullDur;
        const loop = makeLoop(pending, start, end, 0);
        s.loops = [loop];
        s.masterDuration = end - start;
        s.isMasterLocked = false; // Remains unlocked while tweaking Loop 1 envelope
        s.pendingLoop = null;
        s.phase = "playing";
        s.transport = "running";
        effects.push({ type: "SAVE_LOOPS", loops: s.loops });
        effects.push({ type: "SAVE_MASTER", duration: s.masterDuration });
        effects.push({ type: "START_CLOCK", fromPositionMs: 0 });
        return { state: s, effects };
      }

      // Later take — master duration is locked as the foundational tempo/clock grid
      s.isMasterLocked = true;

      // Later take — predictive early start, post-trim (deliberation 02),
      // plus restart-together: every take landing re-anchors the master
      // epoch from zero so all layers resume from the loop head in the
      // same cycle. The recorder was armed before the boundary; the take's
      // phase-zero sits at boundaryOffsetMs into the recording. When the
      // stamp exists and the take is long enough, anchor the window there
      // so the layer locks into the exact master phase. Otherwise fall
      // back to the master-length window anchored at the endpoint.
      const md = s.masterDuration;
      const offset = intent.boundaryOffsetMs;
      let start: number;
      let end: number;
      if (
        offset != null &&
        Number.isFinite(offset) &&
        offset >= 0 &&
        fullDur >= offset + md
      ) {
        start = Math.max(0, Math.min(offset, fullDur - MIN_WINDOW_MS));
        end = Math.min(start + md, fullDur);
      } else {
        start = Math.max(0, Math.min(fullDur - md, fullDur - MIN_WINDOW_MS));
        if (!Number.isFinite(start) || start < 0) start = 0;
        end = Math.min(start + md, fullDur);
        if (end - start < MIN_WINDOW_MS) {
          // Take shorter than a sensible window — use what exists.
          start = 0;
          end = Math.max(MIN_WINDOW_MS, Math.min(fullDur, md));
        }
      }
      if (intent.durationMs <= 0) {
        effects.push({ type: "REVOKE_BLOB", uri: intent.uri });
        if (s.rerecordBackupLoop) {
          const insertIdx = Math.max(0, Math.min(s.rerecordSlotIndex ?? s.loops.length, s.loops.length));
          const restored = [...s.loops];
          restored.splice(insertIdx, 0, s.rerecordBackupLoop);
          s.loops = restored.map((l, i) => ({ ...l, layerIndex: i }));
          s.rerecordSlotIndex = null;
          s.rerecordBackupLoop = null;
          effects.push({ type: "SAVE_LOOPS", loops: s.loops });
        }
        s.phase = s.loops.length > 0 ? "playing" : "idle";
        return { state: s, effects };
      }
      const isRerecord = s.rerecordSlotIndex !== null && s.rerecordSlotIndex !== undefined;
      if (isRerecord) {
        const insertIdx = Math.max(0, Math.min(s.rerecordSlotIndex!, s.loops.length));
        const loop = makeLoop(pending, start, end, insertIdx);
        const nextLoops = [...s.loops];
        nextLoops.splice(insertIdx, 0, loop);
        s.loops = nextLoops.map((l, i) => ({ ...l, layerIndex: i }));
        if (s.rerecordBackupLoop) {
          effects.push({ type: "REVOKE_BLOB", uri: s.rerecordBackupLoop.videoUri });
          if (
            s.rerecordBackupLoop.fullRecordingUri &&
            s.rerecordBackupLoop.fullRecordingUri !== s.rerecordBackupLoop.videoUri
          ) {
            effects.push({ type: "REVOKE_BLOB", uri: s.rerecordBackupLoop.fullRecordingUri });
          }
        }
        s.rerecordSlotIndex = null;
        s.rerecordBackupLoop = null;
      } else {
        const loop = makeLoop(pending, start, end, s.loops.length);
        s.loops = [...s.loops, loop];
      }
      s.pendingLoop = null;
      s.phase = "playing";
      s.transport = "running";
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      // Continuous-groove commit: when the clock is already rolling during a
      // guided overdub or rerecord, keep the running master epoch unbroken so
      // existing layers (both earlier and subsequent) never skip a single beat.
      effects.push({
        type: "START_CLOCK",
        fromPositionMs: 0,
        keepRunningEpoch: clockRunning,
      });
      return { state: s, effects };
    }

    // ── LOCK_MASTER ──────────────────────────────────────────────────
    case "LOCK_MASTER": {
      s.isMasterLocked = true;
      if (s.masterDuration) {
        effects.push({ type: "SAVE_MASTER", duration: s.masterDuration });
      }
      return { state: s, effects };
    }

    // ── CONFIRM_TRIM (first loop — sets master duration) ─────────────
    case "CONFIRM_TRIM": {
      if (!canConfirmTrim(s)) {
        return { state: prev, rejected: "No take to confirm", effects: [] };
      }
      const loopLen = intent.endTrim - intent.startTrim;
      if (!(loopLen > 0) || !Number.isFinite(loopLen)) {
        return { state: prev, rejected: "Invalid trim bounds", effects: [] };
      }
      s.isMasterLocked = true;
      if (s.masterDuration === null) {
        s.masterDuration = loopLen;
        effects.push({ type: "SAVE_MASTER", duration: loopLen });
      }
      const newLoop: Loop = {
        id: globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 9),
        videoUri: s.pendingLoop!.uri,
        duration: s.pendingLoop!.duration,
        startTrim: intent.startTrim,
        endTrim: intent.endTrim,
        waveformData: s.pendingLoop!.waveformData,
        layerIndex: s.loops.length,
        volume: 1.0,
        muted: false,
        videoOpacity: 0.85,
        fullRecordingUri: s.pendingLoop!.fullRecordingUri ?? s.pendingLoop!.uri,
        fullRecordingDuration: s.pendingLoop!.fullRecordingDuration ?? s.pendingLoop!.duration,
        bracketStartMs: intent.startTrim,
      };
      s.loops = [...s.loops, newLoop];
      const detectedBpm = s.pendingLoop?.detectedBpm ?? null;
      s.pendingLoop = null;
      s.phase = "playing";
      s.transport = "running";
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      effects.push({ type: "START_CLOCK", fromPositionMs: 0 });
      return { state: s, effects };
    }

    // ── CONFIRM_BRACKET (subsequent loop) ────────────────────────────
    case "CONFIRM_BRACKET": {
      if (!canConfirmBracket(s)) {
        return { state: prev, rejected: "No take to confirm", effects: [] };
      }
      const md = s.masterDuration!;
      const start = clampBracketStart(s.pendingLoop!.duration, md, intent.bracketStartMs);
      const endTrim = Math.min(start + md, s.pendingLoop!.duration);
      if (endTrim <= start) {
        return { state: prev, rejected: "Invalid bracket — take too short", effects: [] };
      }
      const volume = Math.max(0, Math.min(1, intent.volume ?? 1));
      const newLoop: Loop = {
        id: globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 9),
        videoUri: s.pendingLoop!.uri,
        duration: s.pendingLoop!.duration,
        startTrim: start,
        endTrim,
        waveformData: s.pendingLoop!.waveformData,
        layerIndex: s.loops.length,
        volume,
        muted: false,
        videoOpacity: 0.85,
        fullRecordingUri: s.pendingLoop!.fullRecordingUri ?? s.pendingLoop!.uri,
        fullRecordingDuration: s.pendingLoop!.fullRecordingDuration ?? s.pendingLoop!.duration,
        bracketStartMs: start,
      };
      s.loops = [...s.loops, newLoop];
      s.pendingLoop = null;
      s.isMasterLocked = true;
      s.phase = "playing";
      s.transport = "running";
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      // Keep the clock running from its current position — no restart from 0.
      if (!clockRunning) {
        effects.push({ type: "START_CLOCK", fromPositionMs: 0 });
      }
      return { state: s, effects };
    }

    // ── RESIZE_BRACKET ───────────────────────────────────────────────
    // Live envelope drag. Root loop (layerIndex 0) owns the master tempo:
    // while unlocked, resizing its window re-anchors the project loop length immediately.
    // When locked, both handles and body slide across the full recording while preserving length.
    // Other layers keep master-locked windows; a move shifts both ends.
    // Every bound is clipped to the ENTIRE recording, so the loop's length
    // and placement are always a slice of the full take.
    case "RESIZE_BRACKET": {
      const loop = s.loops.find((l) => l.id === intent.id);
      if (!loop) {
        return { state: prev, rejected: "Layer not found", effects: [] };
      }
      const fullDur = Math.max(MIN_WINDOW_MS, loop.fullRecordingDuration || loop.duration);
      const isRoot = loop.layerIndex === 0;

      let start: number;
      let end: number;

      if (isRoot && !s.isMasterLocked) {
        // While editing Loop 1 envelope and unlocked, duration expands/contracts dynamically
        const maxStart = Math.max(0, fullDur - MIN_WINDOW_MS);
        start = Math.max(0, Math.min(intent.startTrim, maxStart));
        end = Math.min(fullDur, Math.max(intent.endTrim, start + MIN_WINDOW_MS));
        if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < MIN_WINDOW_MS) {
          return { state: prev, effects: [] };
        }
        s.masterDuration = end - start;
        effects.push({ type: "SAVE_MASTER", duration: s.masterDuration });
      } else {
        // Locked duration: strictly preserve masterDuration / window length, slide start & end across waveform
        const lockedLen = Math.min(fullDur, s.masterDuration ?? (loop.endTrim - loop.startTrim));
        const maxStart = Math.max(0, fullDur - lockedLen);
        start = Math.max(0, Math.min(intent.startTrim, maxStart));
        end = Math.min(fullDur, start + lockedLen);
      }

      s.loops = s.loops.map((l) =>
        l.id === intent.id ? { ...l, startTrim: start, endTrim: end, bracketStartMs: start } : l
      );
      // Debounced persist — drags fire many times a second; write on settle.
      effects.push({ type: "SAVE_LOOPS_DEBOUNCED", loops: s.loops });
      return { state: s, effects };
    }

    // ── DISCARD_PENDING ──────────────────────────────────────────────
    case "DISCARD_PENDING": {
      if (!canDiscardPending(s)) {
        return { state: prev, effects: [] };
      }
      if (s.pendingLoop) {
        effects.push({ type: "REVOKE_BLOB", uri: s.pendingLoop.uri });
        if (s.pendingLoop.fullRecordingUri && s.pendingLoop.fullRecordingUri !== s.pendingLoop.uri) {
          effects.push({ type: "REVOKE_BLOB", uri: s.pendingLoop.fullRecordingUri });
        }
      }
      s.pendingLoop = null;
      s.phase = s.loops.length > 0 ? "playing" : "idle";
      return { state: s, effects };
    }

    // ── EDIT_LOOP ────────────────────────────────────────────────────
    case "EDIT_LOOP": {
      if (!canEditLoop(s)) {
        return { state: prev, effects: [] };
      }
      const loop = s.loops.find((l) => l.id === intent.id);
      if (!loop) {
        return { state: prev, rejected: "Layer not found", effects: [] };
      }
      s.editingLoop = loop;
      return { state: s, effects };
    }

    // ── CONFIRM_EDIT ─────────────────────────────────────────────────
    case "CONFIRM_EDIT": {
      if (!s.editingLoop || s.masterDuration === null) {
        return { state: prev, effects: [] };
      }
      const start = Math.max(0, Math.min(intent.bracketStartMs, s.editingLoop.duration - s.masterDuration));
      s.loops = s.loops.map((l) =>
        l.id === intent.id
          ? { ...l, startTrim: start, endTrim: Math.min(start + s.masterDuration!, l.duration), bracketStartMs: start }
          : l
      );
      s.editingLoop = null;
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      return { state: s, effects };
    }

    // ── CANCEL_EDIT ──────────────────────────────────────────────────
    case "CANCEL_EDIT": {
      s.editingLoop = null;
      return { state: s, effects };
    }

    // ── FINALIZE ─────────────────────────────────────────────────────
    case "FINALIZE": {
      if (!canFinalize(s)) {
        if (s.loops.length === 0 && !s.pendingLoop) {
          return { state: prev, rejected: "Record at least one layer first", effects: [] };
        }
        return { state: prev, rejected: "Can't finalize right now", effects: [] };
      }

      // Provisional commit if finalizing while browsing
      if (s.phase === "browsing" && s.pendingLoop && s.masterDuration) {
        const md = s.masterDuration;
        const pending = s.pendingLoop;
        const start = clampBracketStart(pending.duration, md, pending.duration - md);
        const endTrim = Math.min(start + md, pending.duration);
        const newLoop = makeLoop(pending, start, endTrim, s.loops.length);
        s.loops = [...s.loops, newLoop];
        s.pendingLoop = null;
      }

      s.phase = "finalized";
      s.isMasterLocked = true;
      s.editingLoop = null;
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      effects.push({ type: "START_CLOCK", fromPositionMs: 0 });
      s.transport = "running";
      return { state: s, effects };
    }

    // ── CLEAR_ALL ────────────────────────────────────────────────────
    case "CLEAR_ALL": {
      for (const l of s.loops) {
        effects.push({ type: "REVOKE_BLOB", uri: l.videoUri });
        effects.push({ type: "REVOKE_BLOB", uri: l.fullRecordingUri });
      }
      if (s.pendingLoop) {
        effects.push({ type: "REVOKE_BLOB", uri: s.pendingLoop.uri });
        if (s.pendingLoop.fullRecordingUri && s.pendingLoop.fullRecordingUri !== s.pendingLoop.uri) {
          effects.push({ type: "REVOKE_BLOB", uri: s.pendingLoop.fullRecordingUri });
        }
      }
      effects.push({ type: "STOP_CLOCK" });
      effects.push({ type: "CLEAR_DISARM_TIMER" });
      effects.push({ type: "SAVE_LOOPS", loops: [] });
      effects.push({ type: "CLEAR_MASTER" });
      return {
        state: {
          phase: "idle",
          transport: "paused",
          loops: [],
          pendingLoop: null,
          masterDuration: null,
          isMasterLocked: false,
          editingLoop: null,
          recordingDuration: 0,
          rerecordSlotIndex: null,
          rerecordBackupLoop: null,
        },
        effects,
      };
    }

    // ── RERECORD_LAYER ───────────────────────────────────────────────
    // Redo a layer in-place with ZERO skipped beats.
    // • When other layers exist (Layers 2..5 or Layer 1 under Layers 2..N):
    //   pull ONLY the target layer out into `rerecordBackupLoop`, keep every
    //   other layer (earlier AND subsequent) playing uninterrupted on the exact
    //   same master clock epoch, and arm for the next downbeat! Works even at
    //   MAX_LOOPS = 5 because the target slot is vacated atomically.
    // • When Layer 1 is the sole layer: reset to idle so the performer records
    //   a fresh free-length Layer 1 immediately.
    case "RERECORD_LAYER": {
      if (s.phase !== "playing" && s.phase !== "finalized") {
        return { state: prev, rejected: "Can't rerecord right now", effects: [] };
      }
      const targetIdx = s.loops.findIndex((l) => l.id === intent.id);
      if (targetIdx < 0) {
        return { state: prev, rejected: "Layer not found", effects: [] };
      }
      const target = s.loops[targetIdx];
      s.editingLoop = null;
      s.pendingLoop = null;

      if (s.loops.length === 1 && target.layerIndex === 0) {
        effects.push({ type: "REVOKE_BLOB", uri: target.videoUri });
        if (target.fullRecordingUri && target.fullRecordingUri !== target.videoUri) {
          effects.push({ type: "REVOKE_BLOB", uri: target.fullRecordingUri });
        }
        effects.push({ type: "STOP_CLOCK" });
        effects.push({ type: "CLEAR_MASTER" });
        effects.push({ type: "SAVE_LOOPS", loops: [] });
        return {
          state: {
            phase: "idle",
            transport: "paused",
            loops: [],
            pendingLoop: null,
            masterDuration: null,
            isMasterLocked: false,
            editingLoop: null,
            recordingDuration: 0,
            rerecordSlotIndex: null,
            rerecordBackupLoop: null,
          },
          effects,
        };
      }

      // Preserve surviving layers' identities & indices visually while armed/recording
      // so earlier AND subsequent layers keep grooving without a single glitch.
      s.loops = s.loops.filter((l) => l.id !== intent.id);
      s.rerecordSlotIndex = targetIdx;
      s.rerecordBackupLoop = target;
      s.isMasterLocked = true;
      s.phase = "armed";
      s.transport = "running";
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      effects.push({ type: "SET_DISARM_TIMER", ms: DISARM_TIMEOUT_MS });
      if (!clockRunning) {
        effects.push({ type: "START_CLOCK", fromPositionMs: 0, keepRunningEpoch: false });
      }
      effects.push({ type: "HAPTIC_WARNING" });
      return { state: s, effects };
    }

    // ── REMOVE_LOOP ──────────────────────────────────────────────────
    case "REMOVE_LOOP": {
      if (!canRemoveLoop(s)) {
        return { state: prev, effects: [] };
      }
      const toRemove = s.loops.find((l) => l.id === intent.id);
      if (!toRemove) {
        return { state: prev, rejected: "Layer not found", effects: [] };
      }
      effects.push({ type: "REVOKE_BLOB", uri: toRemove.videoUri });
      effects.push({ type: "REVOKE_BLOB", uri: toRemove.fullRecordingUri });
      const updated = s.loops
        .filter((l) => l.id !== intent.id)
        .map((l, i) => ({ ...l, layerIndex: i }));
      s.loops = updated;
      if (s.editingLoop?.id === intent.id) s.editingLoop = null;
      if (updated.length === 0) {
        s.phase = "idle";
        s.masterDuration = null;
        s.isMasterLocked = false;
        s.transport = "paused";
        effects.push({ type: "STOP_CLOCK" });
        effects.push({ type: "CLEAR_MASTER" });
      } else if (toRemove.layerIndex === 0) {
        // Tempo-defining layer removed — re-anchor master.
        const nextMaster = updated[0].endTrim - updated[0].startTrim;
        if (nextMaster > 0) {
          s.masterDuration = nextMaster;
          effects.push({ type: "SAVE_MASTER", duration: nextMaster });
          effects.push({ type: "SHOW_TOAST", message: "Tempo re-anchored — BPM may have changed" });
        }
      }
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      return { state: s, effects };
    }

    // ── MOVE_LOOP ──────────────────────────────────────────────────
    // Final-phase reorder: swap two adjacent layers. The array order is
    // canonical (VideoStack z-order mirrors it), so swap positions and
    // reassign indices. If position 0 changed hands, the master
    // re-anchors to the new root window, like REMOVE_LOOP.
    case "MOVE_LOOP": {
      if (!canEditLoop(s)) {
        return { state: prev, effects: [] };
      }
      const idx = s.loops.findIndex((l) => l.id === intent.id);
      const j = idx + intent.direction;
      if (idx < 0 || j < 0 || j >= s.loops.length) {
        return { state: prev, effects: [] };
      }
      const swapped = [...s.loops];
      [swapped[idx], swapped[j]] = [swapped[j], swapped[idx]];
      s.loops = swapped.map((l, i) => ({ ...l, layerIndex: i }));
      if (idx === 0 || j === 0) {
        const nextMaster = s.loops[0].endTrim - s.loops[0].startTrim;
        if (nextMaster > 0) {
          s.masterDuration = nextMaster;
          effects.push({ type: "SAVE_MASTER", duration: nextMaster });
          effects.push({ type: "SHOW_TOAST", message: "Tempo re-anchored — BPM may have changed" });
        }
      }
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      return { state: s, effects };
    }

    // ── DUPLICATE_LOOP ─────────────────────────────────────────────
    // Final-phase copy: clone the loop (same media, new id) appended
    // on top. The new mount seeks from a fresh clock read and joins
    // the running stack in phase.
    case "DUPLICATE_LOOP": {
      if (!canEditLoop(s)) {
        return { state: prev, effects: [] };
      }
      if (s.loops.length >= MAX_LOOPS) {
        return { state: prev, rejected: `Max ${MAX_LOOPS} layers reached`, effects: [] };
      }
      const src = s.loops.find((l) => l.id === intent.id);
      if (!src) {
        return { state: prev, rejected: "Layer not found", effects: [] };
      }
      const copy: Loop = {
        ...src,
        id: globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 9),
        layerIndex: s.loops.length,
      };
      s.loops = [...s.loops, copy];
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      return { state: s, effects };
    }

    // ── TOGGLE_PLAYBACK ──────────────────────────────────────────────
    case "TOGGLE_PLAYBACK": {
      if (s.transport === "running") {
        s.transport = "paused";
        effects.push({ type: "STOP_CLOCK" });
      } else {
        s.transport = "running";
        // Resume at the frozen playhead — pause is a hold, not a rewind.
        // The provider hands in the exact paused phase, so the stack
        // restarts where the ear left it.
        effects.push({ type: "START_CLOCK", fromPositionMs: resumeFromMs });
      }
      return { state: s, effects };
    }

    // ── RECOVER ──────────────────────────────────────────────────────
    case "RECOVER": {
      if (!canRecover(s)) {
        return { state: prev, effects: [] };
      }
      // Enter trimming with the first loop's recording as the pending take.
      const first = s.loops[0];
      if (!first) {
        return { state: prev, rejected: "No layers to recover from", effects: [] };
      }
      s.pendingLoop = {
        uri: first.videoUri,
        duration: first.fullRecordingDuration || first.duration,
        waveformData: first.waveformData,
        fullRecordingUri: first.fullRecordingUri,
        fullRecordingDuration: first.fullRecordingDuration,
        detectedBpm: null,
      };
      s.phase = "trimming";
      return { state: s, effects };
    }

    // ── RESTORE_SNAPSHOT (1-step Undo of take commit or layer delete) ──
    case "RESTORE_SNAPSHOT": {
      if (s.phase === "recording" || s.phase === "armed") {
        return { state: prev, rejected: "Stop recording before undo", effects: [] };
      }
      s.loops = intent.loops.map((l, i) => ({ ...l, layerIndex: i }));
      s.masterDuration = intent.masterDuration;
      s.isMasterLocked = intent.isMasterLocked;
      s.pendingLoop = null;
      s.editingLoop = null;
      s.rerecordSlotIndex = null;
      s.rerecordBackupLoop = null;
      s.phase = s.loops.length === 0 ? "idle" : intent.phase === "finalized" ? "playing" : intent.phase;
      if (s.loops.length === 0 || !s.masterDuration) {
        s.transport = "paused";
        effects.push({ type: "STOP_CLOCK" });
        effects.push({ type: "CLEAR_MASTER" });
      } else {
        s.transport = "running";
        effects.push({ type: "SAVE_MASTER", duration: s.masterDuration });
        effects.push({ type: "START_CLOCK", fromPositionMs: 0, keepRunningEpoch: clockRunning });
      }
      effects.push({ type: "SAVE_LOOPS", loops: s.loops });
      return { state: s, effects };
    }

  }
}

// ── Event log (ring buffer for observability) ────────────────────────────

export interface MachineEvent {
  intent: string;
  from: Phase;
  to: Phase;
  rejected?: string;
  ts: number;
}

const EVENT_RING_SIZE = 64;
const eventRing: MachineEvent[] = [];

export function logMachineEvent(
  intent: string,
  from: Phase,
  to: Phase,
  rejected?: string
): void {
  eventRing.push({ intent, from, to, rejected, ts: Date.now() });
  if (eventRing.length > EVENT_RING_SIZE) {
    eventRing.shift();
  }
}

export function getMachineEvents(): readonly MachineEvent[] {
  return eventRing;
}
