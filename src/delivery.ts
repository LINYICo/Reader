import { readWsjDelivery } from "./wsj.ts";
import { record } from "./model.ts";
import type { ArticleText } from "./model.ts";

export type PublisherDelivery =
  | ArticleText
  | "page-data-identity-unverified"
  | "page-data-preview-only"
  | "page-data-completeness-unknown"
  | "page-data-body-unsupported";

interface Delivery {
  texts: ArticleText[];
  reason: string;
}

const unavailable = (reason: string): Delivery => ({ texts: [], reason });

// Read only public article fields, never account state or access tokens.
export function readPageDelivery(json: unknown, href: string): Delivery {
  const page = record(record(record(json)?.props)?.pageProps);
  if (!page) return unavailable("page-data-no-article");
  const article = record(page.articleData);
  const story = record(page.story);
  if (article && story) return unavailable("page-data-identity-unverified");
  if (!article) return unavailable("page-data-no-article");
  const result = readWsjDelivery(page, href);
  if (typeof result === "string") return unavailable(result);
  return { texts: [result], reason: "page-data-body-available" };
}
