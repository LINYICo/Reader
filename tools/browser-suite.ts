import { assert } from "./browser-cases/fixture.ts";
import type { check } from "./browser-cases/fixture.ts";
import { completionScenarios } from "./browser-cases/completion.ts";
import { observationScenarios } from "./browser-cases/observation.ts";
import { presentationScenarios } from "./browser-cases/presentation.ts";
import {
  contextInvalidation,
  navigation,
  observationDeadline,
} from "./browser-cases/session.ts";

const report = {
  kind: "browser-engine",
  buildId: document.body.dataset.build ?? "",
  suiteId: document.body.dataset.suite ?? "",
  state: "running",
  elapsedMs: 0,
  expected: [] as string[],
  faults: [] as string[],
  cases: [] as Array<{ name: string; passed: boolean; error?: string }>,
};
(globalThis as unknown as { readerChecks: typeof report }).readerChecks =
  report;
function fault(message: string): void {
  report.faults.push(message);
  report.state = "failed";
}
window.addEventListener("error", (event) => fault(event.message));
addEventListener("unhandledrejection", () =>
  fault("Unhandled suite rejection"),
);
async function execute({ name, run }: ReturnType<typeof check>): Promise<void> {
  const frame = document.createElement("iframe");
  frame.title = name;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = async () => {
      await new Promise<void>((resolve) => {
        frame.onload = () => resolve();
        frame.src = "/articles/fixture";
        document.querySelector("#frames")?.append(frame);
      });
      const window = frame.contentWindow;
      assert(window, "Missing fixture window");
      const faults: string[] = [];
      window.addEventListener("error", (event) => faults.push(event.message));
      window.addEventListener("unhandledrejection", () =>
        faults.push("Unhandled fixture rejection"),
      );
      const load = () =>
        new Promise<void>((resolve, reject) => {
          const script = window.document.createElement("script");
          script.src = "/content.js";
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("Runtime failed to load"));
          window.document.head.append(script);
        });
      await run(window, load);
      assert(faults.length === 0, faults.join("; "));
      assert(
        window.document.documentElement.dataset.readerBuild === report.buildId,
        "Wrong runtime build",
      );
    };
    await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Scenario exceeded 35 seconds")),
          35000,
        );
      }),
    ]);
    report.cases.push({ name, passed: true });
  } catch (error) {
    report.cases.push({
      name,
      passed: false,
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    clearTimeout(timer);
    frame.remove();
    const item = document.createElement("li");
    item.textContent = `${name}: ${report.cases.at(-1)?.passed ? "passed" : "failed"}`;
    document.querySelector("#results")?.append(item);
  }
}
async function run(): Promise<void> {
  const parallel = [
    contextInvalidation,
    ...observationScenarios,
    ...completionScenarios,
    ...presentationScenarios,
    observationDeadline,
  ];
  const scenarios = [...parallel, navigation];
  report.expected = scenarios.map(({ name }) => name);
  assert(
    new Set(report.expected).size === scenarios.length,
    "Duplicate scenarios",
  );
  const scheduled = [
    ...parallel.filter((scenario) => scenario.observationWindow),
    ...parallel.filter((scenario) => !scenario.observationWindow),
  ];
  for (let offset = 0; offset < scheduled.length; offset += 2)
    await Promise.all(scheduled.slice(offset, offset + 2).map(execute));
  await execute(navigation);
  report.state =
    report.expected.length > 0 &&
    report.cases.length === report.expected.length &&
    new Set(report.cases.map(({ name }) => name)).size ===
      report.expected.length &&
    report.expected.every((name) =>
      report.cases.some((item) => item.name === name),
    ) &&
    report.cases.every((item) => item.passed) &&
    !report.faults.length
      ? "passed"
      : "failed";
  const status = document.querySelector("#status");
  report.elapsedMs = performance.now();
  if (status)
    status.textContent = `${report.state}: ${report.cases.length} scenarios`;
}
void run().catch((error: unknown) =>
  fault(error instanceof Error ? error.message : String(error)),
);
