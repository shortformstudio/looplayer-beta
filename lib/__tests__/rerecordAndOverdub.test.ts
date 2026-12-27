import {
  reduceLoopIntent,
  type MachineState,
  MAX_LOOPS,
} from "../loopMachine";

function emptyState(): MachineState {
  return {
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
  };
}

function recordLayer1(durationMs = 3200): MachineState {
  let r = reduceLoopIntent({ type: "START_RECORDING" }, emptyState(), 4, false);
  expect(r.rejected).toBeUndefined();
  r = reduceLoopIntent(
    {
      type: "RECORDING_COMPLETE",
      uri: "blob:layer-1",
      durationMs,
      rawUri: "blob:layer-1",
      rawDuration: durationMs,
      waveformData: [0.4, 0.8],
    },
    r.state,
    4,
    false
  );
  expect(r.rejected).toBeUndefined();
  expect(r.state.phase).toBe("playing");
  expect(r.state.transport).toBe("running");
  expect(r.state.masterDuration).toBe(durationMs);
  expect(r.state.loops).toHaveLength(1);
  return r.state;
}

function overdubNextLayer(state: MachineState, uri: string): MachineState {
  const md = state.masterDuration!;
  const prevLen = state.loops.length;

  // Arm while clock keeps running
  let r = reduceLoopIntent({ type: "ARM" }, state, 4, true);
  expect(r.rejected).toBeUndefined();
  expect(r.state.phase).toBe("armed");
  expect(r.state.transport).toBe("running");
  expect(r.effects.some((e) => e.type === "STOP_CLOCK")).toBe(false);

  // Start recording — clock stays running
  r = reduceLoopIntent({ type: "START_RECORDING" }, r.state, 4, true);
  expect(r.rejected).toBeUndefined();
  expect(r.state.phase).toBe("recording");
  expect(r.state.transport).toBe("running");
  expect(r.effects.some((e) => e.type === "STOP_CLOCK")).toBe(false);

  // Complete recording — all layers play together with continuous epoch
  r = reduceLoopIntent(
    {
      type: "RECORDING_COMPLETE",
      uri,
      durationMs: md,
      rawUri: uri,
      rawDuration: md,
      waveformData: [0.5, 0.9],
      boundaryOffsetMs: 0,
    },
    r.state,
    4,
    true
  );
  expect(r.rejected).toBeUndefined();
  expect(r.state.phase).toBe("playing");
  expect(r.state.transport).toBe("running");
  expect(r.state.loops).toHaveLength(prevLen + 1);
  expect(r.state.masterDuration).toBe(md);
  expect(r.effects.some((e) => e.type === "STOP_CLOCK")).toBe(false);
  expect(
    r.effects.some(
      (e) => e.type === "START_CLOCK" && e.keepRunningEpoch === true
    )
  ).toBe(true);

  return r.state;
}

