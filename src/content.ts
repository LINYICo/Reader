import { createSession } from "./session.ts";

declare const __READER_BUILD__: string;
const runtime = (globalThis as { browser?: { runtime?: { id?: string } } })
  .browser?.runtime;
const extensionId = runtime?.id;
createSession(
  window,
  __READER_BUILD__,
  undefined,
  typeof extensionId === "string"
    ? () => runtime?.id === extensionId
    : undefined,
).start();
