import { defineConfig } from "vitest/config";

// Repeat rules work in local time: a zone with daylight saving, the same everywhere.
process.env.TZ = "Europe/Belgrade";

export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
});
