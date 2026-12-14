import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4283";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  use: { baseURL, viewport: { width: 1300, height: 840 } },
  webServer: {
    command:
      "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4283 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});
