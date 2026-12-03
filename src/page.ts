import { articleAddress } from "./model.ts";
import { sourceSelector } from "./sources.ts";
import { inspectPage, isNativeText, nativeText } from "./inspection.ts";
import type { PageSnapshot } from "./inspection.ts";
import { captureViewport } from "./viewport.ts";

interface Addition {
  node: HTMLElement;
  reference: Node;
  parent: Node | null;
  article: HTMLElement | null;
  edit?: { node: Text; parent: Node | null; before: string; after: string };
}

function ownsAddition({ node, reference, parent, article }: Addition): boolean {
  return (
    node.parentNode === parent &&
    !!article?.contains(node) &&
    node.isEqualNode(reference)
  );
}

function applyCompletion(
  snapshot: PageSnapshot,
  document: Document,
  href: string,
  signal: AbortSignal,
  beforeWrite: () => void,
): Addition[] | null {
  if (snapshot.decision.kind !== "append") return [];
  const last = snapshot.paragraphs.at(-1);
  if (
    signal.aborted ||
    snapshot.article?.ownerDocument !== document ||
    articleAddress(href, href) !== snapshot.address ||
    !last?.isConnected ||
    !snapshot.article?.contains(last)
  )
    return null;
  const current = inspectPage(document, href);
  const actual = current.decision;
  const expected = snapshot.decision;
  if (
    signal.aborted ||
    current.article !== snapshot.article ||
    current.paragraphs.length !== snapshot.paragraphs.length ||
    current.paragraphs.some(
      (node, index) =>
        node !== snapshot.paragraphs[index] ||
        !node.isConnected ||
        current.text[index] !== snapshot.text[index],
    ) ||
    current.sources.length !== snapshot.sources.length ||
    current.sources.some(({ node, text }, index) => {
      const before = snapshot.sources[index];
      return node !== before?.node || text !== before.text;
    }) ||
    actual.kind !== "append" ||
    actual.continuation !== expected.continuation ||
    actual.trim !== expected.trim ||
    actual.paragraphs.length !== expected.paragraphs.length ||
    actual.paragraphs.some((text, index) => text !== expected.paragraphs[index])
  )
    return null;
  const additions: Addition[] = [];
  const capture = (node: HTMLElement, parent: Node | null): Addition => ({
    node,
    reference: node.cloneNode(true),
    parent,
    article: snapshot.article,
  });
  let inline: Addition | undefined;
  let edit: Addition["edit"];
  if (snapshot.decision.trim) {
    let tail: Text | undefined;
    const walker = document.createTreeWalker(last, 4);
    let node: Node | null;
    while ((node = walker.nextNode()))
      if (isNativeText(node) && node.textContent?.trim()) tail = node as Text;
    if (
      !tail ||
      tail.parentElement?.closest(
        "a,button,input,textarea,select,[contenteditable],script,style",
      )
    )
      return null;
    const before = tail.data;
    const trimmed = before.trimEnd();
    if (!trimmed.endsWith(snapshot.decision.trim)) return null;
    edit = {
      node: tail,
      parent: tail.parentNode,
      before,
      after: trimmed.slice(0, -snapshot.decision.trim.length),
    };
  }
  if (snapshot.decision.continuation || snapshot.decision.trim) {
    const node = document.createElement("span");
    node.textContent = snapshot.decision.continuation;
    node.dataset.reader = "completion";
    inline = capture(node, last);
    additions.push(inline);
  }
  const component = last.getAttribute("data-component");
  const blocks = snapshot.decision.paragraphs.map((text) => {
    const node = document.createElement("p");
    node.className = last.className;
    if (component !== null) node.setAttribute("data-component", component);
    node.textContent = text;
    node.dataset.reader = "completion";
    return capture(node, last.parentNode);
  });
  additions.push(...blocks);
  let committed = false;
  try {
    if (signal.aborted) return null;
    beforeWrite();
    if (inline) last.append(inline.node);
    if (signal.aborted) return null;
    if (edit) {
      if (
        edit.node.parentNode !== edit.parent ||
        !last.contains(edit.node) ||
        edit.node.data !== edit.before
      )
        return null;
      edit.node.data = edit.after;
      if (inline) inline.edit = edit;
    }
    last.after(...blocks.map(({ node }) => node));
    committed = !signal.aborted;
    return committed ? additions : null;
  } finally {
    if (!committed) undoCompletion(additions);
  }
}

function undoCompletion(additions: readonly Addition[]): void {
  for (const addition of additions)
    if (ownsAddition(addition)) {
      const { node, edit } = addition;
      node.remove();
      if (
        edit &&
        edit.node.parentNode === edit.parent &&
        addition.parent?.contains(edit.node) &&
        edit.node.data === edit.after
      )
        edit.node.data = edit.before;
    }
}

interface CompletionResult {
  status: "preserved" | "native" | "enhanced";
  reason: string;
}

export function createCompletion(document: Document) {
  let ledger:
    | { snapshot: PageSnapshot; additions: Addition[]; paragraphText: string[] }
    | undefined;
  function reset(): void {
    if (ledger) undoCompletion(ledger.additions);
    ledger = undefined;
  }
  return {
    reconcile(href: string, signal: AbortSignal): CompletionResult {
      if (signal.aborted) return { status: "preserved", reason: "cancelled" };
      let restore: ReturnType<typeof captureViewport> | undefined;
      const retainViewport = () => {
        if (restore === undefined) restore = captureViewport(document);
      };
      const resetForAudit = () => {
        if (ledger) retainViewport();
        reset();
      };
      try {
        if (
          ledger &&
          (articleAddress(href, href) !== ledger.snapshot.address ||
            ledger.snapshot.sources.some(
              ({ node, text }) =>
                !node.isConnected ||
                node.textContent !== text ||
                !node.matches(sourceSelector),
            ) ||
            ledger.snapshot.paragraphs.some(
              (node, index) =>
                !node.isConnected ||
                nativeText(node) !== ledger?.paragraphText[index],
            ) ||
            ledger.additions.some(
              (addition) =>
                !addition.node.isConnected || !ownsAddition(addition),
            ))
        )
          resetForAudit();
        let snapshot = inspectPage(document, href);
        if (
          ledger &&
          (snapshot.article !== ledger.snapshot.article ||
            snapshot.decision.kind === "append")
        ) {
          resetForAudit();
          snapshot = inspectPage(document, href);
        }
        if (snapshot.decision.kind === "preserved") {
          resetForAudit();
          return { status: "preserved", reason: snapshot.decision.reason };
        }
        if (snapshot.decision.kind === "native")
          return {
            status: ledger ? "enhanced" : "native",
            reason: snapshot.decision.reason,
          };
        const additions = applyCompletion(
          snapshot,
          document,
          href,
          signal,
          retainViewport,
        );
        if (signal.aborted) return { status: "preserved", reason: "cancelled" };
        if (!additions?.length)
          return { status: "preserved", reason: "unsafe-or-stale-commit" };
        // Record committed writes before native paragraph access can fail.
        ledger = { snapshot, additions, paragraphText: [] };
        ledger.paragraphText = snapshot.paragraphs.map(nativeText);
        if (signal.aborted) {
          reset();
          return { status: "preserved", reason: "cancelled" };
        }
        return { status: "enhanced", reason: snapshot.decision.reason };
      } catch (error) {
        resetForAudit();
        throw error;
      } finally {
        restore?.();
      }
    },
    reset,
  };
}
