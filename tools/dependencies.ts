import assert from "node:assert/strict";
import { file } from "bun";
import * as path from "node:path";
import { readdir, realpath } from "node:fs/promises";

interface PackageMetadata {
  name: string;
  version: string;
  optionalDependencies?: Record<string, string>;
}

const stable =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:\+[\w.-]+)?$/u;
const tsrsRelease = /^\d+\.\d+\.\d+-(?:beta\.)?tsrs[1-9]\d*$/u;

export function isAllowedVersion(
  name: string,
  version: string,
  compiler: PackageMetadata,
): boolean {
  if (name === "tsrs" || name.startsWith("@tsrs/")) {
    if (version !== compiler.version) return false;
    if (name !== "tsrs" && compiler.optionalDependencies?.[name] !== version)
      return false;
    return stable.test(version) || tsrsRelease.test(version);
  }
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
  assert.equal(metadata.devDependencies.tsrs, "latest");
  assert.equal(metadata.devDependencies.typescript, undefined);
  assert.equal(metadata.devDependencies["oxlint-tsgolint"], undefined);
  const modules = path.join(root, "node_modules");
  const compiler = await readManifest(path.join(modules, "tsrs"));
  assert.equal(compiler.name, "tsrs");
  assert.ok(
    isAllowedVersion(compiler.name, compiler.version, compiler),
    `Unsupported tsrs release: ${compiler.version}`,
  );
  const direct: PackageMetadata[] = [];
  for (const [name, specifier] of Object.entries(metadata.devDependencies)) {
    assert.equal(specifier, "latest", `Use latest for ${name}.`);
    const manifest = await readManifest(path.join(modules, name));
    assert.equal(manifest.name, name);
    direct.push(manifest);
  }
  assert.equal(
    await file(path.join(modules, "oxlint-tsgolint", "package.json")).exists(),
    false,
    "Remove the previous lint backend and reinstall dependencies.",
  );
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
      isAllowedVersion(manifest.name, manifest.version, compiler),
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
  console.log(`Dependency policy passed; tsrs ${compiler.version}.`);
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
          isAllowedVersion(name, latest.version, {
            name,
            version: latest.version,
          }),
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