describe("multi-layer overdub & zero-skip rerecord (layers 2, 3, 4, 5)", () => {
  it("records layers 1..5 sequentially with unbroken clock and full playback after every stop", () => {
    let st = recordLayer1(3200);
    for (let layerNum = 2; layerNum <= MAX_LOOPS; layerNum++) {
      st = overdubNextLayer(st, `blob:layer-${layerNum}`);
      expect(st.loops.map((l) => l.layerIndex)).toEqual(
        Array.from({ length: layerNum }, (_, i) => i)
      );
      expect(st.masterDuration).toBe(3200);
    }
    expect(st.loops).toHaveLength(5);
  });

  it.each([2, 3, 4, 5])(
    "rerecords layer %i immediately after recording without skipping a beat",
    (layerNum) => {
      let st = recordLayer1(3000);
      for (let i = 2; i <= layerNum; i++) {
        st = overdubNextLayer(st, `blob:layer-${i}`);
      }

      const target = st.loops[layerNum - 1];
      const survivingIds = st.loops.filter((l) => l.id !== target.id).map((l) => l.id);

      // (b) Choose rerecord — surviving layers stay untouched & clock never stops
      let r = reduceLoopIntent({ type: "RERECORD_LAYER", id: target.id }, st, 4, true);
      expect(r.rejected).toBeUndefined();
      expect(r.state.phase).toBe("armed");
      expect(r.state.transport).toBe("running");
      expect(r.state.masterDuration).toBe(3000);
      expect(r.state.rerecordSlotIndex).toBe(layerNum - 1);
      expect(r.state.loops.map((l) => l.id)).toEqual(survivingIds);
      expect(r.effects.some((e) => e.type === "STOP_CLOCK")).toBe(false);

      // (c) Start recording redone take — clock stays running uninterrupted
      r = reduceLoopIntent({ type: "START_RECORDING" }, r.state, 4, true);
      expect(r.rejected).toBeUndefined();
      expect(r.state.phase).toBe("recording");
      expect(r.state.transport).toBe("running");
      expect(r.effects.some((e) => e.type === "STOP_CLOCK")).toBe(false);

      // (d) Stop recording redone take — replaces slot in-place, all layers play together
      r = reduceLoopIntent(
        {
          type: "RECORDING_COMPLETE",
          uri: `blob:layer-${layerNum}-redo`,
          durationMs: 3000,
          rawUri: `blob:layer-${layerNum}-redo`,
          rawDuration: 3000,
          waveformData: [0.6, 0.7],
          boundaryOffsetMs: 0,
        },
        r.state,
        4,
        true
      );
      expect(r.rejected).toBeUndefined();
      expect(r.state.phase).toBe("playing");
      expect(r.state.transport).toBe("running");
      expect(r.state.masterDuration).toBe(3000);
      expect(r.state.rerecordSlotIndex).toBeNull();
      expect(r.state.rerecordBackupLoop).toBeNull();
      expect(r.state.loops).toHaveLength(layerNum);
      expect(r.state.loops[layerNum - 1].videoUri).toBe(`blob:layer-${layerNum}-redo`);
      expect(r.state.loops[layerNum - 1].layerIndex).toBe(layerNum - 1);
      // Old blob revoked
      expect(
        r.effects.some((e) => e.type === "REVOKE_BLOB" && e.uri === target.videoUri)
      ).toBe(true);
      // Continuous running epoch preserved
      expect(
        r.effects.some(
          (e) => e.type === "START_CLOCK" && e.keepRunningEpoch === true
        )
      ).toBe(true);
    }
  );

  it.each([2, 3, 4, 5])(
    "rerecording layer %i inside a full 5-layer stack preserves all earlier AND subsequent layers",
    (layerNum) => {
      let st = recordLayer1(2800);
      for (let i = 2; i <= 5; i++) {
        st = overdubNextLayer(st, `blob:l${i}`);
      }
      expect(st.loops).toHaveLength(5);

      const idx = layerNum - 1;
      const target = st.loops[idx];
      const beforeIds = st.loops.slice(0, idx).map((l) => l.id);
      const afterIds = st.loops.slice(idx + 1).map((l) => l.id);

      // Rerecord works even when stack is at MAX_LOOPS (5)!
      let r = reduceLoopIntent({ type: "RERECORD_LAYER", id: target.id }, st, 4, true);
      expect(r.rejected).toBeUndefined();
      expect(r.state.phase).toBe("armed");
      expect(r.state.loops.map((l) => l.id)).toEqual([...beforeIds, ...afterIds]);
      expect(r.effects.some((e) => e.type === "STOP_CLOCK")).toBe(false);

      r = reduceLoopIntent({ type: "START_RECORDING" }, r.state, 4, true);
      expect(r.rejected).toBeUndefined();

      r = reduceLoopIntent(
        {
          type: "RECORDING_COMPLETE",
          uri: `blob:l${layerNum}-redone`,
          durationMs: 2800,
          rawUri: `blob:l${layerNum}-redone`,
          rawDuration: 2800,
          waveformData: [0.3, 0.9],
          boundaryOffsetMs: 0,
        },
        r.state,
        4,
        true
      );
      expect(r.rejected).toBeUndefined();
      expect(r.state.loops).toHaveLength(5);
      // Exact slot preservation: earlier layers, redone layer, AND all subsequent layers
      expect(r.state.loops.slice(0, idx).map((l) => l.id)).toEqual(beforeIds);
      expect(r.state.loops[idx].videoUri).toBe(`blob:l${layerNum}-redone`);
      expect(r.state.loops.slice(idx + 1).map((l) => l.id)).toEqual(afterIds);
      expect(r.state.loops.map((l) => l.layerIndex)).toEqual([0, 1, 2, 3, 4]);
      expect(r.state.phase).toBe("playing");
      expect(r.state.transport).toBe("running");
      expect(r.state.masterDuration).toBe(2800);
    }
  );

  it("restores the backed-up layer cleanly on DISARM during rerecord without skipping a beat", () => {
    let st = recordLayer1(2500);
    st = overdubNextLayer(st, "blob:l2");
    st = overdubNextLayer(st, "blob:l3");
    const l2 = st.loops[1];

    let r = reduceLoopIntent({ type: "RERECORD_LAYER", id: l2.id }, st, 4, true);
    expect(r.state.phase).toBe("armed");
    expect(r.state.loops).toHaveLength(2);

    r = reduceLoopIntent({ type: "DISARM" }, r.state, 4, true);
    expect(r.state.phase).toBe("playing");
    expect(r.state.transport).toBe("running");
    expect(r.state.loops).toHaveLength(3);
    expect(r.state.loops[1].id).toBe(l2.id);
    expect(r.effects.some((e) => e.type === "STOP_CLOCK")).toBe(false);
  });
});
