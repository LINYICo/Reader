# Reader

Reader is a Safari Web Extension for [WSJ Chinese](https://cn.wsj.com/). It can complete an article when the page already contains a verified copy of the missing text. It preserves the original paragraphs, links, media, controls, and reading position.

## Install on macOS

Reader requires Safari 27.0 or later. Release 1.0.3 was tested with Safari 27.3.

1. [Download Reader.zip](https://github.com/LINYICo/Reader/releases/latest/download/Reader.zip) and unzip it.
2. In Safari, open Settings → Advanced and enable **Show features for web developers**.
3. In Settings → Developer, choose **Add Temporary Extension…** and select the extracted `Reader/extension/` folder containing `manifest.json`. Authenticate if Safari prompts you.
4. In Settings → Extensions, enable Reader and grant access to `cn.wsj.com` and `www.wsj.com`. Reload the article.

[Safari removes temporary extensions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) after 24 hours or when you quit Safari. Repeat the installation to use Reader again.

## What to expect

- Reader checks the article address, headline, completeness, and visible text. If those checks fail or sources disagree, it leaves the article as delivered.
- Reader removes its own additions when the page changes and can restore scrolling when a hidden consent panel leaves the page locked.
- Scripts and styles run only on `cn.wsj.com`. Static rules set referral headers for article navigation and a specific client request to `www.wsj.com`. Reader has no background worker or settings page.

## Development

[Development](DEVELOPMENT.md) covers the project-local Bun installation, local checks, Safari fixtures, and release process. The extension ships without third-party runtime packages.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
