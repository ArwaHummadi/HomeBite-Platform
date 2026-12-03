import { defineConfig } from "@playwright/test";

// End-to-end tests of the two D3 use cases. They expect a running server with
// the demo seed loaded: `npm run setup` then `npm run dev` in another terminal.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 0,
  // The spec files share the demo data (the same kitchen, customer and orders), so they run one
  // file at a time: in parallel, one file's changes (a meal switched off, a customer suspended)
  // broke another file's steps.
  workers: 1,
  use: {
    baseURL: process.env.APP_URL ?? "http://localhost:3100",
    locale: "ar-SA",
    viewport: { width: 390, height: 844 },
    channel: "msedge",
  },
});
