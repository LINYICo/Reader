import { articleAddress } from "./model.ts";
import { createCompletion } from "./page.ts";
import { observeDocument } from "./observation.ts";
import { sitePolicy } from "./sites.ts";

interface BrowserWindow extends Window {
  AbortController: typeof AbortController;
}
interface SessionOptions {
  observationMs: number;
  debounceMs: number;
}

export function createSession(
  window: Window,
  buildId: string,
  options: SessionOptions = { observationMs: 30000, debounceMs: 80 },
  isContextValid?: () => boolean,
) {
  const browserWindow = window as BrowserWindow;
  const document = window.document;
  const policy = sitePolicy(new URL(window.location.href));
  const observeOutsideArticle = policy?.observeOutsideArticle ?? false;
  const completion = createCompletion(document);
  let address = "";
  let controller = new browserWindow.AbortController();
  let observation: ReturnType<typeof observeDocument> | undefined;
  let debounce: number | undefined;
  let deadline: number | undefined;
  let contextWatch: number | undefined;
  let keepArticleContext = false;
  let wsjScrollActive = false;
  let disposed = false;
  let started = false;
  function status(value: string, reason: string): void {
    const data = document.documentElement.dataset;
    if (data.readerStatus !== value) data.readerStatus = value;
    if (data.readerReason !== reason) data.readerReason = reason;
    if (data.readerBuild !== buildId) data.readerBuild = buildId;
  }
  function audit(): string | undefined {
    const { signal } = controller;
    if (disposed || signal.aborted || !checkContext()) return;
    try {
      const result = completion.reconcile(window.location.href, signal);
      if (signal.aborted) return;
      status(result.status, result.reason);
      return result.status;
    } catch (error) {
      if (signal.aborted) return;
      status("error", "processing-error");
      console.error("[Reader] Page processing failed", error);
      return undefined;
    }
  }
  function pause(): void {
    controller.abort();
    keepArticleContext = false;
    observation?.stop();
    observation = undefined;
    clearPendingAudit();
    window.clearTimeout(deadline);
    window.clearInterval(contextWatch);
    deadline = undefined;
    contextWatch = undefined;
  }
  function updateContextWatch(): void {
    if (isContextValid && (keepArticleContext || wsjScrollActive)) {
      contextWatch ??= window.setInterval(checkContext, 1000);
    } else if (contextWatch !== undefined) {
      window.clearInterval(contextWatch);
      contextWatch = undefined;
    }
  }
  function scrollChanged(active: boolean): void {
    wsjScrollActive = active;
    if (!active || checkContext()) updateContextWatch();
  }
  function clearPendingAudit(): void {
    window.clearTimeout(debounce);
    debounce = undefined;
  }
  function runPendingAudit(): void {
    clearPendingAudit();
    audit();
  }
  function scheduleAudit(): void {
    if (
      disposed ||
      controller.signal.aborted ||
      debounce !== undefined ||
      !checkContext()
    ) return;
    debounce = window.setTimeout(runPendingAudit, options.debounceMs);
  }
  function enter(force = false): void {
    const next =
      articleAddress(window.location.href, window.location.href) ?? "";
    if (disposed || !checkContext() || (!force && next === address)) return;
    pause();
    if (next !== address) completion.reset();
    address = next;
    controller = new browserWindow.AbortController();
    if (!policy?.isArticleCandidate(new URL(window.location.href))) {
      if (policy && observeOutsideArticle)
        observation = observeDocument(document, undefined, {
          wsjScrollChanged: scrollChanged,
        });
      status("ignored", "outside-article-route");
      return;
    }
    keepArticleContext = true;
    updateContextWatch();
    observation = observeDocument(document, scheduleAudit, {
      wsjScrollChanged: scrollChanged,
    });
    deadline = window.setTimeout(() => {
      if (observeOutsideArticle) observation?.stopArticle();
      else {
        observation?.stop();
        observation = undefined;
      }
      clearPendingAudit();
      deadline = undefined;
      const result = audit();
      if (result === "native" || result === "preserved") {
        keepArticleContext = false;
        updateContextWatch();
      }
    }, options.observationMs);
    audit();
  }
  const navigate = () => enter();
  const hide = (event: PageTransitionEvent) => {
    if (event.persisted) pause();
    else dispose();
  };
  const show = (event: PageTransitionEvent) => {
    if (event.persisted) enter(true);
  };
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    pause();
    completion.reset();
    browserWindow.navigation?.removeEventListener(
      "currententrychange",
      navigate,
    );
    window.removeEventListener("popstate", navigate);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("pageshow", show);
  }
  function checkContext(): boolean {
    try {
      if (!isContextValid || isContextValid()) return true;
    } catch {
      /* Invalidated extension APIs can throw while reading runtime identity. */
    }
    dispose();
    status("preserved", "extension-context-invalidated");
    return false;
  }
  return {
    start(): void {
      if (started || disposed) return;
      started = true;
      if (!checkContext()) return;
      if (!browserWindow.navigation) {
        status("unsupported", "navigation-api-unavailable");
        return;
      }
      browserWindow.navigation.addEventListener("currententrychange", navigate);
      window.addEventListener("popstate", navigate);
      window.addEventListener("pagehide", hide);
      window.addEventListener("pageshow", show);
      enter(true);
    },
    dispose,
  };
}
