import { resolve } from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const fromRoot = (path: string) => resolve(import.meta.dirname, path);

const alias = { "@": fromRoot("./src/web"), "@worker": fromRoot("./src/worker") };

export default defineConfig({
  test: {
    coverage: {
      // The Workers runtime does not support the default provider, V8.
      provider: "istanbul",
      reporter: [["text", { skipFull: true }]],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/web/global/components/ui/**",
        "src/web/main.tsx",
        "src/web/mcp-view.tsx",
        "src/worker/index.ts",
        "src/**/*.schema.ts",
      ],
      thresholds: { statements: 90, branches: 80, functions: 90, lines: 90 },
    },
    projects: [
      {
        plugins: [
          cloudflareTest(async () => ({
            config: true,
            miniflare: {
              // An empty database for the tests that apply the migrations step by step.
              d1Databases: ["MIGRATION_DB"],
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
