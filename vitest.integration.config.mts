import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Needs DATABASE_URL pointing at a Postgres it may write to (CI starts one).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["lib/**/*.integration.test.ts"],
    fileParallelism: false,
  },
});
