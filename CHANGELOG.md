# Changelog

## Unreleased

- Consolidated formatting and type-aware lint rules in `bunfig.toml` and removed both legacy configuration files.

## 1.0.3 - 2026-12-28

- Verified article completion, scrolling, navigation, and page-cache restoration with synthetic fixtures in Safari 27.3. Safari 27.0 remains the minimum version.
- Switched to the official project-local Bun installer and native Bun bundling, linting, type checking, and formatting. Reduced direct development dependencies from eight to four.
- Added source map checks and blocked external package imports in browser bundles. Updated property tests for fast-check 5.
- Removed the GitHub Actions workflow and documented local release checks. Updated the Safari installation and permission instructions.

## 1.0.2 - 2026-12-03

### Improvements

- Add a direct download and step-by-step Safari installation instructions.
- Distinguish local verification from online dependency version checks and clarify icon attribution.

### Removed

- Remove the GitHub Actions workflow and run development and release checks locally.
- Remove duplicate unsupported-site test cases while retaining site-scope coverage.

## 1.0.1 - 2026-12-03

### Improvements

- Adopt the official native TypeScript compiler and retain type-aware Oxlint checks using tsgolint.
- Package the extension in `Reader.zip` under `Reader/extension/`.

### Optimizations

- Verify committed artifacts without redundant CI builds or duplicate dependency metadata reads.

### Fixes

- Reject unexpected working-tree changes in CI and exclude local release archives and Safari metadata from version control.
- Reject malformed Semantic Versioning build metadata during dependency checks.

## 1.0.0 - 2026-12-03

### Features

- Complete eligible WSJ Chinese articles from verified structured text in the current document.
- Preserve native article elements, controls, and reading position during completion and rollback.
- Restore scrolling when hidden WSJ consent containers leave the document locked.

### Improvements

- Use a standalone Safari Web Extension with narrowly scoped host permissions and no third-party runtime packages.
- Protect every runtime source file and static request rule with exact-byte regression checks.
- Use Bun, Rolldown, tsrs, and Oxc for development and build verification.

### Optimizations

- Streamline continuous integration while retaining independent generated-artifact checks.

### Fixes

- Retry transient dependency-registry failures without relaxing version requirements.
