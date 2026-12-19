import { test } from "@playwright/test";

test("probe the loop screen", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });
  await page.goto("/", { waitUntil: "load" });
  await page.waitForFunction(() => Boolean((window as any).__looplayer), undefined, { timeout: 60_000 });
  await page.getByRole("button", { name: "Create a new loop" }).click();
  await page.waitForTimeout(3000);
  console.log("url:", page.url());
  console.log("body:", JSON.stringify((await page.locator("body").innerText()).slice(0, 600)));
  console.log("testids:", JSON.stringify(await page.locator("[data-testid]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid))));
  console.log("aria:", JSON.stringify(await page.getByRole("button").evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") || "").slice(0, 50)))));
  console.log("errors:", JSON.stringify(errors.slice(0, 10), null, 1));
});
