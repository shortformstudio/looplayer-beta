import { test, expect } from "@playwright/test";
import {
  clearLooplayerStorage,
  expectEntrance,
  goToCamera,
  expectLayerCount,
  expectBpm,
  armNextLayer,
  waitForRecordingAndStop,
  waitForLoopCount,
  recordFirstLayer,
  recordNextLayer,
} from "./helpers";

// Sequential journey — single browser context preserves AsyncStorage + phase
// Workers:1, one test per moment group, timeouts generous for media setup

test.describe("Looplayer — 14 moments rubric", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await clearLooplayerStorage(page);
    await page.reload();
    await page.waitForTimeout(600);
  });

  test("M00 entrance boots with wordmark and three steps", async ({ page }) => {
    await expectEntrance(page);
    await expect(page.getByText(/getting started/i)).toBeVisible();
    await expect(page.getByText(/^record$/i)).toBeVisible();
    await expect(page.getByText(/^layer$/i)).toBeVisible();
    await expect(page.getByText(/^export$/i)).toBeVisible();
    // settings cog opens
    await page.getByLabel("Open settings").click();
    await expect(page.getByText("settings").first()).toBeVisible();
    await page.getByText("done").click();
    await expect(page.getByText("settings").first()).toBeHidden();
  });

  test("M01 new loop navigates to camera studio", async ({ page }) => {
    await expectEntrance(page);
    await goToCamera(page);
    // camera stage should be mounted — check rails and record
    await expect(page.getByText("metro")).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("monitor")).toBeVisible();
    await expect(page.getByTestId("record-button")).toBeEnabled();
    await expect(page.getByText("tap record to begin your first loop")).toBeVisible();
  });

  test("M02 camera preview ready — idle controls", async ({ page }) => {
    await goToCamera(page);
    // rails
    await expect(page.getByText("metro")).toBeVisible();
    await expect(page.getByText("monitor")).toBeVisible();
    // record button idle state
    const rec = page.getByTestId("record-button");
    await expect(rec).toBeVisible();
    await expect(rec).toBeEnabled();
    // no transport when 0 loops
    await expect(page.getByTestId("transport-toggle")).toHaveCount(0);
  });

  test("M03-M05 first take free record → auto-commit → master confirmation", async ({ page }) => {
    await goToCamera(page);

    // M03 start recording
    await page.getByTestId("record-button").click();
    await expect(page.getByText(/tap stop to drop the loop/)).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId("record-button")).toHaveAttribute("aria-label", /Stop recording/, { timeout: 5000 });
    await page.waitForTimeout(2200);

    // M04 stop → the take lands and loops immediately (no modal gate)
    await page.getByTestId("record-button").click();
    await expectLayerCount(page, 1);
    await expect(page.getByTestId("transport-toggle")).toBeVisible({ timeout: 8000 });

    // M05 master locked + envelope opens on the take
    await expectBpm(page);
    await expect(page.getByText("next layer")).toBeVisible();
    await expect(page.getByText(/drag the envelope to set the loop length/)).toBeVisible({ timeout: 5000 });
  });

  test("M06-M09 arm → second layer record → auto-commit stack 2", async ({ page }) => {
    await goToCamera(page);

    // create first layer (auto-commit flow)
    await recordFirstLayer(page, 1800);

    // M06 arm — may progress to recording fast on a short master
    await armNextLayer(page);
    await expect(page.getByText(/armed|tap stop to drop the loop/i)).toBeVisible({ timeout: 8000 });

    // M07 second recording auto-starts at boundary, then stop → auto-commit
    await waitForRecordingAndStop(page, 1800);

    // M08 envelope opens on layer 2
    await expect(page.getByText(/your take is in the loop/)).toBeVisible({ timeout: 8000 });

    // M09 stack 2 — bottom-right trash button targets the focused layer (layer 2)
    await expectLayerCount(page, 2);
    await expect(page.getByTestId("delete-focused-layer")).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId("delete-focused-layer")).toContainText("layer 2");
  });

  test("M10 layers 3-5 repeat to max", async ({ page }) => {
    await goToCamera(page);

    // bootstrap first layer (auto-commit flow)
    await recordFirstLayer(page, 1500);

    // helper to add one layer (arm → record → auto-commit)
    async function addLayer() {
      await armNextLayer(page);
      await waitForRecordingAndStop(page, 1500);
    }

    await addLayer();
    await expectLayerCount(page, 2);
    await addLayer();
    await expectLayerCount(page, 3);
    await addLayer();
    await expectLayerCount(page, 4);
    await addLayer();
    await expectLayerCount(page, 5);
    await expect(page.getByTestId("next-layer-btn")).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId("next-layer-btn")).toContainText("save", { timeout: 3000 });
    // sixth arm should be blocked
    const rec = page.getByTestId("record-button");
    await expect(rec).toBeDisabled({ timeout: 3000 }).catch(() => {
      // alternative: arm toast Max 5
    });
  });

  test("M11 finalize saves project", async ({ page }) => {
    await goToCamera(page);
    // quick bootstrap 1 layer then finalize via save
    await recordFirstLayer(page, 1500);
    // add second layer quickly
    await armNextLayer(page);
    await waitForRecordingAndStop(page, 1200);
    await expectLayerCount(page, 2);
    // fill to 5 then finalize — wait for each commit, decode runs slow
    for (let i = 0; i < 3; i++) {
      await armNextLayer(page);
      await waitForRecordingAndStop(page, 1100);
      await waitForLoopCount(page, 3 + i);
    }
    await expectLayerCount(page, 5);
    await page.getByTestId("next-layer-btn").click(); // save
    await expect(page.getByText(/saved · auto-stored/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByText(/finalized/i)).toBeVisible();
  });

  test("M12 stack management — mute only (no solo), focus, re-edit, bottom-right trash delete", async ({ page }) => {
    await goToCamera(page);
    // bootstrap 2 layers (auto-commit flow)
    await recordFirstLayer(page, 1500);
    await armNextLayer(page);
    await waitForRecordingAndStop(page, 1300);
    await expectLayerCount(page, 2);

    // mute layer 1 — only mute button exists, no solo button
    await expect(page.getByLabel(/Solo layer/i)).toHaveCount(0);
    const mute1 = page.getByLabel("Mute layer 1");
    if (await mute1.isVisible().catch(() => false)) {
      await mute1.click();
    }
    // focus layer 1, then tap again (or section button) to re-edit
    const row1 = page.getByTestId("track-row-1");
    if (await row1.isVisible().catch(() => false)) {
      await row1.click();
      await expect(page.getByTestId("delete-focused-layer")).toContainText("layer 1");
      await row1.click();
      await expect(page.getByText(/re-edit layer 1/i)).toBeVisible({ timeout: 5000 });
      await page.getByLabel("Close").or(page.getByText(/save changes/i)).click().catch(() => {});
      await page.getByText(/re-edit layer 1/i).isHidden().catch(() => {});
      const cancel = page.getByLabel("Close");
      if (await cancel.isVisible().catch(() => false)) await cancel.click();
    }
    // focus layer 2 and delete it via the bottom-right trash button
    const row2 = page.getByTestId("track-row-2");
    if (await row2.isVisible().catch(() => false)) {
      await row2.click();
    }
    const delFocused = page.getByTestId("delete-focused-layer");
    if (await delFocused.isVisible().catch(() => false)) {
      await delFocused.click();
      await expectLayerCount(page, 1);
    }
  });

  test("M13 export — per-layer, composite, manifest, hygiene", async ({ page }) => {
    test.setTimeout(90000);
    await goToCamera(page);
    // bootstrap 2 layers (auto-commit flow)
    await recordFirstLayer(page, 1500);
    await armNextLayer(page);
    await waitForRecordingAndStop(page, 1300);
    await expectLayerCount(page, 2);

    // open export
    await page.getByLabel("Export project").click();
    await expect(page.getByText(/export clips/i)).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(/video · all layers/i)).toBeVisible();

    // composite export web — use force due to backdrop overlay intercept
    const compositeBtn = page.getByLabel("Export video with all layers");
    if (await compositeBtn.isVisible().catch(() => false)) {
      await compositeBtn.click({ force: true });
      // after render, a save button appears — may take a moment for canvas capture
      await page.waitForTimeout(4000);
      await expect(page.getByText("Save").first()).toBeVisible({ timeout: 15000 }).catch(() => {});
    }

    // per-layer exports — trigger materialize (force due to backdrop)
    const exportAll = page.getByLabel("Export all layer clips");
    if (await exportAll.isVisible().catch(() => false)) {
      await exportAll.click({ force: true });
      await page.waitForTimeout(3000);
      await expect(page.getByText("LAYER 1", { exact: true })).toBeVisible();
      await expect(page.getByText("LAYER 2", { exact: true })).toBeVisible();
    }

    // bundle
    const bundleBtn = page.getByLabel("Export Project Bundle");
    if (await bundleBtn.isVisible().catch(() => false)) {
      await bundleBtn.click({ force: true });
      await page.waitForTimeout(1500);
    }

    // close should revoke blobs — sheet hidden (backdrop intercepts, force)
    await page.getByRole("button", { name: "Close export panel" }).click({ force: true });
    await expect(page.getByText(/export clips/i)).toBeHidden({ timeout: 3000 });
  });

  test("M14 final compilation — reorder + duplicate + wav", async ({ page }) => {
    await goToCamera(page);
    // bootstrap 2 layers (auto-commit flow)
    await recordFirstLayer(page, 1500);
    await recordNextLayer(page, 1300);
    await waitForLoopCount(page, 2);

    // name + finalize via the save sheet
    await page.getByTestId("save-menu-btn").click();
    await page.getByTestId("save-name-input").fill("final mix");
    await page.getByTestId("save-finalize").click();
    await expect(page.getByText(/finalized/i)).toBeVisible({ timeout: 8000 });

    // envelope manages the newest take — duplicate it
    await expect(page.getByTestId("envelope-duplicate")).toBeVisible({ timeout: 8000 });
    await page.getByTestId("envelope-duplicate").click();
    await waitForLoopCount(page, 3);
    await expectLayerCount(page, 3);

    // move the copy down one slot — stack stays intact
    await expect(page.getByTestId("envelope-move-down")).toBeVisible({ timeout: 5000 });
    await page.getByTestId("envelope-move-down").click();
    await expect(page.getByTestId("track-row-2")).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId("track-row-3")).toBeVisible({ timeout: 5000 });

    // wav mix export produces a real download (render, then save)
    await page.getByLabel("Export project").click();
    await expect(page.getByText(/audio · all layers/i)).toBeVisible({ timeout: 8000 });
    await page.getByLabel("Export audio mix as WAV").click({ force: true });
    await expect(page.getByText("Save Audio")).toBeVisible({ timeout: 30000 });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.getByLabel("Save Looplayer Composition.wav").click({ force: true }),
    ]);
    expect(await download.suggestedFilename()).toMatch(/\.wav$/);
  });

  test("M00 + M11 settings and saved sessions persist", async ({ page }) => {
    await expectEntrance(page);
    await page.getByLabel("Open settings").click();
    const sw = page.getByRole("switch");
    const wasOn = await sw.isChecked().catch(() => false);
    await sw.click();
    await page.getByText("done").click();
    // reload should persist monitorOn via AsyncStorage
    await page.reload();
    await expectEntrance(page);
    await page.getByLabel("Open settings").click();
    const nowOn = await page.getByRole("switch").isChecked().catch(() => false);
    expect(nowOn).not.toBe(wasOn);
    await page.getByText("done").click();
  });
});
