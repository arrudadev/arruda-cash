import { bindings, defineConfig } from "cf/config";

export const databaseId = "d558ed67-4fc9-42f9-a2e1-2c22199cb6de";

export default defineConfig({
  worker: {
    name: "arruda-cash",
    compatibilityDate: "2026-12-17",
    entrypoint: "src/worker/index.ts",
    observability: { enabled: true },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
      DB: bindings.d1({ name: "arruda-cash", id: databaseId }),
    },
  },
});
