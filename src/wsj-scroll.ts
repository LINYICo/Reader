const containerPrefix = "sp_message_container_";
const containersSelector = `[id^="${containerPrefix}"]`;
const framesSelector = 'iframe[id^="sp_message_iframe_"]';
const dialogsSelector = 'dialog[open],[role="dialog"],[aria-modal="true"]';
const watched = `${containersSelector},${framesSelector},${dialogsSelector},style`;

export const wsjScrollAttributes = [
  "class",
  "style",
  "id",
  "role",
  "open",
  "aria-modal",
  "aria-hidden",
  "hidden",
];

export function createWsjScroll(
  document: Document,
  changed?: (active: boolean) => void,
) {
  const root = document.documentElement;
  let watchedNodes: Element[] = [];

  function setActive(active: boolean): void {
    if (root.hasAttribute("data-reader-wsj-scroll") === active) return;
    root.toggleAttribute("data-reader-wsj-scroll", active);
    changed?.(active);
  }

  function visible(node: Element): boolean {
    if (typeof node.checkVisibility === "function")
      return node.checkVisibility({ visibilityProperty: true });
    const style = document.defaultView?.getComputedStyle(node);
    return style?.display !== "none" && style?.visibility !== "hidden";
  }

  function reset(): void {
    watchedNodes = [];
    setActive(false);
  }

  function update(records?: MutationRecord[]): void {
    if (!root.classList.contains("sp-message-open")) {
      reset();
      return;
    }
    if (
      records &&
      !records.some((record) => {
        if (record.type === "characterData") return false;
        const node = record.target as Element;
        if (record.type === "attributes")
          return (
            (node !== root || record.attributeName === "class") &&
            (node === root ||
              node.matches(watched) ||
              !!node.closest(containersSelector) ||
              watchedNodes.some((known) => node.contains(known)))
          );
        return (
          !!node.closest(`style,${containersSelector}`) ||
          [...record.addedNodes, ...record.removedNodes].some(
            (entry) =>
              entry.nodeType === 1 &&
              ((entry as Element).matches(watched) ||
                !!(entry as Element).querySelector(watched)),
          )
        );
      })
    )
      return;
    const containers = [...document.querySelectorAll(containersSelector)];
    const dialogs = [...document.querySelectorAll(dialogsSelector)];
    watchedNodes = [...containers, ...dialogs];
    const hiddenMessages =
      containers.length > 0 &&
      containers.every(
        (container) =>
          !visible(container) &&
          container.querySelector(framesSelector)?.id ===
            "sp_message_iframe_" + container.id.slice(containerPrefix.length),
      );
    setActive(hiddenMessages && !dialogs.some(visible));
  }

  return { update, reset };
}
