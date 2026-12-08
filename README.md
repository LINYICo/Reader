# Reader

Reader is a Safari Web Extension for [WSJ Chinese](https://cn.wsj.com/) that restores verified missing article text from structured data already present in the page while preserving the original reading experience.

## Features

- Complete eligible articles using verified structured text from the current document.
- Leave native content unchanged when article identity, completeness, or paragraph alignment cannot be verified.
- Preserve native article elements, controls, media, and reading position.
- Retract Reader-owned changes when page reconciliation or navigation invalidates them.
- Restore scrolling when hidden consent containers leave the document locked.
- Use a standalone Manifest V3 extension with no third-party runtime dependencies or background worker.

## Requirements

- Safari 27.0 or later on macOS.
- Stable [Bun](https://bun.com/) and [Git](https://git-scm.com/) for development only.

## Quick Start

1. **Download** [Reader.zip](https://github.com/LINYICo/Reader/releases/latest/download/Reader.zip) and unzip it.
2. **Install:** Enable **Show features for web developers** in Safari Settings > Advanced. In the Developer tab, choose **Add Temporary Extension…** and select `Reader/extension/`.
3. **Enable:** In Safari Settings > Extensions, enable Reader and allow access to `cn.wsj.com` and `www.wsj.com`.
4. **Read:** Open or reload an article on [WSJ Chinese](https://cn.wsj.com/). Reader works automatically.

> [!IMPORTANT]
> Temporary extensions are removed after 24 hours or when Safari quits. Reinstall Reader when needed.

## Development

Reader uses TypeScript, Bun, Rolldown, Oxlint, tsgolint, and Oxfmt. The browser runtime is bundled as a standalone content script without third-party runtime packages.

```bash
git clone https://github.com/LINYICo/Reader.git
cd Reader
bun install --no-save
bun run deps:latest
bun run build
bun run check
```

Load the generated `extension/` directory in Safari by following the Quick Start instructions above.

```text
extension/  Installable Safari extension
src/        Browser runtime and styles
tests/      Runtime and artifact tests
tools/      Build, verification, and browser fixtures
```

`bun run check` verifies installed dependencies, types, lint, formatting, runtime behavior, protected sources, and generated artifacts locally. `bun run deps:latest` checks installed development dependency versions against the npm registry.

## License

[MIT](LICENSE)
