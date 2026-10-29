import {
  buildCompositionManifest,
  validateCompositionManifest,
  defaultLayerOpacity,
  COMPOSITION_VERSION,
} from "@/lib/compositionManifest";
import type { Loop } from "@/lib/loopTypes";

function makeLoop(overrides?: Partial<Loop>): Loop {
  return {
    id: "loop-1",
    videoUri: "file:///rec.mp4",
    duration: 5000,
    startTrim: 1000,
    endTrim: 4000,
    waveformData: [],
    layerIndex: 0,
    volume: 1,
    muted: false,
    videoOpacity: 0.85,
    fullRecordingUri: "file:///rec.mp4",
    fullRecordingDuration: 5000,
    bracketStartMs: 1000,
    ...overrides,
  };
}

describe("compositionManifest", () => {
  it("builds a valid manifest from committed loops, root first", () => {
    const loops = [
      makeLoop({ id: "root", layerIndex: 0, startTrim: 100, endTrim: 3100 }),
      makeLoop({ id: "top", layerIndex: 1, startTrim: 200, endTrim: 3200 }),
    ];
    const m = buildCompositionManifest(loops, 3000);

    expect(m.app).toBe("Looplayer");
    expect(m.kind).toBe("composition");
    expect(m.version).toBe(COMPOSITION_VERSION);
    expect(m.masterDurationMs).toBe(3000);
    expect(m.layers).toHaveLength(2);
    expect(m.layers[0].layerIndex).toBe(0);
    expect(m.layers[1].layerIndex).toBe(1);
    expect(m.layers[0].startTrimMs).toBe(100);
    expect(m.layers[1].startTrimMs).toBe(200);
  });

  it("folds mute into volume and clamps opacity", () => {
    const m = buildCompositionManifest(
      [
        makeLoop({ id: "m", layerIndex: 0, muted: true, volume: 0.8 }),
        makeLoop({ id: "o", layerIndex: 1, videoOpacity: 7 }),
      ],
      3000
    );
    expect(m.layers[0].volume).toBe(0);
    expect(m.layers[1].opacity).toBe(1);
  });

  it("validates the built manifest and rejects garbage", () => {
    const good = buildCompositionManifest([makeLoop()], 3000);
    expect(validateCompositionManifest(good)).toBe(true);

    expect(validateCompositionManifest({ ...good, version: 1 })).toBe(false);
    expect(
      validateCompositionManifest({
        ...good,
        layers: [{ ...good.layers[0], startTrimMs: -5 }],
      })
    ).toBe(false);
    expect(
      validateCompositionManifest({
        ...good,
        layers: [{ ...good.layers[0], endTrimMs: good.layers[0].startTrimMs }],
      })
    ).toBe(false);
    expect(
      validateCompositionManifest({
        ...good,
        layers: [{ ...good.layers[0], volume: 2 }],
      })
    ).toBe(false);
    expect(validateCompositionManifest(null)).toBe(false);
    expect(validateCompositionManifest({ app: "Other", kind: "composition" })).toBe(false);
  });

  it("ranks default opacity so the newest layer sits on top", () => {
    expect(defaultLayerOpacity(2, 3)).toBe(1);
    expect(defaultLayerOpacity(0, 3)).toBeLessThan(defaultLayerOpacity(1, 3));
  });
});
