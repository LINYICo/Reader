# Repository instructions

Read [WRITING.md](WRITING.md) and [DEVELOPMENT.md](DEVELOPMENT.md) before making changes.

## Protected runtime

Do not modify `src/`, `extension/rules/article.json`, or the manifest's original host grants and request-rule configuration without explicit owner authorization. Preserve the runtime's exact bytes and verify its baseline before publishing.

Reader injects only on `https://cn.wsj.com/*`. Retain the narrowly scoped `https://www.wsj.com/*` native-client host grant. Do not introduce other publishers, translation, a settings page, or a background worker.

## Development

- Use stable Bun, Rolldown, TypeScript, Oxlint, and Oxfmt. Declare direct development dependencies as `latest` and do not commit lockfiles.
- Keep the browser bundle free of third-party packages. Do not add code comments or inline quality-rule suppressions.
- Run dependency, type, lint, formatting, regression, and generated-artifact checks before publishing.
- Keep CI read-only and verify committed artifacts without rewriting them. Record actual toolchain versions, build ID, and verification results in [DEVELOPMENT.md](DEVELOPMENT.md).
- Never store credentials, cookies, tokens, private article text, or unrelated page data. Use synthetic fixtures and preserve browser state.

## Documentation and releases

Preserve [WRITING.md](WRITING.md) byte for byte. Keep documentation at the repository root. Maintain [CHANGELOG.md](CHANGELOG.md) as the release record and synchronize GitHub and Linear documentation. Keep exactly one top-level Linear document for each root-level project document and license.

Publish Linear project updates only for new verified releases. Use the corresponding Changelog entry without separate progress or review updates.

Work on `main` in the active repository. Obtain explicit owner authorization before changing versions, publishing, rewriting history, or deleting releases. Preserve license and asset attribution. Package only the tagged extension as `Reader.zip` with `Reader/extension/` inside.
