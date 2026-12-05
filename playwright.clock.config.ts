import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

/**
 * Clock-matrix run config — same browser settings as the app suite, but
 * launched through the installed Chrome (channel) so the precision study
 * runs on the machine's real audio stack without downloading a browser.
 */
const project = base.projects?.find((p) => p.name === "mobile-iPhone14");

export default defineConfig({
  ...base,
  projects: [
    {
      ...project!,
      use: {
        ...(project!.use as Record<string, unknown>),
        channel: "chrome",
        video: "off",
        trace: "off",
        screenshot: "off",
      },
    },
  ],
});
