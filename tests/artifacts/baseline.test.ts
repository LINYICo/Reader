import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { CryptoHasher, file } from "bun";
import { test } from "bun:test";

const baseline = {
  "extension/rules/article.json": "0271e4775acecf5ebb79a409c98e04bb50e4ecfd",
  "src/content.ts": "25c57768eb678aeec04c79fed07473d4e1e39ee1",
  "src/delivery.ts": "8d09887a275768e6049b986e99760ce55cb5a9a1",
  "src/inspection.ts": "1bdf49828af97a8c0e742300843d8a4232031886",
  "src/model.ts": "b395941e1fda6113581cdfe9a11b60b20e6c3fd3",
  "src/network.ts": "a75bcf9927c086179e62e936f4f2b8f7ea2a0460",
  "src/observation.ts": "cf5e349a7b3e9bf7135947a1c024fd8a3a1e8234",
  "src/page.ts": "cf281b0513938b6e3403b1eb798eaa889f43bd94",
  "src/session.ts": "0d86c85b3917927d4538a13992830e851e2a33b2",
  "src/sites.ts": "e5156ac8f6f74bc027747f4e628f90262b16397a",
  "src/sources.ts": "01035ffb5e9da4a0f63c86c973895f47de92ca61",
  "src/viewport.ts": "e86dce017cf63b1da694df9d6951e54345e80a85",
  "src/wsj-scroll.ts": "6d8ff138bf34b2ee749e29dc7a023cfbe07591b2",
  "src/wsj.css": "b6ec8caabd1c0e478f6e443e318c9300212a5e7d",
  "src/wsj.ts": "9fd12fe7ce691f2bb0cf4674596c8a2fbd3fa22d",
};

test("protected runtime and request rules match the Reader baseline", async () => {
  assert.deepEqual(
    (await readdir("src")).sort(),
    Object.keys(baseline)
      .filter((path) => path.startsWith("src/"))
      .map((path) => path.slice(4))
      .sort(),
  );
  for (const [path, expected] of Object.entries(baseline)) {
    const bytes = Buffer.from(await file(path).arrayBuffer());
    const actual = new CryptoHasher("sha1")
      .update(`blob ${bytes.length}\0`)
      .update(bytes)
      .digest("hex");
    assert.equal(actual, expected, path);
  }
});
