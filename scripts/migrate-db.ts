import { spawnSync } from "node:child_process";
import { databaseId } from "../cloudflare.config";

const { status } = spawnSync(
  "cf",
  [
    "d1",
    "migrations",
    "apply",
    databaseId,
    "--dir",
    "src/worker/platform/database/migrations",
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
process.exitCode = status ?? 1;
