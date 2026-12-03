import assert from "node:assert/strict";
import { test } from "bun:test";
import { CryptoHasher } from "bun";
import * as fs from "node:fs/promises";
import { verifyExtension } from "../../tools/build.ts";

test("checked-in runtime is reproducible and contains only project source", async () => {
  const { outputs, buildId } = await verifyExtension();
  assert.match(buildId, /^[a-f0-9]{64}$/u);
  for (const output of outputs)
    assert.deepEqual(
      Buffer.from(output.contents),
      await fs.readFile(output.path),
    );
  const content = await fs.readFile("extension/content.js", "utf8");
  assert.ok(!content.includes("node_modules/"));
  const map: unknown = JSON.parse(
    await fs.readFile("extension/content.js.map", "utf8"),
  );
  assert.ok(map && typeof map === "object");
});
test("published tree excludes local artifacts and retains MIT attribution", async () => {
  const { stdout, exitCode } = Bun.spawnSync(
    [
      "git",
      "ls-files",
      "--",
      "node_modules",
      ".build",
      ".env",
      ".env.*",
      "bun.lock",
      "bun.lockb",
      "pnpm-lock.yaml",
      "package-lock.json",
      "yarn.lock",
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  assert.equal(exitCode, 0);
  assert.equal(
    stdout.toString().trim(),
    "",
    "Local dependencies, metadata, and environment files must not be published",
  );
  assert.match(
    await fs.readFile("LICENSE", "utf8"),
    /Copyright \(c\) 2026 Reader contributors/u,
  );
  assert.match(
    await fs.readFile("THIRD_PARTY_NOTICES.md", "utf8"),
    /SF Symbols/u,
  );
});

test("uploaded writing guidelines are preserved byte for byte", async () => {
  const bytes = await fs.readFile("WRITING.md");
  const hash = new CryptoHasher("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
  assert.equal(hash, "6a93768dd081752a317bd204bb105d12a259d7f4");
});
