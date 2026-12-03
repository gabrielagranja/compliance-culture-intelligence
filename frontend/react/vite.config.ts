import { defineConfig } from "vite";

// The Pulse questionnaire and its aggregated demo output live in /shared/pulse,
// the single source of truth shared with the Python backend. Allow the dev
// server to read the repository root so those JSON files can be imported.
export default defineConfig({
  server: {
    fs: {
      allow: ["../.."],
    },
  },
});
