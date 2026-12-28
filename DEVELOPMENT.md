# Development

## Setup

Run these commands from the repository root with Git, Bash, curl, and unzip available. The [official installer](https://bun.com/docs/installation) places the latest stable Bun in the ignored `.bun/` directory. Rerun the script to upgrade Bun. No global installation or shell profile change is required.

```sh
bash tools/install-bun.sh
.bun/bin/bun install --no-save
.bun/bin/bun run deps:latest
.bun/bin/bun run build
.bun/bin/bun run check
```

Use stable Bun 1.5.0 or later. To reproduce 1.0.3, use Bun 1.5.0. Direct development dependencies use `latest` without a committed lockfile. The main type check includes Node types supplied by the Bun and jsdom declarations. The browser check excludes ambient package types.

`Bun.build` emits one browser IIFE per entry. The build checks the module graph, rejects external imports, and rebases source map paths relative to the generated script. Bun targets browsers generally, so verify Safari 27 compatibility with the synthetic fixtures after toolchain upgrades. The build ID includes the Bun version.

## Formatting and linting

Keep both configurations in [bunfig.toml](bunfig.toml). The `[fmt]` section sets an 80-column print width, preserves package key order and excludes protected sources, generated JavaScript and maps, and local build output. Run `.bun/bin/bun run format:check` to check formatting or `.bun/bin/bun run format` to apply it.

Run `.bun/bin/bun run lint` for the directive check and native linting. The `[lint]` section enables type-aware rules and sets the warning limit to zero. Explicit rule options keep checks for unused declarations, unsafe expressions, precision loss and irregular whitespace strict. The script disables nested configurations and inline overrides.

## Architecture

Reader injects bundled JavaScript and CSS on `cn.wsj.com`. Article completion runs on eligible `/articles/` routes. Scroll recovery also runs elsewhere on the site. The `www.wsj.com` grant supports the static native-client request rule.

Reader verifies the canonical URL, headline, explicit completeness, and native paragraph prefix before inserting a missing suffix. Conflicting sources prevent completion. Rollback retracts additions and edits that Reader still owns. The article audit coalesces relevant mutations within 80 milliseconds and ends after 30 seconds. Scroll observation can continue afterward.

## Local verification

- `.bun/bin/bun run build` generates `extension/` from the installed toolchain.
- `.bun/bin/bun run check` runs offline after installation. It validates installed dependencies, types, lint, formatting, runtime behavior, and protected-source hashes. Artifact tests rebuild in memory and compare the result with `extension/`.
- `.bun/bin/bun run deps:latest` contacts npm to compare installed direct development dependencies with their stable `latest` versions. Run it after dependency installation or updates and before publishing. Review any regenerated files after toolchain updates.

Run all checks locally. A push to `main` does not run validation.

## Safari validation

When authorized, serve synthetic fixtures with `.bun/bin/bun run browser:serve:built` and open the loopback URL in Safari. Check `globalThis.readerChecks` for the expected build and suite IDs, all named cases passing once, zero faults, and `state: "passed"`.

For page-cache testing, open `/articles/lifecycle`, confirm `globalThis.readerLifecycle.state === "ready"`, navigate to `/lifecycle-away`, and use Back. Check the lifecycle report. Inspect `globalThis.readerPerformance` at `/performance` for synthetic workload measurements.

For installed-extension acceptance, load the generated extension in Safari and confirm the build ID, host grants, injection scope, and request-rule behavior. With legitimate access, inspect a homepage and at least two ordinary articles. Check native paragraph order, completeness, additions, hydration, navigation, page-cache behavior, scrolling, controls, and media. Stop on HTTP 403, HTTP 429, or human verification. Do not collect credentials or private article text.

Use a separate Safari WebDriver session for automation. Preserve personal tabs and site permissions. End the session and stop the fixture server after testing.

## Release

Update the package and manifest versions and the Changelog. Build and run `.bun/bin/bun run deps:latest` and `.bun/bin/bun run check` before committing and tagging the release.

Create and verify the local archive from a clean checkout of the release tag.

```sh
tag="$(git describe --exact-match --tags HEAD)"
git archive --format=zip --prefix=Reader/ --output=Reader.zip "$tag" extension/
unzip -t Reader.zip
```

Compare every archive path and file byte with the tagged extension before uploading. Verify the published asset digest against the local archive. Use the corresponding Changelog entry for the GitHub release notes.

## Configuration migration

With Bun 1.5.0, comparing the resolved configuration for all 40 TypeScript files confirmed that all 107 previous rules still report errors, including the TypeScript equivalents of five core rules. Formatting probes confirmed the exclusions and package key order. Both type checks and all 70 tests passed with the same dependencies and build ID as 1.0.3.

## Verification for 1.0.3

On 2026-12-28, macOS 27.3 and Bun 1.5.0 (9749a871a) produced build `9eb41ce8a6c799994f1d76e216b4778b68be0b45c49c043be4cc3129b276d0a7`. A build in a second directory produced identical JavaScript and source map bytes.

- All four direct dependencies matched their stable latest versions. The installed versions were `@types/bun` 1.5.0, `@types/jsdom` 30.0.0, `fast-check` 5.0.1 and `jsdom` 31.3.0.
- Both type checks, 107 native lint rules, formatting and all 70 tests passed, including the protected baseline and generated artifacts.
- Safari 27.3 passed 18 synthetic browser cases, four page-cache cases and three synthetic workloads. The browser suite reported zero faults. Installed-extension behavior on live pages and applied request headers were not measured in this run.
