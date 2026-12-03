import { expect, test } from "bun:test";
import { isAllowedVersion } from "../../tools/dependencies.ts";

test("dependency policy accepts stable releases", () => {
  expect(isAllowedVersion("7.0.2")).toBe(true);
  expect(isAllowedVersion("7.0.2009")).toBe(true);
  expect(isAllowedVersion("31.0.1")).toBe(true);
  expect(isAllowedVersion("7.0.2+build.1")).toBe(true);
  expect(isAllowedVersion("7.0.2+build-1.00")).toBe(true);
});

test("dependency policy rejects prereleases and invalid versions", () => {
  expect(isAllowedVersion("7.1.0-beta")).toBe(false);
  expect(isAllowedVersion("7.1.0-dev.20261202")).toBe(false);
  expect(isAllowedVersion("7.1.0-rc.1")).toBe(false);
  expect(isAllowedVersion("latest")).toBe(false);
  expect(isAllowedVersion("v7.0.2")).toBe(false);
  expect(isAllowedVersion("7.0.2+bad_id")).toBe(false);
  expect(isAllowedVersion("7.0.2+build..1")).toBe(false);
  expect(isAllowedVersion("7.0.2+build.")).toBe(false);
});
