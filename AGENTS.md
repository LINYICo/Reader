# Repository instructions

Read [DEVELOPMENT.md](DEVELOPMENT.md) before making changes.

## Protected runtime

Do not modify `src/`, `extension/rules/article.json`, or the manifest's original host grants and request-rule configuration without explicit owner authorization. Preserve the runtime's exact bytes and verify its baseline before publishing.

Reader injects only on `https://cn.wsj.com/*`. Retain the narrowly scoped `https://www.wsj.com/*` native-client host grant. Do not introduce other publishers, translation, a settings page, or a background worker.

## Development

- Install stable Bun 1.5.0 or later with `bash tools/install-bun.sh`. Use `.bun/bin/bun` for installation, type checking, linting, formatting, bundling, and tests. Declare direct development dependencies as `latest` and do not commit lockfiles.
- Keep formatting and lint rules in `bunfig.toml`. Preserve the separate browser type check.
- Keep the browser bundle free of third-party packages. Do not add code comments or inline quality-rule suppressions.
- Run all checks locally before publishing, including Safari fixtures for changes to the browser bundle. Keep GitHub Actions and workflow files out of this project. Verify the release artifacts without rewriting them.
- Record actual toolchain versions, build ID, and verification results in [DEVELOPMENT.md](DEVELOPMENT.md).
- Never store credentials, cookies, tokens, private article text, or unrelated page data. Use synthetic fixtures and preserve browser state.

## Documentation and releases

Keep documentation at the repository root and architecture details in [DEVELOPMENT.md](DEVELOPMENT.md). Maintain [CHANGELOG.md](CHANGELOG.md) as the release record and use the corresponding entry for GitHub release notes.

Work on `main` in the active repository. Obtain explicit owner authorization before changing versions, publishing, rewriting history, or deleting releases. Preserve license and asset attribution. Package only the tagged extension as `Reader.zip` with `Reader/extension/` inside.
