import {
  reduceLoopIntent,
  type MachineState,
  type LoopIntent,
  MAX_LOOPS,
} from "@/lib/loopMachine";
import type { Loop, PendingLoop } from "@/lib/loopTypes";

function idleState(overrides?: Partial<MachineState>): MachineState {
  return {
    phase: "idle",
    transport: "paused",
    loops: [],
    pendingLoop: null,
    masterDuration: null,
    isMasterLocked: false,
    editingLoop: null,
    recordingDuration: 0,
    ...overrides,
  };
}

function makeLoop(overrides?: Partial<Loop>): Loop {
  return {
    id: "loop-1",
    videoUri: "file:///recording.mp4",
    duration: 5000,
    startTrim: 0,
    endTrim: 3000,
    waveformData: [0.1, 0.2],
    layerIndex: 0,
    volume: 1.0,
    muted: false,
    videoOpacity: 0.85,
    fullRecordingUri: "file:///recording.mp4",
    fullRecordingDuration: 5000,
    bracketStartMs: 0,
    ...overrides,
  };
}

function makePending(overrides?: Partial<PendingLoop>): PendingLoop {
  return {
    uri: "file:///pending.mp4",
    duration: 6000,
    waveformData: [0.3],
    fullRecordingUri: "file:///pending.mp4",
    fullRecordingDuration: 6000,
    ...overrides,
  };
}

