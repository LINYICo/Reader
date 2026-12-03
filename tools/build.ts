import { rolldown, VERSION as rolldownVersion } from "rolldown";
import { CryptoHasher, file as bunFile, write } from "bun";
import { realpathSync } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import assert from "node:assert/strict";
import { articleDeliveryMatches, articleRules } from "../src/network.ts";
import { siteMatches, wsjMatch } from "../src/sites.ts";
import type { RolldownOutput } from "rolldown";

export const root = path.resolve(import.meta.dir, "..");
const browserTarget = "safari27";

async function readBytes(file: string) {
  return Buffer.from(await bunFile(file).arrayBuffer());
}

export function assertStandaloneOutput(
  output: RolldownOutput["output"],
  filename: string,
  sourcemap: boolean,
) {
  assert.deepEqual(
    output.map((file) => file.fileName).sort(),
    sourcemap ? [filename, `${filename}.map`] : [filename],
    `Expected one standalone browser script at ${filename}`,
  );
  const [entry] = output;
  assert.ok(entry.type === "chunk" && entry.isEntry);
  assert.equal(entry.fileName, filename);
  assert.deepEqual(entry.imports, []);
  assert.deepEqual(entry.dynamicImports, []);
  assert.deepEqual(entry.exports, []);
  return entry;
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
      const checkedModules = new Set<string>();
      const assertProjectModule = (id: string) => {
        if (checkedModules.has(id)) return;
        const message = `Browser bundles must contain only project source: ${id}`;
        assert.ok(path.isAbsolute(id), message);
        const relative = path.relative(resolvedRoot, realpathSync(id));
        const segments = relative.split(path.sep);
        assert.ok(
          !segments.includes("node_modules") &&
            (segments[0] === "src" ||
              (input.startsWith("tools/") && segments[0] === "tools")) &&
            segments.length > 1,
          message,
        );
        checkedModules.add(id);
      };
      const bundle = await rolldown({
        cwd,
        input,
        platform: "browser",
        experimental: { attachDebugInfo: "none" },
        transform: {
          target: browserTarget,
          define: buildId ? { __READER_BUILD__: JSON.stringify(buildId) } : {},
        },
        onLog(level, log, handle) {
          handle(level === "warn" ? "error" : level, log);
        },
        plugins: [
          {
            name: "reader-project-modules",
            moduleParsed({ id }) {
              assertProjectModule(id);
            },
          },
        ],
      });
      try {
        const { output } = await bundle.generate({
          file: path.join(cwd, directory, filename),
          format: "iife",
          comments: { legal: true, annotation: false, jsdoc: false },
          sourcemap: buildId !== undefined,
        });
        const entry = assertStandaloneOutput(
          output,
          filename,
          buildId !== undefined,
        );
        for (const id of entry.moduleIds) assertProjectModule(id);
        return output.map((file) => {
          const contents = file.type === "chunk" ? file.code : file.source;
          return {
            path: path.join(cwd, directory, file.fileName),
            contents:
              typeof contents === "string"
                ? Buffer.from(contents, "utf8")
                : Buffer.from(contents),
          };
        });
      } finally {
        await bundle.close();
      }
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
  const formatConfigText = await bunFile(
    path.join(root, ".oxfmtrc.json"),
  ).text();
  const ruleBytes = await readBytes(
    path.join(root, "extension/rules/article.json"),
  );
  const rules: unknown = JSON.parse(ruleBytes.toString("utf8"));
  assert.deepEqual(rules, articleRules);
  const hash = new CryptoHasher("sha256")
    .update(manifestText)
    .update(ruleBytes)
    .update(formatConfigText);
  hash.update(rolldownVersion).update(await readBytes(import.meta.path));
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
    path: path.join(root, "extension/rules/article.json"),
    contents: ruleBytes,
  });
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
      `Stale generated artifact ${relative}. Run bun run build and review the diff.`,
    );
  }
  await verifyInventory();
  return build;
}

if (import.meta.main) {
  const { version, buildId, outputs } = await compile();
  await fs.mkdir(path.join(extensionDirectory, "rules"), { recursive: true });
  for (const { path: file, contents } of outputs) await write(file, contents);
  await verifyInventory();
  console.log(`Built Reader ${version}; ${buildId}`);
}
