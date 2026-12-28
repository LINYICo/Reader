import assert from "node:assert/strict";
import { file } from "bun";
import * as path from "node:path";
import { readdir, realpath } from "node:fs/promises";

interface PackageMetadata {
  name: string;
  version: string;
}

const stable =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;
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
  assert.ok(
    Bun.semver.satisfies(Bun.version, ">=1.5.0"),
    "Use Bun 1.5.0 or later.",
  );
  const metadata = (await file(path.join(root, "package.json")).json()) as {
    dependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  assert.deepEqual(metadata.dependencies ?? {}, {});
  assert.deepEqual(metadata.optionalDependencies ?? {}, {});
  assert.deepEqual(metadata.peerDependencies ?? {}, {});
  assert.equal(metadata.devDependencies.typescript, undefined);
  assert.equal(metadata.devDependencies.oxfmt, undefined);
  assert.equal(
    await realpath(process.execPath),
    await realpath(path.join(root, ".bun/bin/bun")),
  );
  const modules = path.join(root, "node_modules");
  const visited = new Map<string, PackageMetadata>();
  const direct: PackageMetadata[] = [];
  for (const [name, specifier] of Object.entries(metadata.devDependencies)) {
    assert.equal(specifier, "latest", `Use latest for ${name}.`);
    const manifest = await checkPackage(path.join(modules, name));
    assert.equal(manifest.name, name);
    direct.push(manifest);
  }

  async function checkPackage(directory: string): Promise<PackageMetadata> {
    const resolved = await realpath(directory);
    const cached = visited.get(resolved);
    if (cached) return cached;
    const manifest = await readManifest(resolved);
    assert.ok(
      isAllowedVersion(manifest.version),
      `Unsupported dependency ${manifest.name}@${manifest.version}.`,
    );
    visited.set(resolved, manifest);
    await checkModules(path.join(resolved, "node_modules"));
    return manifest;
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