describe("reduceLoopIntent", () => {
  // ── 1. ARM from idle ──────────────────────────────────────────────────
  it("arms recording from idle when masterDuration exists", () => {
    const prev = idleState({ masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "ARM" }, prev, 4, false);

    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("armed");
    expect(result.effects.some((e) => e.type === "SET_DISARM_TIMER")).toBe(true);
    expect(result.effects.some((e) => e.type === "HAPTIC_WARNING")).toBe(true);
    expect(result.effects.some((e) => e.type === "START_CLOCK")).toBe(true);
  });

  // ── 2. ARM rejected when exceeding max loops ──────────────────────────
  it("rejects ARM when exceeding max loops", () => {
    const loops = Array.from({ length: MAX_LOOPS + 1 }, (_, i) =>
      makeLoop({ id: `loop-${i}`, layerIndex: i })
    );
    const prev = idleState({ phase: "playing", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "ARM" }, prev, 4, true);

    expect(result.rejected).toBe(`Max ${MAX_LOOPS} layers reached`);
    expect(result.state).toBe(prev);
  });

  // ── 3. ARM rejected when no masterDuration ────────────────────────────
  it("rejects ARM when no master duration (no tempo set)", () => {
    const prev = idleState({ masterDuration: null });
    const result = reduceLoopIntent({ type: "ARM" }, prev, 4, false);

    expect(result.rejected).toBe("Record a loop first to set the tempo");
  });

  // ── 4. RECORDING_COMPLETE → instant commit (first loop, 2.0 flow) ────
  it("commits the first take instantly — envelope spans entire recording [0 → end]", () => {
    const prev = idleState({ phase: "recording", masterDuration: null });
    const result = reduceLoopIntent(
      {
        type: "RECORDING_COMPLETE",
        uri: "file:///rec.mp4",
        durationMs: 5000,
        waveformData: [0.1],
      },
      prev,
      4,
      false
    );

    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("playing");
    expect(result.state.transport).toBe("running");
    expect(result.state.pendingLoop).toBeNull();
    expect(result.state.loops).toHaveLength(1);
    const loop = result.state.loops[0];
    expect(loop.startTrim).toBe(0);
    expect(loop.endTrim).toBe(5000);
    expect(loop.duration).toBe(5000);
    expect(loop.fullRecordingDuration).toBe(5000);
    expect(result.state.masterDuration).toBe(5000);
    expect(result.state.isMasterLocked).toBe(false);
    expect(result.effects.some((e) => e.type === "SAVE_MASTER")).toBe(true);
    expect(result.effects.some((e) => e.type === "START_CLOCK")).toBe(true);
  });

  // ── 4b. RECORDING_COMPLETE anchors to the measured media duration ─────
  it("anchors the envelope to the media duration when rawDuration differs from the stopwatch", () => {
    const prev = idleState({ phase: "recording", masterDuration: null });
    const result = reduceLoopIntent(
      {
        type: "RECORDING_COMPLETE",
        uri: "blob:rec.mp4",
        durationMs: 5000,
        rawUri: "blob:rec.mp4",
        rawDuration: 4600,
        waveformData: [0.1],
      },
      prev,
      4,
      false
    );

    expect(result.rejected).toBeUndefined();
    const loop = result.state.loops[0];
    expect(loop.duration).toBe(4600);
    expect(loop.fullRecordingDuration).toBe(4600);
    expect(loop.startTrim).toBe(0);
    expect(loop.endTrim).toBe(4600);
    expect(result.state.masterDuration).toBe(4600);
    expect(result.state.isMasterLocked).toBe(false);
  });

  // ── 5. RECORDING_COMPLETE → instant commit (later take) ───────────────
  it("commits later takes as a master-locked window anchored at the endpoint", () => {
    const prev = idleState({ phase: "recording", masterDuration: 3000 });
    const result = reduceLoopIntent(
      {
        type: "RECORDING_COMPLETE",
        uri: "file:///rec2.mp4",
        durationMs: 8000,
        waveformData: [0.2],
      },
      prev,
      4,
      true
    );

    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("playing");
    expect(result.state.pendingLoop).toBeNull();
    expect(result.state.loops).toHaveLength(1);
    const loop = result.state.loops[0];
    expect(loop.startTrim).toBe(5000);
    expect(loop.endTrim).toBe(8000);
    expect(loop.duration).toBe(8000);
    // Restart-together: every take re-anchors the master epoch from zero
    // so all layers resume from the loop head in the same cycle.
    expect(result.effects.some((e) => e.type === "START_CLOCK")).toBe(true);
  });

  // ── 5b. Predictive early start — post-trim at the stamped boundary ────
  it("anchors later takes at the stamped boundary offset (phase-zero trim)", () => {
    const prev = idleState({ phase: "recording", masterDuration: 3000 });
    const result = reduceLoopIntent(
      {
        type: "RECORDING_COMPLETE",
        uri: "file:///rec3.mp4",
        durationMs: 4000,
        boundaryOffsetMs: 150,
        waveformData: [0.2],
      },
      prev,
      4,
      true
    );

    expect(result.rejected).toBeUndefined();
    const loop = result.state.loops[0];
    expect(loop.startTrim).toBe(150);
    expect(loop.endTrim).toBe(3150);
    expect(loop.bracketStartMs).toBe(150);
  });

  // ── 5c. Short take falls back to the endpoint anchor ──────────────────
  it("falls back to the endpoint anchor when the take is shorter than offset + master", () => {
    const prev = idleState({ phase: "recording", masterDuration: 3000 });
    const result = reduceLoopIntent(
      {
        type: "RECORDING_COMPLETE",
        uri: "file:///rec4.mp4",
        durationMs: 2900,
        boundaryOffsetMs: 150,
        waveformData: [0.2],
      },
      prev,
      4,
      true
    );

    expect(result.rejected).toBeUndefined();
    const loop = result.state.loops[0];
    expect(loop.startTrim).toBe(0);
    expect(loop.endTrim).toBe(2900);
  });

  // ── 5d. RESIZE_BRACKET clips to the entire recording ─────────────────
  it("clips root bracket resizes to the full recording and re-anchors the master when unlocked", () => {
    const loop = makeLoop({
      id: "root",
      layerIndex: 0,
      duration: 4600,
      fullRecordingDuration: 6000,
      startTrim: 2300,
      endTrim: 4600,
    });
    const prev = idleState({ phase: "playing", loops: [loop], masterDuration: 2300, isMasterLocked: false });
    const result = reduceLoopIntent(
      { type: "RESIZE_BRACKET", id: "root", startTrim: 5600, endTrim: 6400 },
      prev,
      4,
      true
    );

    expect(result.rejected).toBeUndefined();
    const resized = result.state.loops[0];
    expect(resized.startTrim).toBe(5600);
    expect(resized.endTrim).toBe(6000);
    expect(resized.bracketStartMs).toBe(5600);
    expect(result.state.masterDuration).toBe(400);
    expect(result.effects.some((e) => e.type === "SAVE_MASTER")).toBe(true);
    expect(result.effects.some((e) => e.type === "SAVE_LOOPS_DEBOUNCED")).toBe(true);
  });

  // ── 5e. RESIZE_BRACKET when locked preserves masterDuration ──────────
  it("preserves masterDuration when root bracket is dragged in locked mode", () => {
    const loop = makeLoop({
      id: "root",
      layerIndex: 0,
      duration: 5000,
      fullRecordingDuration: 5000,
      startTrim: 0,
      endTrim: 2000,
    });
    const prev = idleState({ phase: "playing", loops: [loop], masterDuration: 2000, isMasterLocked: true });
    const result = reduceLoopIntent(
      { type: "RESIZE_BRACKET", id: "root", startTrim: 1000, endTrim: 4000 },
      prev,
      4,
      true
    );

    expect(result.rejected).toBeUndefined();
    const resized = result.state.loops[0];
    expect(resized.startTrim).toBe(1000);
    expect(resized.endTrim).toBe(3000); // exactly 1000 + 2000 (locked length)
    expect(result.state.masterDuration).toBe(2000); // unchanged
  });

  // ── 5f. LOCK_MASTER locks the tempo grid ─────────────────────────────
  it("locks master duration when LOCK_MASTER is dispatched", () => {
    const prev = idleState({ phase: "playing", masterDuration: 3200, isMasterLocked: false });
    const result = reduceLoopIntent({ type: "LOCK_MASTER" }, prev, 4, true);

    expect(result.rejected).toBeUndefined();
    expect(result.state.isMasterLocked).toBe(true);
    expect(result.effects.some((e) => e.type === "SAVE_MASTER")).toBe(true);
  });

  // ── 5g. ARM automatically locks masterDuration for subsequent takes ──
  it("automatically locks master duration when ARM is dispatched", () => {
    const loop = makeLoop({ id: "root", layerIndex: 0, startTrim: 0, endTrim: 3000 });
    const prev = idleState({ phase: "playing", loops: [loop], masterDuration: 3000, isMasterLocked: false });
    const result = reduceLoopIntent({ type: "ARM" }, prev, 4, true);

    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("armed");
    expect(result.state.isMasterLocked).toBe(true);
  });

  // ── 6. CONFIRM_TRIM creates loop and sets masterDuration ──────────────
  it("confirms trim: creates loop, sets master duration, starts clock", () => {
    const prev = idleState({
      phase: "trimming",
      masterDuration: null,
      pendingLoop: makePending({ duration: 6000 }),
    });
    const result = reduceLoopIntent(
      { type: "CONFIRM_TRIM", startTrim: 500, endTrim: 3500 },
      prev,
      4,
      false
    );

    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("playing");
    expect(result.state.masterDuration).toBe(3000);
    expect(result.state.loops).toHaveLength(1);
    expect(result.state.loops[0].startTrim).toBe(500);
    expect(result.state.loops[0].endTrim).toBe(3500);
    expect(result.state.pendingLoop).toBeNull();
    expect(result.state.transport).toBe("running");
    expect(result.effects.some((e) => e.type === "SAVE_MASTER")).toBe(true);
    expect(result.effects.some((e) => e.type === "SAVE_LOOPS")).toBe(true);
  });

  // ── 7. CONFIRM_TRIM rejected with invalid bounds ──────────────────────
  it("rejects CONFIRM_TRIM when endTrim <= startTrim", () => {
    const prev = idleState({
      phase: "trimming",
      pendingLoop: makePending(),
    });
    const result = reduceLoopIntent(
      { type: "CONFIRM_TRIM", startTrim: 3000, endTrim: 3000 },
      prev,
      4,
      false
    );

    expect(result.rejected).toBe("Invalid trim bounds");
  });

  // ── 8. REMOVE_LOOP ────────────────────────────────────────────────────
  it("removes a loop and re-indexes remaining layers", () => {
    const loops = [
      makeLoop({ id: "a", layerIndex: 0, startTrim: 0, endTrim: 3000 }),
      makeLoop({ id: "b", layerIndex: 1, startTrim: 100, endTrim: 3100 }),
    ];
    const prev = idleState({ phase: "playing", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "REMOVE_LOOP", id: "a" }, prev, 4, true);

    expect(result.rejected).toBeUndefined();
    expect(result.state.loops).toHaveLength(1);
    expect(result.state.loops[0].id).toBe("b");
    expect(result.state.loops[0].layerIndex).toBe(0);
    expect(result.effects.some((e) => e.type === "SAVE_LOOPS")).toBe(true);
    expect(result.effects.filter((e) => e.type === "REVOKE_BLOB")).toHaveLength(2);
  });

  // ── 9. REMOVE_LOOP last → idle + clear master ────────────────────────
  it("returns to idle and clears master when last loop removed", () => {
    const loops = [makeLoop({ id: "only", layerIndex: 0 })];
    const prev = idleState({ phase: "playing", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "REMOVE_LOOP", id: "only" }, prev, 4, true);

    expect(result.state.phase).toBe("idle");
    expect(result.state.masterDuration).toBeNull();
    expect(result.state.loops).toHaveLength(0);
    expect(result.state.transport).toBe("paused");
    expect(result.effects.some((e) => e.type === "STOP_CLOCK")).toBe(true);
    expect(result.effects.some((e) => e.type === "CLEAR_MASTER")).toBe(true);
  });

  // ── 10. REMOVE_LOOP rejected: not found ───────────────────────────────
  it("rejects REMOVE_LOOP when id not found", () => {
    const loops = [makeLoop({ id: "x" })];
    const prev = idleState({ phase: "playing", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "REMOVE_LOOP", id: "missing" }, prev, 4, true);

    expect(result.rejected).toBe("Layer not found");
  });

  // ── 11. CLEAR_ALL ─────────────────────────────────────────────────────
  it("clears everything: loops, pending, master, clock", () => {
    const loops = [makeLoop(), makeLoop({ id: "loop-2", layerIndex: 1 })];
    const prev = idleState({
      phase: "playing",
      loops,
      pendingLoop: makePending(),
      masterDuration: 3000,
    });
    const result = reduceLoopIntent({ type: "CLEAR_ALL" }, prev, 4, true);

    expect(result.state.phase).toBe("idle");
    expect(result.state.loops).toHaveLength(0);
    expect(result.state.pendingLoop).toBeNull();
    expect(result.state.masterDuration).toBeNull();
    expect(result.state.transport).toBe("paused");
    expect(result.effects.some((e) => e.type === "STOP_CLOCK")).toBe(true);
    expect(result.effects.some((e) => e.type === "CLEAR_MASTER")).toBe(true);
    expect(result.effects.some((e) => e.type === "SAVE_LOOPS")).toBe(true);
    // Should revoke blob URIs for each loop (2 loops × 2 URIs each)
    const revokeEffects = result.effects.filter((e) => e.type === "REVOKE_BLOB");
    expect(revokeEffects.length).toBeGreaterThanOrEqual(4);
  });

  // ── 12. TOGGLE_PLAYBACK ───────────────────────────────────────────────
  it("toggles transport between running and paused", () => {
    const prev = idleState({ phase: "playing", masterDuration: 3000, transport: "running" });
    const paused = reduceLoopIntent({ type: "TOGGLE_PLAYBACK" }, prev, 4, true);

    expect(paused.state.transport).toBe("paused");
    expect(paused.effects.some((e) => e.type === "STOP_CLOCK")).toBe(true);

    const resumed = reduceLoopIntent({ type: "TOGGLE_PLAYBACK" }, paused.state, 4, false);
    expect(resumed.state.transport).toBe("running");
    expect(resumed.effects.some((e) => e.type === "START_CLOCK")).toBe(true);
  });

  it("resumes at the paused playhead, not at the loop head", () => {
    const prev = idleState({ phase: "playing", masterDuration: 3000, transport: "running" });
    const paused = reduceLoopIntent({ type: "TOGGLE_PLAYBACK" }, prev, 4, true);
    const resumed = reduceLoopIntent(
      { type: "TOGGLE_PLAYBACK" },
      paused.state,
      4,
      false,
      1834.5
    );
    const start = resumed.effects.find((e) => e.type === "START_CLOCK");
    expect(start).toEqual({ type: "START_CLOCK", fromPositionMs: 1834.5 });
  });

  // ── 13. DISARM from armed ─────────────────────────────────────────────
  it("disarms back to playing phase", () => {
    const prev = idleState({ phase: "armed", masterDuration: 3000, loops: [makeLoop()] });
    const result = reduceLoopIntent({ type: "DISARM" }, prev, 4, false);

    expect(result.state.phase).toBe("playing");
    expect(result.effects.some((e) => e.type === "CLEAR_DISARM_TIMER")).toBe(true);
  });

  // ── 14. DISARM from armed with no loops → idle ────────────────────────
  it("disarms to idle when no loops exist", () => {
    const prev = idleState({ phase: "armed", masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "DISARM" }, prev, 4, false);

    expect(result.state.phase).toBe("idle");
  });

  // ── 15. MOVE_LOOP swaps adjacent layers ────────────────────────────────
  it("swaps two layers and reassigns indices without touching the master", () => {
    const loops = [
      makeLoop({ id: "a", layerIndex: 0, startTrim: 0, endTrim: 3000 }),
      makeLoop({ id: "b", layerIndex: 1, startTrim: 1000, endTrim: 4000 }),
    ];
    const prev = idleState({ phase: "playing", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "MOVE_LOOP", id: "b", direction: -1 }, prev, 4, true);

    expect(result.rejected).toBeUndefined();
    expect(result.state.loops.map((l) => l.id)).toEqual(["b", "a"]);
    expect(result.state.loops.map((l) => l.layerIndex)).toEqual([0, 1]);
    // Position 0 changed hands — master re-anchors to the new root window.
    expect(result.state.masterDuration).toBe(3000);
    expect(result.effects.some((e) => e.type === "SAVE_MASTER")).toBe(true);
    expect(result.effects.some((e) => e.type === "SAVE_LOOPS")).toBe(true);
    expect(result.effects.some((e) => e.type === "START_CLOCK" || e.type === "STOP_CLOCK")).toBe(false);
  });

  it("no-ops silently at the stack edges", () => {
    const loops = [makeLoop({ id: "a", layerIndex: 0 }), makeLoop({ id: "b", layerIndex: 1 })];
    const prev = idleState({ phase: "playing", loops, masterDuration: 3000 });
    const top = reduceLoopIntent({ type: "MOVE_LOOP", id: "a", direction: -1 }, prev, 4, true);
    const bottom = reduceLoopIntent({ type: "MOVE_LOOP", id: "b", direction: 1 }, prev, 4, true);

    expect(top.rejected).toBeUndefined();
    expect(top.state.loops.map((l) => l.id)).toEqual(["a", "b"]);
    expect(bottom.rejected).toBeUndefined();
    expect(bottom.state.loops.map((l) => l.id)).toEqual(["a", "b"]);
  });

  // ── 16. DUPLICATE_LOOP appends a copy ──────────────────────────────────
  it("clones the loop with a new id on top", () => {
    const loops = [makeLoop({ id: "a", layerIndex: 0 }), makeLoop({ id: "b", layerIndex: 1 })];
    const prev = idleState({ phase: "finalized", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "DUPLICATE_LOOP", id: "a" }, prev, 4, true);

    expect(result.rejected).toBeUndefined();
    expect(result.state.loops).toHaveLength(3);
    const copy = result.state.loops[2];
    expect(copy.layerIndex).toBe(2);
    expect(copy.id).not.toBe("a");
    expect(copy.videoUri).toBe("file:///recording.mp4");
    expect(copy.startTrim).toBe(0);
    expect(result.effects.some((e) => e.type === "SAVE_LOOPS")).toBe(true);
  });

  it("rejects duplication at max layers", () => {
    const loops = [0, 1, 2, 3, 4].map((i) =>
      makeLoop({ id: `l${i}`, layerIndex: i })
    );
    const prev = idleState({ phase: "finalized", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "DUPLICATE_LOOP", id: "l0" }, prev, 4, true);

    expect(result.rejected).toBe(`Max ${MAX_LOOPS} layers reached`);
    expect(result.state.loops).toHaveLength(5);
  });

  // ── 17. RECORDING_FAILED parks the transport ─────────────────────────
  it("returns to idle when a first take aborts", () => {
    const prev = idleState({ phase: "recording", masterDuration: null });
    const result = reduceLoopIntent({ type: "RECORDING_FAILED" }, prev, 4, false);

    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("idle");
    expect(result.state.loops).toHaveLength(0);
  });

  it("returns to playing when an overdub take aborts", () => {
    const loops = [makeLoop()];
    const prev = idleState({ phase: "recording", loops, masterDuration: 3000 });
    const result = reduceLoopIntent({ type: "RECORDING_FAILED" }, prev, 4, true);

    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("playing");
    expect(result.state.loops).toHaveLength(1);
  });

  // ── 18. Freeplay workflow mode tests ──────────────────────────────────
  it("allows direct START_RECORDING from playing in freeplay mode and pauses the clock", () => {
    const prev = idleState({
      phase: "playing",
      transport: "running",
      loops: [makeLoop()],
      masterDuration: 3000,
    });
    const result = reduceLoopIntent(
      { type: "START_RECORDING", freeplay: true },
      prev,
      4,
      true
    );
    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("recording");
    expect(result.state.transport).toBe("paused");
    expect(result.effects).toContainEqual({ type: "STOP_CLOCK" });
  });

  it("routes first-take RECORDING_COMPLETE in freeplay mode to trimming with pendingLoop", () => {
    const prev = idleState({ phase: "recording", masterDuration: null });
    const result = reduceLoopIntent(
      {
        type: "RECORDING_COMPLETE",
        uri: "file:///free1.m4a",
        durationMs: 4000,
        rawDuration: 3950,
        waveformData: [0.2, 0.5],
        workflowMode: "freeplay",
      },
      prev,
      4,
      false
    );
    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("trimming");
    expect(result.state.loops).toHaveLength(0);
    expect(result.state.pendingLoop?.duration).toBe(3950);
  });

  it("routes subsequent RECORDING_COMPLETE in freeplay mode to browsing for modular trim/audition", () => {
    const prev = idleState({
      phase: "recording",
      loops: [makeLoop()],
      masterDuration: 3000,
    });
    const result = reduceLoopIntent(
      {
        type: "RECORDING_COMPLETE",
        uri: "file:///free2.m4a",
        durationMs: 5000,
        rawDuration: 4900,
        waveformData: [0.4, 0.7],
        workflowMode: "freeplay",
      },
      prev,
      4,
      true
    );
    expect(result.rejected).toBeUndefined();
    expect(result.state.phase).toBe("browsing");
    expect(result.state.transport).toBe("paused");
    expect(result.state.loops).toHaveLength(1);
    expect(result.state.pendingLoop?.duration).toBe(4900);
    expect(result.effects).toContainEqual({ type: "STOP_CLOCK" });
  });
});
