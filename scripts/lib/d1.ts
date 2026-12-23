import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getPlatformProxy } from "wrangler";
import { databaseId } from "../../cloudflare.config";

const root = resolve(import.meta.dirname, "../..");

/** Opens the same D1 database that `pnpm dev` uses, or the deployed one when `remote` is set. */
export async function openD1({ remote }: { remote: boolean }) {
  // getPlatformProxy only understands Wrangler configuration, so derive a minimal one.
  const configPath = resolve(root, ".cloudflare/scripts/wrangler.json");
  await mkdir(resolve(configPath, ".."), { recursive: true });
  await writeFile(
    configPath,
    JSON.stringify({
      name: "arruda-cash-scripts",
      compatibility_date: "2026-12-17",
      d1_databases: [{ binding: "DB", database_id: databaseId, remote }],
    }),
  );

  const { env, dispose } = await getPlatformProxy<{ DB: D1Database }>({
    configPath,
    persist: { path: resolve(root, ".cloudflare/state/v3") },
    remoteBindings: remote,
  });
  return { d1: env.DB, dispose };
}
