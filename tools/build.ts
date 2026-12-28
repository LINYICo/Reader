import { CryptoHasher, file as bunFile, write } from "bun";
import { readFileSync, realpathSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import assert from "node:assert/strict";
import { articleDeliveryMatches, articleRules } from "../src/network.ts";
import { siteMatches, wsjMatch } from "../src/sites.ts";

export const root = path.resolve(import.meta.dir, "..");

async function readBytes(file: string) {
  return Buffer.from(await bunFile(file).arrayBuffer());
}

export async function bundleBrowserScripts(
  entries: Record<string, string>,
  directory: string,
  buildId?: string,
  cwd = root,
) {
  const resolvedRoot = await fs.realpath(cwd);
  const bundles = await Promise.all(
    Object.entries(entries).map(async ([name, input]) => {
      const filename = `${name}.js`;
      const { outputs, metafile, logs } = await Bun.build({
        root: cwd,
        entrypoints: [path.resolve(cwd, input)],
        naming: filename,
        target: "browser",
        packages: "external",
        format: "iife",
        metafile: true,
        sourcemap: buildId ? "linked" : "none",
        define: buildId ? { __READER_BUILD__: JSON.stringify(buildId) } : {},
      });
      assert.deepEqual(logs, []);
      assert.ok(metafile);
      for (const [id, module] of Object.entries(metafile.inputs)) {
        const relative = path.relative(
          resolvedRoot,
          realpathSync(path.resolve(cwd, id)),
        );
        const segments = relative.split(path.sep);
        assert.ok(
          !segments.includes("node_modules") &&
            (segments[0] === "src" ||
              (input.startsWith("tools/") && segments[0] === "tools")) &&
            segments.length > 1,
          `Browser bundles must contain only project source: ${id}`,
        );
        assert.ok(module.imports.every((item) => !item.external));
      }
      const entry = metafile.outputs[`./${filename}`];
      assert.ok(entry);
      assert.equal(entry.entryPoint, input);
      assert.deepEqual(entry.imports, []);
      assert.deepEqual(entry.exports, []);
      assert.deepEqual(
        outputs.map((file) => file.path),
        buildId ? [`./${filename}`, `./${filename}.map`] : [`./${filename}`],
      );
      return Promise.all(
        outputs.map(async (file) => {
          const outputPath = path.join(cwd, directory, file.path);
          if (file.kind === "sourcemap") {
            const map = (await file.json()) as {
              version: number;
              mappings: string;
              sources: string[];
              sourcesContent: string[];
            };
            assert.equal(map.version, 3);
            assert.ok(map.mappings.length > 0 && map.sources.length > 0);
            assert.equal(map.sources.length, map.sourcesContent.length);
            map.sources = map.sources.map((source, index) => {
              assert.ok(Object.hasOwn(metafile.inputs, source));
              const absolute = path.resolve(cwd, source);
              assert.equal(
                map.sourcesContent[index],
                readFileSync(absolute, "utf8"),
              );
              return path.relative(path.dirname(outputPath), absolute);
            });
            return {
              path: outputPath,
              contents: Buffer.from(JSON.stringify(map)),
            };
          }
          assert.equal(file.kind, "entry-point");
          return {
            path: outputPath,
            contents: Buffer.from(await file.arrayBuffer()),
          };
        }),
      );
    }),
  );
  return bundles.flat();
}

const extensionDirectory = path.join(root, "extension");

async function inventory(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  return entries
    .filter(
      (entry) =>
        !(entry.name === ".DS_Store" && entry.isFile()) &&
        !(
          directory === extensionDirectory &&
          entry.name === "_metadata" &&
          entry.isDirectory()
        ),
    )
    .map((entry) => entry.name)
    .sort();
}
async function compile() {
  const icons: Record<string, string> = {};
  for (const size of [48, 64, 96, 128, 256, 512, 1024]) {
    icons[String(size)] = `images/icon-${size}.png`;
  }
  const imageSizes = Object.fromEntries(
    Object.entries(icons).map(([size, file]) => [file, Number(size)]),
  );
  const images = await Promise.all(
    Object.entries(imageSizes).map(async ([file, size]) => {
      const outputPath = path.join(root, "extension", file);
      const bytes = await readBytes(outputPath);
      assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      assert.equal(bytes.readUInt32BE(16), size);
      assert.equal(bytes.readUInt32BE(20), size);
      return bytes;
    }),
  );
  assert.deepEqual(
    await inventory(path.join(root, "extension/images")),
    Object.keys(imageSizes)
      .map((file) => path.basename(file))
      .sort(),
  );
  const manifestText = await bunFile(
    path.join(root, "extension/manifest.json"),
  ).text();
  const manifest: unknown = JSON.parse(manifestText);
  const packageText = await bunFile(path.join(root, "package.json")).text();
  const metadata = JSON.parse(packageText) as {
    version: string;
    private: boolean;
    license: string;
    dependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  assert.deepEqual(manifest, {
    manifest_version: 3,
    browser_specific_settings: { safari: { strict_min_version: "27.0" } },
    name: "Reader",
    version: metadata.version,
    description: "Conservative inline article completion for Safari.",
    icons,
    permissions: ["declarativeNetRequestWithHostAccess"],
    host_permissions: [...siteMatches, ...articleDeliveryMatches],
    declarative_net_request: {
      rule_resources: [
        { id: "article_delivery", enabled: true, path: "rules/article.json" },
      ],
    },
    content_scripts: [
      {
        matches: siteMatches,
        js: ["content.js"],
        run_at: "document_end",
        all_frames: false,
      },
      {
        matches: [wsjMatch],
        css: ["wsj.css"],
        run_at: "document_start",
        all_frames: false,
      },
    ],
  });
  assert.equal(metadata.private, true);
  assert.equal(metadata.license, "MIT");
  assert.deepEqual(metadata.dependencies ?? {}, {});
  assert.deepEqual(metadata.optionalDependencies ?? {}, {});
  assert.deepEqual(metadata.peerDependencies ?? {}, {});
  assert.ok(
    Object.values(metadata.devDependencies).every(
      (value) => value === "latest",
    ),
  );
  for (const file of [
    "bun.lock",
    "bun.lockb",
    "package-lock.json",
    "npm-shrinkwrap.json",
    "pnpm-lock.yaml",
    "yarn.lock",
  ])
    await assert.rejects(fs.access(path.join(root, file)), { code: "ENOENT" });
  const ruleBytes = await readBytes(
    path.join(root, "extension/rules/article.json"),
  );
  const rules: unknown = JSON.parse(ruleBytes.toString("utf8"));
  assert.deepEqual(rules, articleRules);
  const hash = new CryptoHasher("sha256")
    .update(manifestText)
    .update(ruleBytes);
  hash.update(Bun.version).update(await readBytes(import.meta.path));
  hash.update(await readBytes(path.join(root, "tsconfig.json")));
  for (const image of images) hash.update(image);
  const sourceDirectory = path.join(root, "src");
  for (const file of await inventory(sourceDirectory)) {
    hash.update(file).update(await readBytes(path.join(sourceDirectory, file)));
  }
  const buildId = hash.digest("hex");
  const outputs = await bundleBrowserScripts(
    {
      content: "src/content.ts",
    },
    "extension",
    buildId,
  );
  outputs.push({
    path: path.join(extensionDirectory, "wsj.css"),
    contents: await readBytes(path.join(root, "src/wsj.css")),
  });
  return { version: metadata.version, buildId, outputs };
}

async function verifyInventory() {
  assert.deepEqual(await inventory(extensionDirectory), [
    "content.js",
    "content.js.map",
    "images",
    "manifest.json",
    "rules",
    "wsj.css",
  ]);
  assert.deepEqual(await inventory(path.join(extensionDirectory, "rules")), [
    "article.json",
  ]);
}

export async function verifyExtension() {
  const build = await compile();
  for (const { path: file, contents } of build.outputs) {
    const relative = path.relative(root, file);
    const checkedIn = await readBytes(file);
    assert.ok(
      checkedIn.equals(contents),
      `Stale generated artifact ${relative}. Run .bun/bin/bun run build and review the diff.`,
    );
  }
  await verifyInventory();
  return build;
}

if (import.meta.main) {
  const { version, buildId, outputs } = await compile();
  for (const { path: file, contents } of outputs) await write(file, contents);
  await verifyInventory();
  console.log(`Built Reader ${version}; ${buildId}`);
}
