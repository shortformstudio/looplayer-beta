import { expect, test } from "@playwright/test";

/**
 * End-to-end verification of multi-layer overdub & zero-skip rerecord
 * across ALL five layers (Layer 1 + Layers 2, 3, 4, and 5) in real Chromium
 * with a live fake audio input stream.
 *
 * Verifies:
 *   1. Layer 1 records freely -> stops -> plays immediately (`voices === 1`).
 *   2. Layers 2, 3, 4, and 5 each:
 *      - while recording, display `recording-waveform-track` in `master-loop`
 *        mode representing the exact `masterDuration` set by Layer 1;
 *      - after stopping recording, ALL `N` layers play back together (`voices === N`)
 *        with unbroken master clock (`epochMs` unchanged, zero skipped beats).
 *   3. Clicking `rerecord` on Layers 2, 3, 4, and 5 (including mid-stack Layer 2
 *      when Layers 3–5 already exist, and Layer 5 at full 5-layer capacity):
 *      - (a) playback active after recording,
 *      - (b) choosing `rerecord` keeps all other layers playing with zero epoch skip,
 *      - (c) while recording redo, timing stays locked & `recording-waveform-track`
 *            shows `master-loop` + `rerecording=true`,
 *      - (d) after stopping redo, ALL layers (earlier + redone + subsequent) play
 *            together coherently with zero epoch skip.
 */

test.use({
  baseURL: process.env.E2E_BASE_URL || "http://localhost:8086",
  permissions: ["microphone", "camera"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  },
});

