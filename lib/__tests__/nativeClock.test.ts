import {
  clockNowMs,
  getNativeClockStatus,
  startNativeTimeline,
  stopNativeTimeline,
  subscribeLoopBoundaries,
  syncNativeTimeline,
} from "../nativeClock";

describe("nativeClock — js fallback (no native module present)", () => {
  it("reports why the native path is inactive", () => {
    expect(getNativeClockStatus()).toEqual({
      active: false,
      reason: "no-module",
    });
  });

  it("keeps the js domain exactly — no anchor drift against performance.now()", () => {
    const before = performance.now();
    const read = clockNowMs();
    const after = performance.now();
    expect(read).toBeGreaterThanOrEqual(before - 1);
    expect(read).toBeLessThanOrEqual(after + 1);
  });

  it("is monotonic across reads", () => {
    const a = clockNowMs();
    const b = clockNowMs();
    expect(b).toBeGreaterThanOrEqual(a);
    expect(Number.isFinite(b)).toBe(true);
  });

  it("arms, syncs, and stops the timeline as no-ops instead of throwing", () => {
    expect(() => startNativeTimeline(4000, clockNowMs(), 150)).not.toThrow();
    expect(() => syncNativeTimeline(4000, clockNowMs())).not.toThrow();
    expect(() => stopNativeTimeline()).not.toThrow();
    expect(() => startNativeTimeline(0, clockNowMs(), 150)).not.toThrow();
  });

  it("hands back a working unsubscribe where no emitter exists", () => {
    const unsubscribe = subscribeLoopBoundaries(() => {
      throw new Error("must never fire without the module");
    });
    expect(typeof unsubscribe).toBe("function");
    expect(() => unsubscribe()).not.toThrow();
  });
});
