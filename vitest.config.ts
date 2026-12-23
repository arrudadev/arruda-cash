import { resolve } from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const fromRoot = (path: string) => resolve(import.meta.dirname, path);

const alias = { "@": fromRoot("./src/web"), "@worker": fromRoot("./src/worker") };

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest(async () => ({
            config: true,
            miniflare: {
              bindings: {
                TEST_MIGRATIONS: await readD1Migrations(
                  fromRoot("./src/worker/platform/database/migrations"),
                ),
                BETTER_AUTH_SECRET: "test-only-secret-with-at-least-32-characters",
                BETTER_AUTH_URL: "http://localhost",
              },
            },
          })),
        ],
        // Without this, Vitest loads Pino's browser build, which the deployed Worker does not use.
        resolve: { alias: { ...alias, pino: "pino/pino.js" } },
        test: {
          name: "worker",
          include: ["src/worker/**/*.test.ts"],
          setupFiles: ["./test/worker/apply-migrations.ts"],
        },
      },
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: "web",
          environment: "jsdom",
          include: ["src/web/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/web/setup.ts"],
        },
      },
    ],
  },
});
