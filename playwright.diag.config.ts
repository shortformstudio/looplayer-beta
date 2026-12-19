import { defineConfig, devices } from "@playwright/test";
const base = devices["iPhone 14"];
export default defineConfig({
  testDir: "./e2e",
  testMatch: "diag.spec.ts",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:8086",
    ...base,
    browserName: "chromium",
    channel: "chrome",
    video: "off",
    trace: "off",
    screenshot: "off",
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
});
