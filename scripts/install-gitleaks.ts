import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Keep in step with the image in .github/workflows/ci.yml. The checksums are published with each release.
const version = "8.30.1";
const checksums: Record<string, string> = {
  darwin_arm64: "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5",
  darwin_x64: "dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709",
  linux_arm64: "e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080",
  linux_x64: "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb",
};

const target = `${process.platform}_${process.arch}`;
const checksum = checksums[target];
if (!checksum) {
  throw new Error(`No Gitleaks build configured for ${target}`);
}

const url = `https://github.com/gitleaks/gitleaks/releases/download/v${version}/gitleaks_${version}_${target}.tar.gz`;
console.log(`Downloading ${url}`);
const response = await fetch(url);
if (!response.ok) {
  throw new Error(`Download failed with status ${response.status}`);
}

const archive = Buffer.from(await response.arrayBuffer());
const actual = createHash("sha256").update(archive).digest("hex");
if (actual !== checksum) {
  throw new Error(`Checksum mismatch: expected ${checksum}, received ${actual}`);
}

const toolsPath = resolve(import.meta.dirname, "../.tools");
const downloadPath = await mkdtemp(join(tmpdir(), "gitleaks-"));
try {
  const archivePath = join(downloadPath, "gitleaks.tar.gz");
  await writeFile(archivePath, archive);
  await mkdir(toolsPath, { recursive: true });
  const { status } = spawnSync("tar", ["-xzf", archivePath, "-C", toolsPath, "gitleaks"], {
    stdio: "inherit",
  });
  if (status !== 0) {
    throw new Error("Could not extract the archive");
  }
} finally {
  await rm(downloadPath, { recursive: true });
}
console.log(`Installed Gitleaks ${version} in .tools/gitleaks`);
