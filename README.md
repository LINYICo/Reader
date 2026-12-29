<div align="center">
  <img src="extension/images/icon-256.png" width="72" height="72" alt="">
  <h1>Reader</h1>
  <p>A Safari extension that restores missing paragraphs on <a href="https://cn.wsj.com/">WSJ Chinese</a> using text already in the page.</p>
  <p>
    <a href="https://github.com/LINYICo/Reader/releases/latest"><img src="https://img.shields.io/github/v/release/LINYICo/Reader?style=flat-square&color=2563eb" alt="Latest release"></a>
    <img src="https://img.shields.io/badge/Safari-27%2B-2563eb?style=flat-square" alt="Safari 27 or later">
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square" alt="MIT license"></a>
  </p>
  <p>
    <strong><a href="https://github.com/LINYICo/Reader/releases/latest/download/Reader.zip">Download Reader.zip</a></strong>
    &nbsp;·&nbsp; <a href="#install">Install</a>
    &nbsp;·&nbsp; <a href="CHANGELOG.md">Changelog</a>
    &nbsp;·&nbsp; <a href="DEVELOPMENT.md">Developer guide</a>
  </p>
</div>

## Install

Requires **Safari 27 or later on macOS**. Verified on Safari 27.3.

1. Download and unzip [Reader.zip](https://github.com/LINYICo/Reader/releases/latest/download/Reader.zip).
2. Open **Safari → Settings → Advanced** and enable **Show features for web developers**.
3. In **Developer → Add Temporary Extension…**, select the extracted `Reader/extension/` folder containing `manifest.json`, and authenticate if prompted.
4. Enable Reader in **Extensions**, allow access to `cn.wsj.com` and `www.wsj.com`, then reload the article.

> [!NOTE]
> Safari [removes temporary extensions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) after 24 hours or when you quit Safari. Keep the extracted folder handy to reinstall Reader.

## How it works

Reader compares the article URL, headline, and visible paragraphs with the complete text embedded in the page. When the sources agree, it restores only the missing paragraphs; when they conflict, the article is left untouched.

Links, media, controls, and reading position remain in place. Reader also reverts its own edits when the page changes and restores scrolling when a consent panel locks the page.

<details>
<summary><strong>Why does Reader need access to two domains?</strong></summary>

| Domain        | Access                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| `cn.wsj.com`  | Runs the content script and styles. Sets a referral header on article navigation.                      |
| `www.wsj.com` | Sets a referral header on one specific client request from WSJ Chinese. No scripts or styles run here. |

Exact scope: [manifest](extension/manifest.json) and [request rules](extension/rules/article.json).

</details>

## Build from source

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

---

[MIT License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
