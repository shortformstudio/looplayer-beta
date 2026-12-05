import { expect, test } from "@playwright/test";

/**
 * Deterministic loop-precision study, in a real browser, on the shipped math.
 *
 * Five layers, one constant-BPM metronome loop, one distinct note per layer
 * (440 · 554 · 659 · 880 · 1108 Hz). Each layer's buffer carries its note on
 * every beat. The scheduler under test is the app's own
 * `window.__looplayerClock.planMixStarts` — the exact function the web mix
 * engine calls — and the render is an OfflineAudioContext, so the measurement
 * is sample-exact with zero wall-clock involvement.
 *
 * What is asserted, per layer:
 *   • every note onset lands on the beat it was performed on (±2 ms);
 *   • the inter-onset interval is the beat exactly (±0.5 ms);
 *   • all five layers share the same onset grid — no layer drifts.
 */

const BPM = 120;
const BEAT_MS = 60_000 / BPM; // 500
const BEATS = 4;
const MASTER_MS = BEAT_MS * BEATS; // 2000
const LEAD_SEC = 0.06;
const NOTES = [440, 554.37, 659.25, 880, 1108.73];

test("clock matrix — five layers, five notes, one grid", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(
    () => Boolean((window as any).__looplayerClock),
    undefined,
    { timeout: 60_000 }
  );
  // Liveness: the state provider mounted and published its observation
  // surface — the clock matrix study runs against a live app, not a shell.
  await page.waitForFunction(
    () => Boolean((window as any).__looplayer),
    undefined,
    { timeout: 60_000 }
  );
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  const result = await page.evaluate(
    async ({ notes, masterMs, beatMs, beats, leadSec }) => {
      const clock = (window as any).__looplayerClock as {
        planMixStarts: (
          loops: Array<{ id: string; startTrim: number; endTrim: number }>,
          masterDurationMs: number,
          timeline: { epochMs: number; nowMs: number; masterDurationMs: number },
          audioNowSec: number,
          leadSec?: number
        ) => Array<{ id: string; startAtSec: number; offsetSec: number; startPhaseMs: number }>;
      };
      const sampleRate = 48000;
      /** a fixed, mid-loop phase — deliberately not a beat or a boundary */
      const nowMs = 1_234_567.5;
      const epochMs = nowMs - 1_234; // phase = 1234ms into the loop
      const loops = notes.map((_, i) => ({
        id: `layer-${i + 1}`,
        startTrim: 0,
        endTrim: masterMs,
      }));
      const timeline = { epochMs, nowMs, masterDurationMs: masterMs };
      const plans = clock.planMixStarts(loops, masterMs, timeline, 0, leadSec);

      /** the buffer: this layer's note on every beat of the master loop */
      const buildBuffer = (ctx: OfflineAudioContext, hz: number) => {
        const buf = ctx.createBuffer(1, Math.round((masterMs / 1000) * sampleRate), sampleRate);
        const data = buf.getChannelData(0);
        const pingSamples = Math.round(0.01 * sampleRate);
        for (let b = 0; b < beats; b++) {
          const at = Math.round(((b * beatMs) / 1000) * sampleRate);
          for (let i = 0; i < pingSamples && at + i < data.length; i++) {
            const env = Math.sin((Math.PI * i) / pingSamples);
            data[at + i] += Math.sin((2 * Math.PI * hz * i) / sampleRate) * 0.8 * env;
          }
        }
        return buf;
      };

      /** Sample-precise onset detection: the render contains one layer, so
       *  a rising edge through a small absolute threshold IS the note start. */
      const detectOnsets = (data: Float32Array) => {
        const onsets: number[] = [];
        const threshold = 0.02;
        const refractorySec = 0.05; // notes are 10ms, 500ms apart
        let last = -Infinity;
        for (let i = 0; i < data.length; i++) {
          const t = i / sampleRate;
          if (Math.abs(data[i]) >= threshold && t - last > refractorySec) {
            onsets.push(t);
            last = t;
          }
        }
        return onsets;
      };

      const out: Array<{
        layer: number;
        hz: number;
        startAtSec: number;
        startPhaseMs: number;
        onsets: number[];
        errorMs: number;
        intervalsMs: number[];
      }> = [];

      for (let i = 0; i < notes.length; i++) {
        const hz = notes[i];
        const plan = plans[i];
        const renderSec = plan.startAtSec + (masterMs / 1000) * 2;
        const ctx = new OfflineAudioContext(1, Math.round(renderSec * sampleRate), sampleRate);
        const src = ctx.createBufferSource();
        const buf = buildBuffer(ctx, hz);
        src.buffer = buf;
        src.loop = true;
        src.loopStart = 0;
        src.loopEnd = masterMs / 1000;
        src.connect(ctx.destination);
        src.start(plan.startAtSec, plan.offsetSec);
        const rendered = await ctx.startRendering();
        const onsets = detectOnsets(rendered.getChannelData(0));
        // expected: the first beat after the scheduled start
        const phaseAtStart = (((plan.startPhaseMs % masterMs) + masterMs) % masterMs);
        const toNextBeatMs =
          phaseAtStart % beatMs === 0 ? 0 : beatMs - (phaseAtStart % beatMs);
        const expected = [plan.startAtSec + toNextBeatMs / 1000];
        const errorMs = (onsets[0] - expected[0]) * 1000;
        const intervalsMs: number[] = [];
        for (let k = 1; k < onsets.length; k++) {
          intervalsMs.push((onsets[k] - onsets[k - 1]) * 1000);
        }
        out.push({
          layer: i + 1,
          hz,
          startAtSec: plan.startAtSec,
          startPhaseMs: plan.startPhaseMs,
          onsets,
          errorMs,
          intervalsMs,
        });
      }
      return { out, masterMs, beatMs };
    },
    { notes: NOTES, masterMs: MASTER_MS, beatMs: BEAT_MS, beats: BEATS, leadSec: LEAD_SEC }
  );

  // ── report ────────────────────────────────────────────────────────────
  console.log("per-layer onset study (constant 120 bpm, 4 beats/loop)");
  for (const layer of result.out) {
    console.log(
      `  layer ${layer.layer} · ${layer.hz.toFixed(2)} Hz · phase ${layer.startPhaseMs.toFixed(1)} ms · ` +
        `first onset ${(layer.onsets[0] * 1000).toFixed(2)} ms · ` +
        `error ${layer.errorMs.toFixed(3)} ms · intervals ${layer.intervalsMs
          .slice(0, 3)
          .map((v) => v.toFixed(2))
          .join(", ")} ms`
    );
  }

  expect(result.out).toHaveLength(5);
  expect(pageErrors).toEqual([]);
  for (const layer of result.out) {
    expect(layer.onsets.length).toBeGreaterThanOrEqual(3);
    // every note returns where it was performed
    expect(Math.abs(layer.errorMs)).toBeLessThan(2);
    // the grid holds across the loop seam
    for (const interval of layer.intervalsMs) {
      expect(Math.abs(interval - result.beatMs)).toBeLessThan(0.5);
    }
  }
  // all five layers share one phase — no layer drifts against another
  const phases = result.out.map((l) => l.startPhaseMs);
  for (const p of phases) expect(Math.abs(p - phases[0])).toBeLessThan(1e-6);
  const firstOnsets = result.out.map((l) => l.onsets[0]);
  const spread = Math.max(...firstOnsets) - Math.min(...firstOnsets);
  expect(spread * 1000).toBeLessThan(1);
});
