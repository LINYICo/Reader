import assert from "node:assert/strict";
import { file } from "bun";
import * as path from "node:path";
import { readdir, realpath } from "node:fs/promises";

interface PackageMetadata {
  name: string;
  version: string;
}

const stable =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:\+[\w.-]+)?$/u;
export function isAllowedVersion(version: string): boolean {
  return stable.test(version);
}

async function readManifest(directory: string): Promise<PackageMetadata> {
  return (await file(
    path.join(directory, "package.json"),
  ).json()) as PackageMetadata;
}

async function checkDependencies(checkLatest: boolean) {
  const root = path.resolve(import.meta.dir, "..");
  assert.match(Bun.version, stable, "Use a stable Bun release.");
  const metadata = (await file(path.join(root, "package.json")).json()) as {
    dependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  assert.deepEqual(metadata.dependencies ?? {}, {});
  assert.deepEqual(metadata.optionalDependencies ?? {}, {});
  assert.deepEqual(metadata.peerDependencies ?? {}, {});
  assert.equal(metadata.devDependencies.typescript, "latest");
  assert.equal(metadata.devDependencies["oxlint-tsgolint"], "latest");
  const modules = path.join(root, "node_modules");
  const direct: PackageMetadata[] = [];
  for (const [name, specifier] of Object.entries(metadata.devDependencies)) {
    assert.equal(specifier, "latest", `Use latest for ${name}.`);
    const manifest = await readManifest(path.join(modules, name));
    assert.equal(manifest.name, name);
    direct.push(manifest);
  }
  const visited = new Set<string>();
  for (const name of Object.keys(metadata.devDependencies)) {
    const directory = path.join(modules, name);
    await checkPackage(directory);
  }
  async function checkPackage(directory: string): Promise<void> {
    const resolved = await realpath(directory);
    if (visited.has(resolved)) return;
    visited.add(resolved);
    const manifest = await readManifest(resolved);
    assert.ok(
      isAllowedVersion(manifest.version),
      `Unsupported dependency ${manifest.name}@${manifest.version}.`,
    );
    await checkModules(path.join(resolved, "node_modules"));
  }

  async function checkModules(directory: string): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(directory);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return;
      throw error;
    }
    for (const name of entries) {
      if (name.startsWith(".")) continue;
      const entry = path.join(directory, name);
      if (name.startsWith("@")) {
        for (const scoped of await readdir(entry))
          if (!scoped.startsWith("."))
            await checkPackage(path.join(entry, scoped));
      } else await checkPackage(entry);
    }
  }
  await checkModules(modules);
  console.log("Dependency policy passed.");
  if (checkLatest) {
    const results = await Promise.allSettled(
      direct.map(async ({ name, version }) => {
        const response = await fetch(
          `https://registry.npmjs.org/${encodeURIComponent(name)}/latest`,
          { signal: AbortSignal.timeout(10000) },
        );
        assert.ok(response.ok, `Registry returned HTTP ${response.status}.`);
        const latest: unknown = await response.json();
        assert.ok(
          latest &&
            typeof latest === "object" &&
            "version" in latest &&
            typeof latest.version === "string",
          "Registry response did not contain a version.",
        );
        assert.ok(
          isAllowedVersion(latest.version),
          `Registry latest tag has an unsupported version: ${latest.version}.`,
        );
        return { installed: version, latest: latest.version };
      }),
    );
    for (const [index, result] of results.entries()) {
      const name = direct[index]?.name;
      if (result.status === "rejected") {
        console.error(`${name}: could not check latest`, result.reason);
        process.exitCode = 1;
      } else {
        const { installed, latest } = result.value;
        console.log(`${name}: installed ${installed}, latest ${latest}`);
        if (installed !== latest) process.exitCode = 1;
      }
    }
  }
}

if (import.meta.main)
  await checkDependencies(process.argv.includes("--latest"));
