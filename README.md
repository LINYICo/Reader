# Reader

Reader is a Safari Web Extension for [WSJ Chinese](https://cn.wsj.com/). It completes missing article text from verified structured page data while preserving the publisher's original elements and reading position.

## Features

- Complete eligible articles using text already present in the current document.
- Preserve articles when identity, completeness, or native text cannot be verified.
- Retract owned additions when reconciliation or navigation invalidates them.
- Restore scrolling when a hidden WSJ consent container leaves the page locked.

## Tech stack

| Category    | Technology      | Details                             |
| ----------- | --------------- | ----------------------------------- |
| Platform    | Safari, WebKit  | Safari Web Extension                |
| Language    | TypeScript      | Strict browser and tooling code     |
| Development | Bun             | Dependencies, scripts, and tests    |
| Bundling    | Rolldown        | Standalone content script           |
| Code checks | TypeScript, Oxc | Type checking, lint, and formatting |

## Architecture

```mermaid
flowchart TB
  Entry[Safari content script] --> Session[Session and navigation]
  Session --> Observer[DOM observation and scroll recovery]
  Session --> Completion[Article completion]
  Completion --> Inspection[Native article inspection]
  Inspection --> Sources[Structured page data]
  Sources --> Validation[Identity and text validation]
  Validation --> Completion
  Completion --> Native[Publisher DOM and reading position]
```

See [development](DEVELOPMENT.md#architecture) for recovery and observation details.

## Project structure

```text
├── extension/   Installable Safari extension
├── src/         Protected browser runtime
├── tests/       Runtime and artifact tests
└── tools/       Build and browser fixtures
```

## Requirements

- Safari 27 or later on macOS.
- Stable Bun and Git for development.

## Installation

1. Download [Reader.zip](https://github.com/LINYICo/Reader/releases/latest/download/Reader.zip) and unzip it. The extension folder is `Reader/extension/`.
2. In **Safari > Settings > Advanced**, enable **Show features for web developers** if the **Developer** tab is hidden.
3. In **Developer**, choose **Add Temporary Extension…** and select `Reader/extension/`. Complete Safari's unsigned-extension prompt if it appears.
4. In **Extensions**, enable Reader and grant access to `cn.wsj.com` and `www.wsj.com`. Reopen the article after granting access.

Safari removes temporary extensions after 24 hours or when you quit. Repeat the installation when needed. See [Apple's installation guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

## Usage

Open an eligible article on WSJ Chinese. Reader automatically verifies the available data and native text before adding missing content. A complete native article may need no additions.

Inspect diagnostic fields in Safari Web Inspector:

```js
({
  build: document.documentElement.dataset.readerBuild,
  status: document.documentElement.dataset.readerStatus,
  reason: document.documentElement.dataset.readerReason,
});
```

- `enhanced`: Verified missing text was inserted.
- `native`: Verified text is already present.
- `preserved`: Completion could not be safely verified.
- `ignored`: The route is outside article scope.
- `unsupported`: A required browser API is unavailable.
- `error`: Processing failed; inspect the Reader console message.

If diagnostics are missing, check installation, permissions, build ID, and a fresh navigation.

## Development

Follow the [development setup](DEVELOPMENT.md#setup) to build from source, then select the repository's `extension/` folder in Safari. Run `bun run check` locally after changes.

## License

[MIT](LICENSE)
