import { bindings, defineConfig, triggers } from "cf/config";

export const databaseId = "d558ed67-4fc9-42f9-a2e1-2c22199cb6de";

const syncQueue = "arruda-cash-sync";

// A declared secret that is missing blocks the deploy, and the Pluggy credentials are optional. Declaring
// them in development is what makes `pnpm dev` read them from `.dev.vars`.
const pluggySecrets = {
  PLUGGY_CLIENT_ID: bindings.secret(),
  PLUGGY_CLIENT_SECRET: bindings.secret(),
  PLUGGY_OWNER_USER_ID: bindings.secret(),
};

export default defineConfig(({ mode }) => ({
  worker: {
    name: "arruda-cash",
    compatibilityDate: "2026-12-17",
    entrypoint: "src/worker/index.ts",
    observability: { enabled: true },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/mcp", "/.well-known/*"],
    },
    env: {
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "arruda-cash", id: databaseId }),
      SYNC_QUEUE: bindings.queue({ name: syncQueue }),
      ...(mode === "development" && pluggySecrets),
    },
    triggers: [
      // The consumer has the same `maxRetries`. `pnpm dev` does not start if this file imports it from there.
      triggers.queue({
        name: syncQueue,
        maxBatchSize: 1,
        maxBatchTimeout: 0,
        maxRetries: 2,
        // Without it the three attempts are over in a second, before a short failure of the database is. The ones
        // of Pluggy are not tried again.
        retryDelay: 10,
      }),
    ],
  },
}));
