import {
  buildCompositionManifest,
  validateCompositionManifest,
} from "@/lib/compositionManifest";
import type { Loop } from "@/lib/loopTypes";
import {
  computeCompositionTailMs,
  computeLayerTailMs,
  connectOfflineLayerGraph,
  foldTailIntoLoop,
  generateSeededSpaceChannels,
  LOOPLAYER_SPACE_SECONDS,
  LOOPLAYER_SPACE_SEED,
  normalizeLayerFx,
  sanitizeLoopRepeat,
  softLimitChannelInPlace,
  tileLoopChannel,
} from "@/utils/spaceImpulse";

function makeLoop(overrides: Partial<Loop> = {}): Loop {
  return {
    id: "loop-1",
    videoUri: "file:///tmp/take1.wav",
    duration: 2000,
    startTrim: 0,
    endTrim: 2000,
    waveformData: [0.5, 0.7],
    layerIndex: 0,
    volume: 0.9,
    muted: false,
    videoOpacity: 1,
    fullRecordingUri: "file:///tmp/take1.wav",
    fullRecordingDuration: 2000,
    bracketStartMs: 0,
    ...overrides,
  };
}

describe("Deliberation 19 — Seeded Space Impulse, Circular Tail Folding & Social Loop Multiplier", () => {
  it("generates bit-identical stereo impulse channels across repeated calls with the canonical seed", () => {
    const [l1, r1] = generateSeededSpaceChannels(48000, LOOPLAYER_SPACE_SECONDS, LOOPLAYER_SPACE_SEED);
    const [l2, r2] = generateSeededSpaceChannels(48000, LOOPLAYER_SPACE_SECONDS, LOOPLAYER_SPACE_SEED);

    expect(l1.length).toBe(Math.floor(48000 * LOOPLAYER_SPACE_SECONDS));
    expect(r1.length).toBe(l1.length);

    // Must be bit-identical across runs (export == live performance reproducibility)
    for (let i = 0; i < l1.length; i += 37) {
      expect(l1[i]).toBe(l2[i]);
      expect(r1[i]).toBe(r2[i]);
    }
    // Stereo decorrelation: left and right channels must NOT be identical mono copies
    let diffEnergy = 0;
    for (let i = 0; i < 2048; i++) {
      diffEnergy += Math.abs(l1[i] - r1[i]);
    }
    expect(diffEnergy).toBeGreaterThan(100);
    // Exponential decay: head energy >>> tail energy
    let headRms = 0;
    let tailRms = 0;
    for (let i = 0; i < 2000; i++) headRms += l1[i] * l1[i];
    for (let i = l1.length - 2000; i < l1.length; i++) tailRms += l1[i] * l1[i];
    expect(headRms).toBeGreaterThan(tailRms * 1000);
  });

  it("computes accurate -60 dB FX tail durations for dry, space, echo, and space+echo", () => {
    expect(computeLayerTailMs(undefined)).toBe(0);
    expect(computeLayerTailMs({ preset: "dry", mix: 0.8 })).toBe(0);
    expect(computeLayerTailMs({ preset: "space", mix: 0 })).toBe(0);

    // Space alone = 2200 ms
    expect(computeLayerTailMs({ preset: "space", mix: 0.45 })).toBe(2200);

    // Single-tap echo (feedback = 0, delay = 300 ms) = 300 ms
    expect(computeLayerTailMs({ preset: "echo", delayMs: 300, feedback: 0, mix: 0.4 })).toBe(300);

    // Multi-tap feedback echo (feedback = 0.5, delay = 250 ms): 0.5^10 < 0.001 -> 10 * 250 = 2500 ms
    const fbTail = computeLayerTailMs({ preset: "echo", delayMs: 250, feedback: 0.5, mix: 0.4 });
    expect(fbTail).toBe(2500);

    // space+echo takes parallel max
    const bothTail = computeLayerTailMs({
      preset: "space+echo",
      delayMs: 250,
      feedback: 0.5,
      mix: 0.4,
    });
    expect(bothTail).toBe(2500);

    // Muted layers contribute 0 tail to composition
    expect(
      computeCompositionTailMs([
        { muted: true, volume: 1, fx: { preset: "space+echo", delayMs: 500, feedback: 0.8, mix: 0.8 } },
        { muted: false, volume: 0.8, fx: { preset: "dry" } },
      ])
    ).toBe(0);
  });

  it("folds reverb/echo tail energy seamlessly into the loop head (LTI periodic steady-state equivalence)", () => {
    // Prove mathematically that folding 1 pass + tail modulo L equals the steady-state cycle
    // of playing an infinite loop through an LTI impulse response h!
    const L = 16;
    const x = new Float32Array(L);
    x[0] = 0.5;
    x[11] = -0.4;
    x[14] = 0.7; // late-bar transient whose reverb tail spills across the bar line!

    // Synthetic 25-sample reverb/delay impulse (longer than L so it wraps across 2 bar boundaries!)
    const h = new Float32Array(25);
    for (let k = 0; k < h.length; k++) {
      h[k] = 0.25 * Math.pow(0.82, k);
    }

    // 1. Single-pass linear convolution of x with h (length L + h.length - 1)
    const singlePass = new Float32Array(L + h.length);
    for (let n = 0; n < L; n++) {
      for (let k = 0; k < h.length; k++) {
        singlePass[n + k] += x[n] * h[k];
      }
    }
    const folded = foldTailIntoLoop(singlePass, L);

    // 2. Brute-force 6-cycle continuous performance through h, sampling cycle #5 (steady state)
    const cycles = 6;
    const perfIn = new Float32Array(L * cycles);
    for (let c = 0; c < cycles; c++) perfIn.set(x, c * L);
    const perfOut = new Float32Array(perfIn.length + h.length);
    for (let n = 0; n < perfIn.length; n++) {
      for (let k = 0; k < h.length; k++) {
        perfOut[n + k] += perfIn[n] * h[k];
      }
    }
    const steadyCycle = perfOut.subarray(4 * L, 5 * L);

    // Null test: folded single-pass vs live steady-state cycle must agree to < 1e-6!
    for (let i = 0; i < L; i++) {
      expect(Math.abs(folded[i] - steadyCycle[i])).toBeLessThan(1e-6);
    }
    // And sample 0 MUST carry non-zero reverb tail energy from sample 14's late-bar hit!
    expect(Math.abs(folded[0] - x[0] * h[0])).toBeGreaterThan(0.01);
  });

  it("leaves dry samples within [-0.85, 0.85] sample-identical (0 distortion) while soft-limiting hot sums", () => {
    const dry = new Float32Array([-0.84, -0.4, 0, 0.25, 0.85]);
    const orig = new Float32Array(dry);
    softLimitChannelInPlace(dry);
    for (let i = 0; i < dry.length; i++) {
      expect(dry[i]).toBe(orig[i]);
    }

    const hot = new Float32Array([1.05, 1.45, -1.6]);
    softLimitChannelInPlace(hot);
    expect(hot[0]).toBeGreaterThan(0.85);
    expect(hot[0]).toBeLessThan(hot[1]); // smooth monotonic compression curve, not a hard brickwall!
    expect(hot[1]).toBeLessThan(1.0);
    expect(hot[2]).toBeGreaterThan(-1.0);
    expect(hot[2]).toBeLessThan(-0.85);
  });

  it("tiles 1x, 4x, and 8x social loop multipliers with phase-continuous boundaries", () => {
    expect(sanitizeLoopRepeat(undefined)).toBe(1);
    expect(sanitizeLoopRepeat(2)).toBe(1);
    expect(sanitizeLoopRepeat(4)).toBe(4);
    expect(sanitizeLoopRepeat(8)).toBe(8);

    const cycle = new Float32Array([0.1, 0.2, -0.3, 0.4]);
    const tiled4 = tileLoopChannel(cycle, 4);
    expect(tiled4.length).toBe(16);
    for (let rep = 0; rep < 4; rep++) {
      for (let i = 0; i < 4; i++) {
        expect(tiled4[rep * 4 + i]).toBeCloseTo(cycle[i], 6);
      }
    }

    const tiled8 = tileLoopChannel(cycle, 8);
    expect(tiled8.length).toBe(32);
  });

  it("wires identical Web Audio FX graph topology for dry, space, echo, and space+echo", () => {
    // Mock BaseAudioContext graph wiring to verify exact node connections matching webAudioGraph.ts
    const connections: string[] = [];
    const makeNode = (name: string, extra: Record<string, unknown> = {}) => ({
      _name: name,
      connect(target: { _name: string }) {
        connections.push(`${name}->${target._name}`);
      },
      ...extra,
    });

    let gainCount = 0;
    const mockCtx = {
      createGain: () => {
        gainCount += 1;
        return makeNode(`gain${gainCount}`, { gain: { value: 1 } });
      },
      createBiquadFilter: () =>
        makeNode("lowpass", { type: "lowpass", frequency: { value: 3200 }, Q: { value: 0.6 } }),
      createDelay: () => makeNode("delay", { delayTime: { value: 0.26 } }),
      createConvolver: () => makeNode("convolver", { buffer: null }),
    } as unknown as BaseAudioContext;

    const src = makeNode("src") as unknown as AudioNode;
    const dest = makeNode("dest") as unknown as AudioNode;
    const impulse = { length: 105600 } as unknown as AudioBuffer;

    // 1. Dry path: src -> gain1 -> dest
    connectOfflineLayerGraph(mockCtx, src, dest, 0.85, { preset: "dry" }, impulse);
    expect(connections).toEqual(["src->gain1", "gain1->dest"]);

    // 2. Full space+echo path: src -> gain -> lowpass -> dest + parallel echo feedback + parallel convolver
    connections.length = 0;
    gainCount = 0;
    connectOfflineLayerGraph(
      mockCtx,
      src,
      dest,
      0.8,
      { preset: "space+echo", filterHz: 2800, delayMs: 320, feedback: 0.45, mix: 0.4 },
      impulse
    );
    expect(connections).toEqual([
      "src->gain1",
      "gain1->lowpass",
      "lowpass->dest",
      "lowpass->delay",
      "delay->gain2",
      "gain2->dest",
      "delay->gain3",
      "gain3->delay",
      "lowpass->convolver",
      "convolver->gain4",
      "gain4->dest",
    ]);

    expect(normalizeLayerFx({ preset: "space+echo", feedback: 5, mix: -1 }).feedback).toBe(0.9);
    expect(normalizeLayerFx({ preset: "space+echo", feedback: 5, mix: -1 }).mix).toBe(0);
  });

  it("embeds loopRepeat, totalDurationMs, and active LayerFx into CompositionManifest", () => {
    const loops = [
      makeLoop({
        layerIndex: 0,
        fx: { preset: "space+echo", filterHz: 3200, delayMs: 280, feedback: 0.4, mix: 0.42 },
      }),
      makeLoop({
        id: "loop-2",
        layerIndex: 1,
        fx: { preset: "dry" },
      }),
    ];
    const manifest = buildCompositionManifest(loops, 2000, undefined, 4);
    expect(manifest.loopRepeat).toBe(4);
    expect(manifest.totalDurationMs).toBe(8000);
    expect(manifest.layers[0].fx?.preset).toBe("space+echo");
    expect(manifest.layers[1].fx).toBeUndefined();
    expect(validateCompositionManifest(manifest)).toBe(true);

    // Invalid repeat value is rejected by validator
    expect(validateCompositionManifest({ ...manifest, loopRepeat: 3 })).toBe(false);
  });
});
