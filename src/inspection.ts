import {
  articleAddress,
  canAnchor,
  decide,
  matchesHeadline,
  normalize,
} from "./model.ts";
import type { ArticleText, Decision } from "./model.ts";
import { readSource, sourceSelector } from "./sources.ts";

const inspection = {
  article: "article",
  title: "h1",
  sources: sourceSelector,
  body: 'section,[itemprop="articleBody"],.body-content,[class*="FeatureContent_body__"]',
  bodyClass: /(?:^|\s)body-content(?:\s|$)|FeatureContent_body__/u,
  excluded:
    'aside,nav,footer,figure,figcaption,form,[contenteditable],[role="toolbar"]',
};
const titleBoundary = `${inspection.article},${inspection.excluded}`;
const articleExclusions = `header,${inspection.excluded}`;
const paragraphBoundary = `${inspection.article},${articleExclusions}`;
const articleOrTitle = `${inspection.article},${inspection.title}`;
const svgMetadata = "svg title,svg desc";

export function nativeText(node: Element): string {
  if (!node.childElementCount || !node.querySelector(svgMetadata))
    return node.textContent ?? "";
  const text = node.ownerDocument.createTreeWalker(node, 5, {
    acceptNode(child) {
      if (child.nodeType === 3) return 1;
      const element = child as Element;
      return element.namespaceURI === "http://www.w3.org/2000/svg" &&
        (element.localName === "title" || element.localName === "desc")
        ? 2
        : 3;
    },
  });
  let result = "";
  for (let child = text.nextNode(); child; child = text.nextNode())
    result += child.textContent ?? "";
  return result;
}

export function isNativeText(node: Node): boolean {
  return !node.parentElement?.closest(svgMetadata);
}
export const attributeScopes: Readonly<
  Record<string, "script" | "article" | "structure">
> = {
  type: "script",
  id: "script",
  contenteditable: "article",
  role: "article",
  itemprop: "article",
  class: "structure",
};

export function changesInspection(records: MutationRecord[]): boolean {
  const selector = `${articleOrTitle},${inspection.sources}`;
  const roots = new Map<Element, boolean>();
  const relevant = records.some((record) => {
    const parent =
      record.target.nodeType === 1
        ? (record.target as Element)
        : record.target.parentElement;
    if (record.type === "attributes") {
      const scope = attributeScopes[record.attributeName ?? ""];
      if (scope === "script")
        return (
          parent?.localName === "script" &&
          (parent.id === "__NEXT_DATA__" ||
            (record.attributeName === "id" &&
              record.oldValue === "__NEXT_DATA__"))
        );
      if (scope === "structure" && parent) {
        return (
          inspection.bodyClass.test(record.oldValue ?? "") !==
          inspection.bodyClass.test(parent.getAttribute("class") ?? "")
        );
      }
      if (scope === "article")
        return !!(
          parent?.closest(articleOrTitle) ||
          parent?.querySelector(articleOrTitle)
        );
      return false;
    }
    const scope = parent?.closest(selector);
    if (scope && scope.localName !== "article") return true;
    const insideArticle = !!scope && !parent?.closest(articleExclusions);
    if (insideArticle && parent?.closest("p")) return true;
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
      if (node.nodeType !== 1) continue;
      const element = node as Element;
      roots.set(element, insideArticle || roots.get(element) === true);
    }
    return false;
  });
  if (relevant) return true;
  return [...roots].some(([node, insideArticle]) => {
    for (
      let parent = node.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      const scope = roots.get(parent);
      if (scope || (scope === false && !insideArticle)) return false;
    }
    const related = insideArticle ? `${selector},p` : selector;
    return node.matches(related) || !!node.querySelector(related);
  });
}
export interface PageSnapshot {
  address: string;
  article: HTMLElement | null;
  paragraphs: HTMLParagraphElement[];
  text: string[];
  sources: Array<{
    node: HTMLScriptElement;
    text: string;
  }>;
  decision: Decision;
}

function readBody(article: HTMLElement, candidates: readonly ArticleText[]) {
  const paragraphs: HTMLParagraphElement[] = [];
  const text: string[] = [];
  let scope: Element | undefined;
  for (const node of article.querySelectorAll<HTMLParagraphElement>("p")) {
    if (node.closest(paragraphBoundary) !== article) continue;
    const raw = nativeText(node);
    if (!raw.trim()) continue;
    if (candidates.some((candidate) => canAnchor(raw, candidate))) {
      if (scope) return null;
      const body = node.closest(inspection.body);
      scope = body && article.contains(body) ? body : article;
    }
    if (scope === article || scope?.contains(node)) {
      paragraphs.push(node);
      text.push(raw);
    }
  }
  return { paragraphs, text };
}

type ArticleSnapshot = Pick<
  PageSnapshot,
  "article" | "paragraphs" | "text" | "decision"
>;

function preserve(reason: string): ArticleSnapshot {
  return {
    article: null,
    paragraphs: [],
    text: [],
    decision: { kind: "preserved", reason },
  };
}

function inspectArticle(
  document: Document,
  candidates: readonly ArticleText[],
): ArticleSnapshot {
  const articles = [
    ...document.querySelectorAll<HTMLElement>(inspection.article),
  ].filter(
    (article) =>
      !article.closest(articleExclusions) &&
      !article.parentElement?.closest(inspection.article),
  );
  const headings = [...document.querySelectorAll(inspection.title)].map(
    (node) => ({ node, scope: node.closest(titleBoundary) }),
  );
  let selected: ArticleSnapshot | undefined;
  let reason = articles.length ? "no-verified-body" : "no-native-anchor";
  for (const article of articles) {
    const inside = headings.filter((heading) => heading.scope === article);
    const choices =
      inside.length || articles.length > 1
        ? inside
        : headings.filter((heading) => !heading.scope);
    const heading = choices.length === 1 ? choices[0]?.node : undefined;
    if (!heading) continue;
    const title = normalize(nativeText(heading));
    const matches = candidates.filter((candidate) =>
      matchesHeadline(title, candidate),
    );
    if (!matches.length) continue;
    const body = readBody(article, matches);
    if (!body) return preserve("no-native-anchor");
    const decision = decide(body.text, matches, title);
    if (!body.paragraphs.length) {
      if (reason !== "conflicting-body-data") reason = decision.reason;
      continue;
    }
    if (selected) return preserve("no-native-anchor");
    selected = { article, ...body, decision };
  }
  return selected ?? preserve(reason);
}

export function inspectPage(document: Document, href: string): PageSnapshot {
  const candidates: ArticleText[] = [];
  const sources: PageSnapshot["sources"] = [];
  const address = articleAddress(href, href) ?? "";
  let deliveryReason = "";
  for (const node of document.querySelectorAll<HTMLScriptElement>(
    inspection.sources,
  )) {
    const result = readSource(node, address);
    sources.push(result);
    candidates.push(...result.candidates);
    if (result.reason) deliveryReason = result.reason;
  }
  return {
    address,
    sources,
    ...(candidates.length
      ? inspectArticle(document, candidates)
      : preserve(deliveryReason || "no-verified-body")),
  };
}
