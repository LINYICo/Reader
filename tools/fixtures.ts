export function articleData(
  url: string,
  headline: string,
  paragraphs: readonly string[],
) {
  return {
    props: {
      pageProps: {
        isSnippetView: false,
        articleData: {
          __typename: "Article",
          canonicalUrl: url,
          headline: { text: headline },
          flattenedBody: paragraphs.map((text) => ({
            __typename: "ParagraphArticleBody",
            type: "paragraph",
            content: [{ text }],
          })),
        },
      },
    },
  };
}
