import { expect, type Page } from "@playwright/test";

export async function clearLooplayerStorage(page: Page) {
  await page.evaluate(() => {
    try {
      localStorage.clear();
      // AsyncStorage uses same localStorage under web
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith("looplayer_")) localStorage.removeItem(k);
      }
    } catch {}
  });
}

export async function expectEntrance(page: Page) {
  await expect(page.getByText(/looplayer/i).first()).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("new loop")).toBeVisible();
  await expect(page.getByLabel("Open saved sessions")).toBeVisible();
}

export async function goToCamera(
  page: Page,
  options?: { videoEnabled?: boolean; monitorOn?: boolean; workflowMode?: "guided" | "freeplay" }
) {
  await page.getByLabel("Create a new loop").click();
  const startSetBtn = page.getByTestId("setup-start-btn");
  if (await startSetBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    if (options?.videoEnabled === true) {
      await page.getByTestId("setup-video-yes").click();
    } else if (options?.videoEnabled === false) {
      await page.getByTestId("setup-video-no").click();
    }
    if (options?.monitorOn === true) {
      await page.getByTestId("setup-monitor-on").click();
    } else if (options?.monitorOn === false) {
      await page.getByTestId("setup-monitor-off").click();
    }
    if (options?.workflowMode === "freeplay") {
      await page.getByTestId("setup-flow-freeplay").click();
    } else if (options?.workflowMode === "guided") {
      await page.getByTestId("setup-flow-guided").click();
    }
    await startSetBtn.click();
  }
  await expect(page).toHaveURL(/camera/, { timeout: 8000 });
  // handle permission gate on web — fake device still shows Grant Access first paint when video is enabled
  const grant = page.getByText(/grant access/i);
  if (await grant.isVisible().catch(() => false)) {
    await grant.click();
    await page.waitForTimeout(800);
  }
  await expect(page.getByTestId("record-button")).toBeVisible({ timeout: 12000 });
}

export async function waitForHint(page: Page, text: RegExp | string) {
  await expect(page.getByText(text as any)).toBeVisible({ timeout: 8000 });
}

export async function startRecording(page: Page) {
  const btn = page.getByTestId("record-button");
  await expect(btn).toBeEnabled({ timeout: 5000 });
  await btn.click();
  // after click, either recording or armed; for first take it goes to recording — check hint not label (label duplicates with capture layer)
  await expect(page.getByText(/tap stop to drop the loop/)).toBeVisible({ timeout: 5000 }).catch(async () => {
    await expect(page.getByText(/armed · waiting/i)).toBeVisible({ timeout: 3000 });
  });
}

/** Tap record and wait for the recording hint. Retries once — on a cold
 *  mount the camera warm-up gate can still be settling when the button
 *  enables. */
export async function tapRecordToStart(page: Page) {
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v && (v as any).srcObject && (v as any).srcObject.getVideoTracks?.().length > 0;
  }, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);

  const btn = page.getByTestId("record-button");
  await expect(btn).toBeEnabled({ timeout: 8000 });
  await btn.click();
  try {
    await expect(page.getByText(/tap stop to drop the loop/)).toBeVisible({ timeout: 8000 });
  } catch {
    // Still idle (cold camera) — one retry once the stream has settled.
    await page.waitForTimeout(1000);
    await btn.click();
    await expect(page.getByText(/tap stop to drop the loop/)).toBeVisible({ timeout: 12000 });
  }
}

/** First-take bootstrap for the auto-commit flow: record → stop → the
 *  take lands and loops immediately (no trim modal gate). Retries the
 *  record tap once — on a cold mount the camera warm-up gate can still
 *  be settling when the button enables. */
export async function recordFirstLayer(page: Page, recordMs = 1800) {
  await tapRecordToStart(page);
  await page.waitForTimeout(recordMs);
  await page.getByTestId("record-button").click();
  await expectLayerCount(page, 1);
}

/** Overdub bootstrap: arm → auto-start at boundary → stop → auto-commit. */
export async function recordNextLayer(page: Page, recordMs = 1500) {
  await armNextLayer(page);
  await waitForRecordingAndStop(page, recordMs);
}

