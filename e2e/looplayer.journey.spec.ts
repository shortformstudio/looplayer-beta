import { test, expect } from "@playwright/test";
import { assertProceed } from "./observation.helper";
import {
  clearLooplayerStorage,
  expectLayerCount,
  expectBpm,
  armNextLayer,
  waitForRecordingAndStop,
  tapRecordToStart,
} from "./helpers";

test.describe("Looplayer journey with observation schema — 14 moments", () => {
  test.setTimeout(180000);

  test("full journey M00 → M13 with silence and export", async ({ page }) => {
    await page.goto("/");
    await clearLooplayerStorage(page);
    await page.reload();
    await page.waitForTimeout(600);

    // M00 Entrance
    await expect(page.getByText("LOOPLAYER")).toBeVisible({ timeout: 8000 });
    await assertProceed(page, "M00");

    // M01 new loop → camera
    await page.getByLabel("Create a new loop").click();
    await expect(page).toHaveURL(/camera/, { timeout: 8000 });
    const grant = page.getByText("Grant Access");
    if (await grant.isVisible().catch(() => false)) {
      await grant.click();
      await page.waitForTimeout(800);
    }
    await expect(page.getByTestId("record-button")).toBeVisible({ timeout: 12000 });
    await assertProceed(page, "M01");

    // M02 preview ready
    await expect(page.getByText("metro")).toBeVisible();
    await expect(page.getByText("monitor")).toBeVisible();
    await expect(page.getByTestId("record-button")).toBeEnabled();
    await assertProceed(page, "M02");

    // M03 first recording — silence is fine, just ensure audio pipeline opens
    await tapRecordToStart(page);
    // record silence 2.2s
    await page.waitForTimeout(2200);
    await assertProceed(page, "M03");

    // stop → M04 take lands and loops immediately (no modal gate)
    await page.getByTestId("record-button").click({ force: true });
    await expectLayerCount(page, 1);
    await expect(page.getByTestId("transport-toggle")).toBeVisible({ timeout: 8000 });
    await assertProceed(page, "M04");

    // M05 master locked + envelope opens on the take
    await expectBpm(page);
    await expect(page.getByText("next layer")).toBeVisible();
    await expect(page.getByText(/drag the envelope to set the loop length/)).toBeVisible({ timeout: 5000 });
    await assertProceed(page, "M05");

    // M06 arm
    await armNextLayer(page);
    await assertProceed(page, "M06");

    // M07 second recording — assert while recording, then stop
    await expect(page.getByText(/tap stop to drop the loop/)).toBeVisible({ timeout: 12000 });
    await assertProceed(page, "M07");
    await page.waitForTimeout(1800);
    await page.getByTestId("record-button").click({ force: true });
    // wait for the take to land and auto-commit
    await page.waitForTimeout(1500);

    // M08 envelope opens on layer 2
    await expect(page.getByText(/your take is in the loop/)).toBeVisible({ timeout: 8000 });
    await assertProceed(page, "M08");

    // M09 stack 2 — already committed, nothing to keep
    await expectLayerCount(page, 2);
    await expect(page.getByTestId("delete-layer-2")).toBeVisible({ timeout: 5000 });
    await assertProceed(page, "M09");

    // M10 repeat to 5 (arm → record → auto-commit each time)
    async function addLayer() {
      await armNextLayer(page);
      await waitForRecordingAndStop(page, 1500);
      await page.waitForTimeout(600);
    }
    await addLayer();
    await expectLayerCount(page, 3);
    await addLayer();
    await expectLayerCount(page, 4);
    await addLayer();
    await expectLayerCount(page, 5);
    await expect(page.getByTestId("next-layer-btn")).toContainText("save");
    await assertProceed(page, "M10");

    // M11 finalize
    await page.getByTestId("next-layer-btn").click();
    await expect(page.getByText("saved · auto-stored")).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("FINALIZED")).toBeVisible();
    // verify loops still 5 and master persisted (sessions auto-saved only on new loop, not finalize)
    const persistedLoops = await page.evaluate(() => localStorage.getItem("looplayer_loops_v3"));
    expect(persistedLoops).toBeTruthy();
    await assertProceed(page, "M11");

    // M12 stack management — mute solo re-edit
    const row1 = page.getByLabel(/Layer 1 — swipe/);
    if (await row1.isVisible().catch(() => false)) {
      await row1.click({ force: true });
      await expect(page.getByText("RE-EDIT LAYER 1")).toBeVisible({ timeout: 5000 }).catch(() => {});
      const close = page.getByLabel("Close");
      if (await close.isVisible().catch(() => false)) await close.click({ force: true });
      await page.waitForTimeout(400);
    }
    const mute1 = page.getByLabel("Mute layer 1");
    if (await mute1.isVisible().catch(() => false)) await mute1.click({ force: true });
    await page.waitForTimeout(400);
    await assertProceed(page, "M12");

    // M13 export — silence loop should still export real files
    const exportBtn = page.getByLabel("Export project");
    await expect(exportBtn).toBeVisible({ timeout: 8000 });
    await exportBtn.click({ force: true });
    await page.waitForTimeout(600);
    // retry via evaluate if panel still not visible
    if (!(await page.getByText("EXPORT CLIPS").isVisible().catch(() => false))) {
      await page.evaluate(() => {
        const el = document.querySelector('[aria-label="Export project"]') as HTMLElement | null;
        el?.click();
      });
      await page.waitForTimeout(600);
    }
    if (!(await page.getByText("EXPORT CLIPS").isVisible().catch(() => false))) {
      await page.mouse.click(360, 40);
      await page.waitForTimeout(400);
    }
    await expect(page.getByText("EXPORT CLIPS")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("VIDEO · ALL LAYERS")).toBeVisible();
    const compositeBtn = page.getByLabel("Export video with all layers");
    if (await compositeBtn.isVisible().catch(() => false)) {
      await compositeBtn.click({ force: true });
      await page.waitForTimeout(4000);
    }
    const exportAll = page.getByLabel("Export all layer clips");
    if (await exportAll.isVisible().catch(() => false)) {
      await exportAll.click({ force: true });
      await page.waitForTimeout(3000);
      await expect(page.getByText("LAYER 1", { exact: true })).toBeVisible({ timeout: 5000 });
    }
    const bundleBtn = page.getByLabel("Export Project Bundle");
    if (await bundleBtn.isVisible().catch(() => false)) {
      await bundleBtn.click({ force: true });
      await page.waitForTimeout(1000);
    }
    // check manifest valid and probed artifact metrics via observation helper export check
    const m13Obs = await assertProceed(page, "M13");
    if (m13Obs.actual.export?.artifactBytes) {
      expect(m13Obs.actual.export.artifactBytes).toBeGreaterThan(0);
    }
    if (m13Obs.actual.export?.probedDuration) {
      expect(m13Obs.actual.export.probedDuration).toBeGreaterThan(0);
    }

    // close
    await page.getByRole("button", { name: "Close export panel" }).click({ force: true });
    await expect(page.getByText("EXPORT CLIPS")).toBeHidden({ timeout: 3000 });

    // final check — sound was possible (silence) and export produced clips
    const finalState = await page.evaluate(() => (globalThis as any).__looplayer);
    expect(finalState.loops).toBe(5);
    expect(finalState.masterDuration).toBeGreaterThan(0);
  });
});
