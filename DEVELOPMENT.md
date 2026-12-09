# Development

## Setup

Use stable [Bun](https://bun.com/docs/installation) 1.4.4 or later and Git. Browser validation requires Safari 27 or later on macOS.

```sh
bun install --no-save
bun run deps:latest
bun run build
bun run check
```

Direct development dependencies use `latest` without a committed lockfile. The project uses Bun's native type checker and formatter, and tsgolint for type-aware Oxlint checks. Rolldown retains the explicit Safari 27 compilation target. Bun 1.4.5 does not provide a native `lint` command, so Oxlint and tsgolint remain installed.

## Architecture

Reader injects bundled JavaScript and CSS on `cn.wsj.com`. Article completion runs on eligible `/articles/` routes. Scroll recovery also runs elsewhere on the site. The `www.wsj.com` grant supports the static native-client request rule.

Reader verifies the canonical URL, headline, explicit completeness, and native paragraph prefix before inserting a missing suffix. Conflicting sources prevent completion. Rollback retracts additions and edits that Reader still owns. The article audit coalesces relevant mutations within 80 milliseconds and ends after 30 seconds. Scroll observation can continue afterward.

## Local verification

- `bun run build` generates `extension/` from the installed toolchain.
- `bun run check` runs offline after installation. It validates installed dependencies, types, lint, formatting, runtime behavior, and protected-source hashes. Artifact tests rebuild in memory and compare the result with `extension/`.
- `bun run deps:latest` contacts npm to compare installed direct development dependencies with their stable `latest` versions. Run it after dependency installation or updates and before publishing. Review any regenerated files after toolchain updates.

The GitHub Actions `Reader checks` workflow runs the same dependency and quality checks on pushes to `main` and on manual dispatch.

## Testing

When authorized, serve synthetic fixtures with `bun run browser:serve:built` and open the loopback URL in Safari. Check `globalThis.readerChecks` for the expected build and suite IDs, all named cases passing once, zero faults, and `state: "passed"`.

For page-cache testing, open `/articles/lifecycle`, confirm `globalThis.readerLifecycle.state === "ready"`, navigate to `/lifecycle-away`, and use Back. Check the lifecycle report. Inspect `globalThis.readerPerformance` at `/performance` for synthetic workload measurements.

For installed-extension acceptance, load the generated extension in Safari and confirm the build ID, host grants, injection scope, and request-rule behavior. With legitimate access, inspect a homepage and at least two ordinary articles. Check native paragraph order, completeness, additions, hydration, navigation, page-cache behavior, scrolling, controls, and media. Stop on HTTP 403, HTTP 429, or human verification. Do not collect credentials or private article text.

Use the [Safari MCP server](https://webkit.org/blog/18136/introducing-the-safari-mcp-server-for-web-developers/) only when authorized. Start it with `/usr/bin/safaridriver --mcp`. Preserve personal tabs and site permissions, and stop owned fixture servers after testing.

## Release

Update the package and manifest versions and the Changelog. Build and run `bun run deps:latest` and `bun run check` before committing and tagging the release.

Create and verify the local archive from a clean checkout of the release tag.

```sh
tag="$(git describe --exact-match --tags HEAD)"
git archive --format=zip --prefix=Reader/ --output=Reader.zip "$tag" extension/
unzip -t Reader.zip
```

Compare the archive with the tagged extension before uploading. Use the corresponding Changelog entry for the GitHub release notes.

## Verification

Build `b627ec85196b9acbac5a5a99d4345ca1466ced9fa14e343cfddad2b52ae03622` for `v1.0.2` passed 71 automated tests on macOS 27.2.1 with Bun 1.4.5, TypeScript 7.0.2, Rolldown 1.4.0, Oxlint 1.96.0, tsgolint 7.0.2009, and Oxfmt 0.81.0. Safari 27.2 passed 18 synthetic browser cases, four page-cache cases, and three synthetic workloads.

On 2026-12-06, the same toolchain reproduced the `v1.0.2` build byte for byte. After removing the writing-guidelines test, `bun run check` passed all 70 remaining tests, and `bun run deps:latest` confirmed that all direct development dependencies matched the registry's `latest` tags.

In Safari 27.2, the owner verified live article restoration with `v1.0.1`. Browser checks also confirmed the extension's behavior on preview and unverified articles, and that Safari's page cache preserved reading position and native elements. Applied request-header values and long-session resource use remain unmeasured.

On 2026-12-09, [GitHub Actions run 3](https://github.com/LINYICo/Reader/actions/runs/48251721346) verified the Bun type-checker and formatter migration on macOS 26.7.2 with Bun 1.4.5, Rolldown 1.4.0, Oxlint 1.97.0, and tsgolint 7.0.2009. All eight direct development dependencies matched their stable `latest` versions. Both type-checking projects passed, lint reported zero warnings and errors across 107 rules, formatting passed, and all 70 automated tests passed. The original build ID `b627ec85196b9acbac5a5a99d4345ca1466ced9fa14e343cfddad2b52ae03622` was reproduced byte for byte and the protected runtime baseline passed. Safari 27 browser acceptance was not repeated.