export async function stopRecording(page: Page) {
  const btn = page.getByTestId("record-button");
  await btn.click();
  // after stop, TrimEditor or EnvelopeDock should appear
}

export async function confirmTrim(page: Page) {
  // TrimEditor sheet
  await expect(page.getByText(/set loop length/i)).toBeVisible({ timeout: 10000 });
  const confirm = page.getByTestId("trim-confirm");
  await expect(confirm).toBeVisible({ timeout: 5000 });
  // optionally could drag handles but just confirm default which is last 75% of take
  await confirm.click();
  await expect(page.getByText(/set loop length/i)).toBeHidden({ timeout: 5000 });
}

export async function confirmBracket(page: Page) {
  // either EnvelopeDock keep or TimelineBrowser
  const keep = page.getByTestId("envelope-keep");
  if (await keep.isVisible().catch(() => false)) {
    await keep.click();
    return;
  }
  // expand if needed
  const expand = page.getByLabel("Open full envelope editor");
  if (await expand.isVisible().catch(() => false)) {
    await expand.click();
    await expect(page.getByText(/choose your section|trim & place layer/i)).toBeVisible({ timeout: 5000 });
    await page.getByTestId("browser-confirm").click();
  } else {
    // already in browser
    await page.getByTestId("browser-confirm").click({ timeout: 5000 }).catch(async () => {
      await page.getByTestId("envelope-keep").click();
    });
  }
}

export async function expectLayerCount(page: Page, count: number, max = 5) {
  // Exact match — the status line also contains "N/M layers · …".
  // Generous timeout: the stop → analyze → commit pipeline decodes video
  // and runs long under software emulation.
  await expect(page.getByText(`${count}/${max}`, { exact: true })).toBeVisible({ timeout: 25000 });
}

/** Poll the exposed app state until the take has committed. */
export async function waitForLoopCount(page: Page, count: number, timeout = 30000) {
  await expect(async () => {
    const loops = await page.evaluate(() => (globalThis as any).__looplayer?.loops);
    expect(loops).toBe(count);
  }).toPass({ timeout });
}

export async function expectBpm(page: Page) {
  // BPM box appears after master set — look for BPM label exact
  await expect(page.getByText("BPM", { exact: true })).toBeVisible({ timeout: 5000 });
}

export async function armNextLayer(page: Page) {
  const nextBtn = page.getByTestId("next-layer-btn");
  await expect(nextBtn).toBeVisible({ timeout: 8000 });
  await nextBtn.click({ force: true });
  // wait for armed phase via app state or UI text — retry once if needed
  let ok = false;
  try {
    await expect(async () => {
      const phase = await page.evaluate(() => (globalThis as any).__looplayer?.phase);
      const hasArmedText = await page.getByText(/armed/i).isVisible().catch(() => false);
      expect(phase === "armed" || hasArmedText).toBeTruthy();
    }).toPass({ timeout: 8000 });
    ok = true;
  } catch {}
  if (!ok) {
    // retry — tap center as fallback (capture layer)
    const vp = page.viewportSize();
    if (vp) await page.mouse.click(vp.width / 2, vp.height / 2);
    await expect(async () => {
      const phase = await page.evaluate(() => (globalThis as any).__looplayer?.phase);
      expect(phase === "armed" || phase === "recording").toBeTruthy();
    }).toPass({ timeout: 5000 });
  }
}

export async function waitForRecordingAndStop(page: Page, recordMs = 2200) {
  // after arm, recording auto-starts at boundary — wait for recording hint
  await expect(page.getByText(/tap stop to drop the loop/)).toBeVisible({ timeout: 12000 });
  await page.waitForTimeout(recordMs);
  await page.getByTestId("record-button").click({ force: true });
  // The take must land — slow decode holds the recording phase, so wait
  // for the phase transition itself and surface a stuck transport here
  // instead of cascading into later steps.
  await expect(async () => {
    const phase = await page.evaluate(() => (globalThis as any).__looplayer?.phase);
    expect(phase).not.toBe("recording");
  }).toPass({ timeout: 25000 });
}

export async function expectToast(page: Page, text: string) {
  // toast HUD shows lastRejected
  await expect(page.getByText(text)).toBeVisible({ timeout: 3000 });
}
