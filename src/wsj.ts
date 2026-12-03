import { matchesArticle, normalize, record } from "./model.ts";
import type { PublisherDelivery } from "./delivery.ts";

export function readWsjDelivery(
  page: Record<string, unknown>,
  href: string,
): PublisherDelivery {
  const article = record(page.articleData);
  if (
    !article ||
    article.__typename !== "Article" ||
    !matchesArticle(article.canonicalUrl, href)
  )
    return "page-data-identity-unverified";
  if (page.isSnippetView === true || page.isPreviewArticle === true)
    return "page-data-preview-only";
  if (page.isSnippetView !== false) return "page-data-completeness-unknown";
  const headline = record(article.headline)?.text;
  const body = article.flattenedBody;
  if (
    typeof headline !== "string" ||
    !normalize(headline) ||
    !Array.isArray(body) ||
    !body.length ||
    body.length > 1000
  )
    return "page-data-body-unsupported";
  const paragraphs: string[] = [];
  let characters = 0;
  for (const item of body) {
    const block = record(item);
    if (!block) return "page-data-body-unsupported";
    if (
      (block.type === "image" && block.__typename === "ImageArticleBody") ||
      (block.type === "video" && block.__typename === "VideoArticleBody") ||
      (block.type === "audio" && block.__typename === "AudioArticleBody")
    )
      continue;
    if (
      block.type !== "paragraph" ||
      block.__typename !== "ParagraphArticleBody" ||
      !Array.isArray(block.content) ||
      !block.content.length ||
      block.content.length > 256
    )
      return "page-data-body-unsupported";
    let paragraph = "";
    for (const value of block.content) {
      const text = record(value)?.text;
      if (typeof text !== "string") return "page-data-body-unsupported";
      characters += text.length;
      if (characters > 1000000) return "page-data-body-unsupported";
      paragraph += text;
    }
    const text = normalize(paragraph);
    if (!text) return "page-data-body-unsupported";
    paragraphs.push(text);
  }
  return paragraphs.length
    ? { headline: normalize(headline), paragraphs }
    : "page-data-body-unsupported";
}
