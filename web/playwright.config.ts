import { defineConfig } from "@playwright/test";

// Starts a local chain and the app unless they are already running, then seeds the chain if needed.
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/setup.ts",
  fullyParallel: true,
  workers: 3,
  use: {
    channel: "chrome", // the installed Google Chrome, so no browser download is needed
    baseURL: "http://localhost:3000",
    viewport: { width: 375, height: 812 }, // the smallest phone we support
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "app", testIgnore: "admin.spec.ts" },
    // Pausing payments affects everyone, so this runs alone, after the other tests.
    { name: "admin", testMatch: "admin.spec.ts", dependencies: ["app"] },
  ],
  webServer: [
    { command: "anvil --silent", port: 8545, reuseExistingServer: true },
    { command: "pnpm dev", url: "http://localhost:3000/ask", reuseExistingServer: true },
  ],
});