test("layers 2, 3, 4, and 5: master-length recording row, all-layer playback, and zero-skip rerecord", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await page.goto("/");
  await page.waitForFunction(() => Boolean((window as any).__looplayer), undefined, {
    timeout: 30_000,
  });

  // Start a new audio-first guided set from home if not already on /camera
  const newSetBtn = page.getByTestId("home-new-set").or(page.getByText(/new set/i).first());
  if (await newSetBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await newSetBtn.click();
    const startSetBtn = page
      .getByTestId("start-set-btn")
      .or(page.getByText(/start set|begin|record/i).first());
    if (await startSetBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await startSetBtn.click();
    }
  } else {
    await page.goto("/camera");
  }

  // Ensure we're on the camera/studio route
  await page.waitForSelector('[data-testid="record-button"]', { timeout: 20_000 });

  const readState = () =>
    page.evaluate(() => {
      const lp = (window as any).__looplayer;
      const mix = (window as any).__looplayerMix?.getSnapshot?.() ?? null;
      const tl = lp?.getTimeline?.() ?? null;
      return {
        phase: lp?.phase,
        loops: lp?.loops ?? 0,
        loopsDetail: lp?.loopsDetail ?? [],
        masterDuration: lp?.masterDuration ?? null,
        transport: lp?.transport,
        isGlobalPlaying: lp?.isGlobalPlaying,
        rerecordSlotIndex: lp?.rerecordSlotIndex ?? null,
        epochMs: tl?.epochMs ?? null,
        mix,
      };
    });

  // ── LAYER 1: open-ended free-length recording ──────────────────────────
  await page.getByTestId("record-button").click();
  await page.waitForFunction(
    () => (window as any).__looplayer?.phase === "recording",
    undefined,
    { timeout: 15_000 }
  );

  // Layer 1 recording track is in free-scroll mode
  const l1Track = page.getByTestId("recording-waveform-track");
  await expect(l1Track).toBeVisible({ timeout: 5_000 });
  expect(await l1Track.getAttribute("data-mode")).toBe("free-scroll");

  // Record ~1.8s for Layer 1
  await page.waitForTimeout(1800);
  await page.getByTestId("record-button").click();

  // Playback begins immediately after pressing stop
  await page.waitForFunction(
    () =>
      (window as any).__looplayer?.phase === "playing" &&
      (window as any).__looplayer?.loops === 1 &&
      (window as any).__looplayerMix?.getSnapshot?.()?.voiceCount === 1,
    undefined,
    { timeout: 15_000 }
  );

  const afterL1 = await readState();
  expect(afterL1.masterDuration).toBeGreaterThan(800);
  expect(afterL1.isGlobalPlaying).toBe(true);
  expect(afterL1.transport).toBe("running");
  expect(afterL1.mix?.voiceCount).toBe(1);
  const masterEpoch = afterL1.epochMs!;
  const masterDuration = afterL1.masterDuration!;

  const assertEpochUnbroken = (epochMs: number | null, label: string) => {
    expect(epochMs, `${label}: epochMs must exist`).not.toBeNull();
    // Exact monotonic epoch preservation (zero clock reset / skipped beat)
    expect(Math.abs((epochMs ?? 0) - masterEpoch), `${label}: epoch drifted`).toBeLessThan(2);
  };

  // ── LAYERS 2, 3, 4, 5: master-length silent metronome + all-layer playback ──
  for (let layerNum = 2; layerNum <= 5; layerNum++) {
    // Press record to arm for next Beat 1
    await page.getByTestId("record-button").click();

    // Wait for armed -> recording automatically at downbeat
    await page.waitForFunction(
      () => (window as any).__looplayer?.phase === "recording",
      undefined,
      { timeout: Math.max(12_000, masterDuration * 3) }
    );

    const duringRec = await readState();
    assertEpochUnbroken(duringRec.epochMs, `L${layerNum} during recording`);
    // All previous layers must still be playing uninterrupted while recording!
    expect(duringRec.mix?.voiceCount).toBe(layerNum - 1);

    // Master-length silent metronome row must be active with exact masterDuration
    const recTrack = page.getByTestId("recording-waveform-track");
    await expect(recTrack).toBeVisible({ timeout: 5_000 });
    expect(await recTrack.getAttribute("data-mode")).toBe("master-loop");
    expect(await recTrack.getAttribute("data-layer")).toBe(String(layerNum));
    expect(Number(await recTrack.getAttribute("data-master-duration"))).toBe(
      Math.round(masterDuration)
    );

    // Record ~1 full bar + small margin, then stop
    await page.waitForTimeout(Math.min(2500, Math.round(masterDuration * 0.85)));
    await page.getByTestId("record-button").click();

    // Wait for commit -> ALL N layers playing back together!
    await page.waitForFunction(
      (n) =>
        (window as any).__looplayer?.phase === "playing" &&
        (window as any).__looplayer?.loops === n &&
        (window as any).__looplayerMix?.getSnapshot?.()?.voiceCount === n,
      layerNum,
      { timeout: 15_000 }
    );

    const afterRec = await readState();
    assertEpochUnbroken(afterRec.epochMs, `L${layerNum} after stop`);
    expect(afterRec.masterDuration).toBe(masterDuration);
    expect(afterRec.isGlobalPlaying).toBe(true);
    expect(afterRec.transport).toBe("running");
    expect(afterRec.mix?.voiceCount).toBe(layerNum);
    expect(afterRec.mix?.voiceIds.sort()).toEqual(
      afterRec.loopsDetail.map((l: any) => l.id).sort()
    );
  }

  // ── RERECORD LAYERS 2, 3, 4, AND 5 AT FULL 5-LAYER STACK ────────────────
  // Verifies (a) playback active, (b) choosing rerecord keeps all other 4 layers
  // (including subsequent layers!) playing without skipping a beat, (c) recording
  // maintains exact timing, (d) post-redo playback includes ALL 5 layers!
  for (const targetLayerNum of [2, 3, 4, 5]) {
    const beforeRedo = await readState();
    expect(beforeRedo.loops).toBe(5);
    expect(beforeRedo.mix?.voiceCount).toBe(5);
    assertEpochUnbroken(beforeRedo.epochMs, `before redo L${targetLayerNum}`);

    const targetLoop = beforeRedo.loopsDetail[targetLayerNum - 1];
    const otherIds = beforeRedo.loopsDetail
      .filter((l: any) => l.id !== targetLoop.id)
      .map((l: any) => l.id)
      .sort();

    // Focus target layer via its badge, then click rerecord
    await page.getByTestId(`focus-badge-${targetLayerNum}`).click();
    await page.getByTestId("rerecord-focused-layer").click();

    // (b) Armed immediately — all other 4 layers keep playing, zero epoch skip
    await page.waitForFunction(
      () =>
        (window as any).__looplayer?.phase === "armed" ||
        (window as any).__looplayer?.phase === "recording",
      undefined,
      { timeout: 5_000 }
    );

    const duringArmed = await readState();
    assertEpochUnbroken(duringArmed.epochMs, `L${targetLayerNum} rerecord armed`);
    expect(duringArmed.loops).toBe(4);
    expect(duringArmed.mix?.voiceCount).toBe(4);
    expect(duringArmed.mix?.voiceIds.sort()).toEqual(otherIds);

    // (c) Wait for punch-in recording -> exact timing + master-loop rerecording row
    await page.waitForFunction(
      () => (window as any).__looplayer?.phase === "recording",
      undefined,
      { timeout: Math.max(12_000, masterDuration * 3) }
    );

    const duringRedoRec = await readState();
    assertEpochUnbroken(duringRedoRec.epochMs, `L${targetLayerNum} rerecord recording`);
    expect(duringRedoRec.mix?.voiceCount).toBe(4);
    expect(duringRedoRec.mix?.voiceIds.sort()).toEqual(otherIds);

    const redoTrack = page.getByTestId("recording-waveform-track");
    await expect(redoTrack).toBeVisible({ timeout: 5_000 });
    expect(await redoTrack.getAttribute("data-mode")).toBe("master-loop");
    expect(await redoTrack.getAttribute("data-rerecording")).toBe("true");
    expect(await redoTrack.getAttribute("data-layer")).toBe(String(targetLayerNum));

    // Record redo take, then stop
    await page.waitForTimeout(Math.min(2500, Math.round(masterDuration * 0.85)));
    await page.getByTestId("record-button").click();

    // (d) ALL 5 layers (earlier + redone + subsequent) play back together with zero skip!
    await page.waitForFunction(
      () =>
        (window as any).__looplayer?.phase === "playing" &&
        (window as any).__looplayer?.loops === 5 &&
        (window as any).__looplayerMix?.getSnapshot?.()?.voiceCount === 5,
      undefined,
      { timeout: 15_000 }
    );

    const afterRedo = await readState();
    assertEpochUnbroken(afterRedo.epochMs, `L${targetLayerNum} after redo stop`);
    expect(afterRedo.masterDuration).toBe(masterDuration);
    expect(afterRedo.loops).toBe(5);
    expect(afterRedo.mix?.voiceCount).toBe(5);
    // Redone layer sits back in its exact original slot with a brand-new ID
    expect(afterRedo.loopsDetail[targetLayerNum - 1].id).not.toBe(targetLoop.id);
    // Every other layer (earlier AND subsequent) kept its exact ID & order!
    const afterOtherIds = afterRedo.loopsDetail
      .filter((_: any, i: number) => i !== targetLayerNum - 1)
      .map((l: any) => l.id)
      .sort();
    expect(afterOtherIds).toEqual(otherIds);
    expect(afterRedo.mix?.voiceIds.sort()).toEqual(
      afterRedo.loopsDetail.map((l: any) => l.id).sort()
    );
  }

  expect(pageErrors).toEqual([]);
});
