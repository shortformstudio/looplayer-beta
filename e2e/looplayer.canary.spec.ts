import { test, expect } from "@playwright/test";
import { assertProceed } from "./observation.helper";
import {
  clearLooplayerStorage,
  expectLayerCount,
  tapRecordToStart,
} from "./helpers";

test.describe("Looplayer canary — silence detection has teeth", () => {
  test.setTimeout(60000);

  test("deliberately silent take must fail M04 mechanic gate", async ({ page }) => {
    // This canary spec proves the assertion has teeth:
    // If a take has zero audio energy, assertProceed("M04") must FAIL.
    // In Playwright, test.fail() asserts that the test fails as expected.
    test.fail(
      true,
      "Canary: deliberately silent take must fail M04 audio assertion to prove teeth"
    );

    await page.goto("/");
    await clearLooplayerStorage(page);
    await page.reload();
    await page.waitForTimeout(600);

    // M00 Entrance
    await expect(page.getByText("LOOPLAYER")).toBeVisible({ timeout: 8000 });
    await assertProceed(page, "M00");

    // M01 Navigate to camera
    await page.getByLabel("Create a new loop").click();
    await expect(page).toHaveURL(/camera/, { timeout: 8000 });
    const grant = page.getByText("Grant Access");
    if (await grant.isVisible().catch(() => false)) {
      await grant.click();
      await page.waitForTimeout(800);
    }
    await expect(page.getByTestId("record-button")).toBeVisible({ timeout: 12000 });

    // Inject deliberate silence into the microphone stream before recording starts
    await page.evaluate(() => {
      const origGUM = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        const stream = await origGUM(constraints);
        if (constraints && (constraints as any).audio) {
          // Disable audio tracks completely to record pure silence
          stream.getAudioTracks().forEach((track) => {
            track.enabled = false;
          });
        }
        return stream;
      };
    });

    // M02 ready
    await expect(page.getByTestId("record-button")).toBeEnabled();
    await assertProceed(page, "M02");

    // M03 start recording silent take
    await tapRecordToStart(page);
    await page.waitForTimeout(2000);

    // Stop recording and wait for take to land
    await page.getByTestId("record-button").click({ force: true });
    await expectLayerCount(page, 1);

    // M04: MUST FAIL here because the take is completely silent (peakRms < 0.005)
    // If this does not throw, test.fail() will mark the test as FAILED (unexpected pass).
    await assertProceed(page, "M04");
  });
});
