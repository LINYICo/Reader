const wsjHost = "cn.wsj.com";

export const wsjMatch = `https://${wsjHost}/*` as const;
export const siteMatches = [wsjMatch] as const;

export interface SitePolicy {
  isArticleCandidate(url: URL): boolean;
  observeOutsideArticle: boolean;
}

const isArticleCandidate = (url: URL): boolean =>
  url.pathname.startsWith("/articles/");

const fixture: SitePolicy = {
  isArticleCandidate,
  observeOutsideArticle: false,
};

const wsj: SitePolicy = {
  isArticleCandidate,
  observeOutsideArticle: true,
};

export function sitePolicy(url: URL): SitePolicy | undefined {
  if (!["https:", "http:"].includes(url.protocol)) return undefined;
  if (url.hostname === wsjHost) return wsj;
  if (["127.0.0.1", "localhost"].includes(url.hostname)) return fixture;
  return undefined;
}
