import { articleData } from "./fixtures.ts";
import { createCompletion } from "../src/page.ts";

const report = {
  kind: "browser-module-performance",
  buildId: document.body.dataset.build ?? "",
  state: "running",
  error: "",
  cases: [] as Array<{
    name: string;
    paragraphs: number;
    iterations: number;
    samplesMs: number[];
    medianMs: number;
  }>,
};
(
  globalThis as unknown as { readerPerformance: typeof report }
).readerPerformance = report;

function measure(
  name: string,
  paragraphs: number,
  run: () => void,
  iterations = 20,
): void {
  for (let index = 0; index < 3; index++) run();
  const samplesMs: number[] = [];
  for (let round = 0; round < 7; round++) {
    const start = performance.now();
    for (let iteration = 0; iteration < iterations; iteration++) run();
    samplesMs.push(performance.now() - start);
  }
  const ordered = [...samplesMs].sort((a, b) => a - b);
  report.cases.push({
    name,
    paragraphs,
    iterations,
    samplesMs,
    medianMs: ordered[3] ?? 0,
  });
}

function measureCompletion(): void {
  const frame = document.createElement("iframe");
  frame.style.width = "640px";
  frame.style.height = "420px";
  document.body.append(frame);
  try {
    const view = frame.contentWindow;
    if (!view) throw new Error("Missing completion benchmark window");
    const doc = view.document;
    const heading = doc.createElement("h1");
    heading.textContent = "Completion fixture";
    const article = doc.createElement("article");
    const text = Array.from(
      { length: 300 },
      (_, index) => `Synthetic delivered paragraph ${index}.`,
    );
    for (const value of text.slice(0, 2)) {
      const paragraph = doc.createElement("p");
      paragraph.textContent = value;
      article.append(paragraph);
    }
    const reading = doc.createElement("p");
    reading.textContent = "Original text below the article";
    reading.style.minHeight = "1200px";
    doc.documentElement.style.setProperty("overflow-anchor", "none");
    doc.body.append(heading, article, reading);
    const href = new URL("/articles/benchmark", location.href).href;
    const source = doc.createElement("script");
    source.id = "__NEXT_DATA__";
    source.type = "application/json";
    source.textContent = JSON.stringify(
      articleData(href, heading.textContent, text),
    );
    doc.head.append(source);
    const completion = createCompletion(doc);
    const signal = new AbortController().signal;
    measure("preview-to-completion-and-reset", text.length, () => {
      view.scrollTo(
        0,
        Math.round(reading.getBoundingClientRect().top + view.scrollY) + 36,
      );
      const before = reading.getBoundingClientRect().top;
      if (view.scrollY <= 0 || before >= 0)
        throw new Error("Missing nonzero reading position");
      const result = completion.reconcile(href, signal);
      if (
        result.status !== "enhanced" ||
        article.childElementCount !== text.length
      )
        throw new Error(
          `Unexpected completion result: ${result.status}/${result.reason}`,
        );
      const drift = reading.getBoundingClientRect().top - before;
      if (reading.parentElement !== doc.body || Math.abs(drift) >= 2)
        throw new Error(`Unexpected reading position drift: ${drift} px`);
      completion.reset();
      if (article.childElementCount !== 2)
        throw new Error("Completion benchmark did not restore the preview");
    });
  } finally {
    frame.remove();
  }
}

try {
  const href = new URL("/articles/performance", location.href).href;
  for (const mode of ["preview", "verified"]) {
    const doc = document.implementation.createHTMLDocument(
      "Performance fixture",
    );
    const title = doc.createElement("h1");
    title.textContent = "Performance fixture";
    const article = doc.createElement("article");
    const text = Array.from(
      { length: 1000 },
      (_, index) =>
        `Synthetic paragraph ${index} with an unambiguous native text prefix.`,
    );
    for (const value of text) {
      const paragraph = doc.createElement("p");
      paragraph.textContent = value;
      article.append(paragraph);
    }
    doc.body.append(title, article);
    const source = doc.createElement("script");
    source.id = "__NEXT_DATA__";
    source.type = "application/json";
    const data = articleData(href, title.textContent ?? "", text);
    data.props.pageProps.isSnippetView = mode === "preview";
    source.textContent = JSON.stringify(data);
    doc.head.append(source);
    const completion = createCompletion(doc);
    const signal = new AbortController().signal;
    const reconcile = () => {
      const result = completion.reconcile(href, signal);
      if (result.status !== (mode === "preview" ? "preserved" : "native"))
        throw new Error("Unexpected benchmark result");
    };
    measure(mode, text.length, reconcile);
    completion.reset();
  }
  measureCompletion();
  report.state = "passed";
} catch (error) {
  report.state = "failed";
  report.error = error instanceof Error ? error.message : String(error);
}
document
  .querySelector("#status")
  ?.replaceChildren(document.createTextNode(report.state));
