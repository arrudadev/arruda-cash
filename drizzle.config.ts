import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/worker/modules/**/*.schema.ts",
  out: "./src/worker/platform/database/migrations",
});
