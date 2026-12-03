import { articleData } from "../fixtures.ts";

export function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
export async function until(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!predicate()) {
    assert(Date.now() < deadline, "Expected state not observed");
    await sleep(20);
  }
}
export const payload = (
  url = "/articles/fixture",
  body = "Opening paragraph.\nSecond paragraph.\nFinal paragraph.",
) => JSON.stringify(articleData(url, "Fixture title", body.split(/\r?\n+/u)));

export function check(
  name: string,
  run: (window: Window, load: () => Promise<void>) => Promise<void>,
  options: { observationWindow?: boolean } = {},
) {
  return { name, run, observationWindow: options.observationWindow ?? false };
}
