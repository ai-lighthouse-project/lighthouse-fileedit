// The file editor's browser tests, as an app's own repository runs them (Lighthouse's lighthouse/testing/README.md):
// a dashboard of an installed Lighthouse, on its test home, with the test app Filer installed and no other (`serve --app
// tests/filer`: FileEdit alone, as the Files app and the LaTeX editor build on it), and Lighthouse's Playwright helpers
// linked in at e2e/lighthouse (`e2e_path --link`). LIGHTHOUSE_PYTHON: the Python Lighthouse and this library are installed in
// (default python3); LIGHTHOUSE_E2E_PORT: the dashboard's port.
import { defineConfig, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";

const PYTHON = process.env.LIGHTHOUSE_PYTHON || "python3";
const PORT = Number(process.env.LIGHTHOUSE_E2E_PORT || 47951);
execFileSync(PYTHON, [
  "-m",
  "lighthouse.testing.e2e_path",
  "--link",
  "e2e/lighthouse",
]);

const USE = {
  baseURL: `http://127.0.0.1:${PORT}`,
  viewport: { width: 1300, height: 900 },
  locale: "en-US",
  timezoneId: "UTC",
  trace: "retain-on-failure" as const,
};

export default defineConfig({
  testDir: "e2e",
  workers: 1, // one dashboard, one home
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...USE,
        channel: process.env.PW_CHANNEL || undefined,
      },
    },
    { name: "firefox", use: { ...devices["Desktop Firefox"], ...USE } },
    { name: "webkit", use: { ...devices["Desktop Safari"], ...USE } },
  ],
  webServer: {
    command: `${PYTHON} -m lighthouse.testing.serve --app tests/filer --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/home`,
    // its control routes answered (/_test/attach: an agent put with the app as an app puts its own -- Lighthouse's
    // openApp, for an app opened with an agent)
    env: { ...process.env, LIGHTHOUSE_SERVE_TEST_CONTROL: "1" } as Record<string, string>,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
