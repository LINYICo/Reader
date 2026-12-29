<div align="center">
  <img src="extension/images/icon-256.png" width="72" height="72" alt="">
  <h1>Reader</h1>
  <p>A Safari extension that serves as a reading aid for the <a href="https://cn.wsj.com/">WSJ</a> website.</p>
  <p>
    <a href="https://github.com/LINYICo/Reader/releases/latest"><img src="https://img.shields.io/github/v/release/LINYICo/Reader?style=flat-square&color=2563eb" alt="Latest release"></a>
    <img src="https://img.shields.io/badge/Safari-27%2B-2563eb?style=flat-square" alt="Safari 27 or later">
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square" alt="MIT license"></a>
  </p>
  <p>
    <strong><a href="https://github.com/LINYICo/Reader/releases/latest/download/Reader.zip">Download</a></strong>
    &nbsp;·&nbsp; <a href="#install">Install</a>
    &nbsp;·&nbsp; <a href="CHANGELOG.md">Changelog</a>
    &nbsp;·&nbsp; <a href="DEVELOPMENT.md">Guide</a>
  </p>
</div>

## Feature

- Restores missing paragraphs in WSJ Chinese articles from text already in the page.
- Preserves links, media, controls, and reading position; reverts edits on page changes and restores locked scrolling.
- Injects only on `cn.wsj.com`, with no settings page, background worker, or runtime dependencies.

## Install

Requires **Safari 27 or later on macOS**. Verified on Safari 27.3.

Download and unzip [Reader.zip](https://github.com/LINYICo/Reader/releases/latest/download/Reader.zip).

In **Safari → Settings → Advanced**, enable **Show features for web developers**.

Open **Developer → Add Temporary Extension…** and select the extracted `Reader/extension/` folder containing `manifest.json`. Authenticate if prompted.

In **Extensions**, enable Reader and allow access to `cn.wsj.com` and `www.wsj.com`. Reload the article.

> [!NOTE]
> Safari [removes temporary extensions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) after 24 hours or when you quit Safari. Keep the extracted folder handy to reinstall Reader.

## Development

Reader is written in TypeScript and built with Bun. Formatting and lint rules live in [bunfig.toml](bunfig.toml). The extension has no third-party runtime dependencies.

```sh
git clone https://github.com/LINYICo/Reader.git
cd Reader
bash tools/install-bun.sh
.bun/bin/bun install --no-save
.bun/bin/bun run build
.bun/bin/bun run check
```

Load `extension/` in Safari using the [installation steps](#install). See the [developer guide](DEVELOPMENT.md) for browser tests and release checks.

## License

[MIT](LICENSE)
