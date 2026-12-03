export interface ArticleText {
  paragraphs: readonly string[];
  headline: string;
  alternateHeadline?: string;
}

export function normalize(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\s{2,}|[^\S ]/gu, " ")
    .trim();
}

export function articleAddress(value: string, base: string): string | null {
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol)
      ? url.origin + url.pathname
      : null;
  } catch {
    return null;
  }
}

export function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function prefix(normalized: string): { text: string; trim: string } {
  const trim = normalized.match(/(?:…{1,2}|\.{3})$/u)?.[0] ?? "";
  return {
    text: trim ? normalized.slice(0, -trim.length).trimEnd() : normalized,
    trim,
  };
}

export function canAnchor(text: string, candidate: ArticleText): boolean {
  const first = candidate.paragraphs[0];
  if (!first) return false;
  const normalized = normalize(text);
  if (normalized === first) return true;
  if (normalized.length < 32 || !first.startsWith(normalized.slice(0, 32)))
    return false;
  const start = prefix(normalized);
  return start.text.length >= 32 && first.startsWith(start.text);
}

export type Decision =
  | { kind: "preserved"; reason: string }
  | { kind: "native"; reason: string }
  | {
      kind: "append";
      paragraphs: readonly string[];
      continuation: string;
      trim: string;
      reason: string;
    };

export function matchesHeadline(
  headline: string,
  candidate: ArticleText,
): boolean {
  return (
    headline.length > 0 &&
    (headline === candidate.headline ||
      headline === candidate.alternateHeadline)
  );
}

export function decide(
  existing: readonly string[],
  candidates: readonly ArticleText[],
  title: string,
): Decision {
  const headline = normalize(title);
  let candidate: ArticleText | undefined;
  for (const next of candidates) {
    if (!matchesHeadline(headline, next)) continue;
    if (
      candidate &&
      (candidate.paragraphs.length !== next.paragraphs.length ||
        candidate.paragraphs.some(
          (text, index) => text !== next.paragraphs[index],
        ))
    )
      return { kind: "preserved", reason: "conflicting-body-data" };
    candidate = next;
  }
  if (!candidate) return { kind: "preserved", reason: "no-verified-body" };
  if (!existing.length)
    return { kind: "preserved", reason: "no-native-anchor" };
  const native = existing.map(normalize);
  let expected: string | undefined;
  let visible: string;
  let rest: readonly string[];
  if (candidate.paragraphs.length === 1) {
    expected = candidate.paragraphs[0];
    visible = native.join(" ");
    rest = [];
  } else {
    if (
      native.length > candidate.paragraphs.length ||
      native
        .slice(0, -1)
        .some((text, index) => text !== candidate.paragraphs[index])
    )
      return { kind: "preserved", reason: "native-text-does-not-match" };
    expected = candidate.paragraphs[native.length - 1];
    visible = native.at(-1) ?? "";
    rest = candidate.paragraphs.slice(native.length);
  }
  if (!expected)
    return { kind: "preserved", reason: "native-text-does-not-match" };
  if (visible === expected)
    return rest.length
      ? {
          kind: "append",
          paragraphs: rest,
          continuation: "",
          trim: "",
          reason: "verified-paragraph-prefix",
        }
      : { kind: "native", reason: "delivered-text-already-present" };
  const partial = prefix(normalize(visible));
  const evidenceLength =
    candidate.paragraphs.length === 1
      ? partial.text.length
      : native.slice(0, -1).join(" ").length + partial.text.length;
  if (evidenceLength < 32 || !expected.startsWith(partial.text))
    return { kind: "preserved", reason: "native-text-does-not-match" };
  return {
    kind: "append",
    paragraphs: rest,
    continuation: expected.slice(partial.text.length),
    trim: partial.trim,
    reason: "verified-text-prefix",
  };
}

export function matchesArticle(value: unknown, href: string): boolean {
  const address = articleAddress(href, href);
  return (
    typeof value === "string" &&
    address !== null &&
    articleAddress(value, href) === address
  );
}
