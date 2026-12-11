/// <reference types="vitest/config" />
import { defineConfig } from "vite";

// The Pulse questionnaire and its aggregated demo output live in /shared/pulse,
// the single source of truth shared with the Python backend. Allow the dev
// server to read the repository root so those JSON files can be imported.
//
// /api is proxied to the documentary assistant (`uv run cci serve`), so the page
// and the API share an origin and no CORS is needed. Override the target with
// CCI_API_TARGET if the assistant runs elsewhere.
export default defineConfig({
  server: {
    fs: {
      allow: ["../.."],
    },
    proxy: {
      // Consultancy API (`uv run cci api`); listed first so it wins over /api.
      "/api/v1": process.env.CCI_CONSULTANCY_API_TARGET ?? "http://127.0.0.1:8788",
      "/api": process.env.CCI_API_TARGET ?? "http://127.0.0.1:8787",
    },
  },
  test: {
    setupFiles: ["./src/testSetup.ts"],
  },
});
