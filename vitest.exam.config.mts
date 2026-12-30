import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The guide's exam for models (scripts/exam.run.ts): asks real models, so it is never part of `test`.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["scripts/exam.run.ts"],
    testTimeout: 40 * 60_000,
    disableConsoleIntercept: true,
  },
});
