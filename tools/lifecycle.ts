const expected = [
  "Persisted pagehide and pageshow",
  "Retained native nodes and focus",
  "Retained control listener",
  "Stable completion after restoration",
];
const report = {
  kind: "browser-lifecycle",
  buildId: document.body.dataset.build ?? "",
  suiteId: document.body.dataset.suite ?? "",
  state: "ready",
  expected,
  cases: [] as Array<{ name: string; passed: boolean }>,
  hiddenPersisted: false,
  shownPersisted: false,
};
(globalThis as unknown as { readerLifecycle: typeof report }).readerLifecycle =
  report;

const anchor = document.querySelector("#anchor");
const control = document.querySelector<HTMLButtonElement>("#control");
const input = document.querySelector<HTMLInputElement>("#focus");
let clicks = 0;
control?.addEventListener("click", () => clicks++);
control?.click();
input?.focus();
window.addEventListener("pagehide", (event) => {
  report.hiddenPersisted = event.persisted;
});
window.addEventListener("pageshow", (event) => {
  report.shownPersisted = event.persisted;
  if (!event.persisted) {
    const navigation = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (navigation?.type === "back_forward") report.state = "failed";
    return;
  }
  control?.click();
  const results = [
    report.hiddenPersisted && event.persisted,
    !!anchor?.isConnected &&
      anchor === document.querySelector("#anchor") &&
      control === document.querySelector("#control") &&
      document.activeElement === input,
    clicks === 2,
    document.documentElement.dataset.readerStatus === "enhanced" &&
      document.querySelectorAll('[data-reader="completion"]').length === 2,
  ];
  report.cases = expected.map((name, index) => ({
    name,
    passed: results[index] === true,
  }));
  report.state = report.cases.every((result) => result.passed)
    ? "passed"
    : "failed";
});
