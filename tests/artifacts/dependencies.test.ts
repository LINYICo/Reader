import { expect, test } from "bun:test";
import { isAllowedVersion } from "../../tools/dependencies.ts";

const compiler = {
  name: "tsrs",
  version: "7.1.0-beta.tsrs7",
  optionalDependencies: { "@tsrs/darwin-arm64": "7.1.0-beta.tsrs7" },
};

test("dependency policy accepts stable releases and aligned tsrs beta packages", () => {
  expect(isAllowedVersion("jsdom", "31.0.1", compiler)).toBe(true);
  expect(isAllowedVersion("tsrs", compiler.version, compiler)).toBe(true);
  expect(
    isAllowedVersion("@tsrs/darwin-arm64", compiler.version, compiler),
  ).toBe(true);
  const released = {
    ...compiler,
    version: "7.1.0",
    optionalDependencies: { "@tsrs/darwin-arm64": "7.1.0" },
  };
  expect(isAllowedVersion("tsrs", released.version, released)).toBe(true);
  expect(
    isAllowedVersion("@tsrs/darwin-arm64", released.version, released),
  ).toBe(true);
  const aligned = { ...compiler, version: "7.1.0-tsrs1" };
  expect(isAllowedVersion("tsrs", aligned.version, aligned)).toBe(true);
});

test("dependency policy rejects unrelated prereleases and mismatched native packages", () => {
  expect(isAllowedVersion("jsdom", "31.0.1-beta.1", compiler)).toBe(false);
  expect(isAllowedVersion("tsrs", "7.1.0-dev.20261202", compiler)).toBe(false);
  expect(isAllowedVersion("tsrs", "7.1.0", compiler)).toBe(false);
  expect(isAllowedVersion("@tsrs/darwin-arm64", "7.1.0", compiler)).toBe(false);
  expect(isAllowedVersion("@tsrs/unknown", "7.1.0", compiler)).toBe(false);
  expect(isAllowedVersion("@tsrs/unknown", compiler.version, compiler)).toBe(
    false,
  );
  expect(
    isAllowedVersion("@tsrs/darwin-arm64", "7.1.0-beta.tsrs6", compiler),
  ).toBe(false);
});
