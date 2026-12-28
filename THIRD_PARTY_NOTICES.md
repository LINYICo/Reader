# Third-party notices

Reader's original source is licensed under [MIT](LICENSE).

## Icons

The seven PNG icons render `flame.fill` from Apple's [SF Symbols](https://developer.apple.com/sf-symbols/).

## Development tools

Reader uses [Bun](https://bun.com/) for builds and checks. Tests use [jsdom](https://github.com/jsdom/jsdom) for isolated documents and [fast-check](https://fast-check.dev/) for generated inputs. The project also uses `@types/bun` and `@types/jsdom`. These tools and declarations are excluded from the extension archive.

## Engineering references

- [WXT ContentScriptContext](https://github.com/wxt-dev/wxt/blob/main/packages/wxt/src/utils/content-script-context.ts): Extension-context cleanup.
- [Dark Reader DOM utilities](https://github.com/darkreader/darkreader/blob/main/src/inject/utils/dom.ts): Overlapping mutation-root handling.
- [WPT MutationObserver tests](https://github.com/web-platform-tests/wpt/blob/master/dom/nodes/MutationObserver-attributes.html) and [page-cache focus tests](https://github.com/web-platform-tests/wpt/blob/master/html/browsers/browsing-the-web/back-forward-cache/focus.html): Browser assertions.
