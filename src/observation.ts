import { attributeScopes, changesInspection } from "./inspection.ts";
import { createWsjScroll, wsjScrollAttributes } from "./wsj-scroll.ts";

export function observeDocument(
  document: Document,
  notify?: () => void,
  options: {
    wsjScrollChanged?: (active: boolean) => void;
  } = {},
) {
  const view = document.defaultView as {
    MutationObserver: typeof MutationObserver;
  } | null;
  if (!view) throw new Error("Cannot observe a document without a window");
  const wsj = createWsjScroll(document, options.wsjScrollChanged);
  wsj.update();
  let audit = notify;
  const observer = new view.MutationObserver((records) => {
    wsj.update(records);
    if (!audit) return;
    if (changesInspection(records)) audit();
  });
  function observe(): void {
    observer.observe(document.documentElement, {
      childList: true,
      characterData: !!audit,
      attributes: true,
      attributeOldValue: !!audit,
      attributeFilter: [
        ...new Set([
          ...(audit ? Object.keys(attributeScopes) : []),
          ...wsjScrollAttributes,
        ]),
      ],
      subtree: true,
    });
  }
  observe();
  return {
    stopArticle(): void {
      audit = undefined;
      observe();
    },
    stop(this: void): void {
      audit = undefined;
      observer.disconnect();
      wsj.reset();
    },
  };
}
