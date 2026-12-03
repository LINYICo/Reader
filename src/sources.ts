import { readPageDelivery } from "./delivery.ts";
import type { ArticleText } from "./model.ts";

export const sourceSelector = 'script#__NEXT_DATA__[type="application/json"]';

interface Source {
  node: HTMLScriptElement;
  text: string;
  address: string;
  candidates: ArticleText[];
  reason: string;
}

const cache = new WeakMap<HTMLScriptElement, Source>();

export function readSource(node: HTMLScriptElement, address: string): Source {
  const text = node.textContent ?? "";
  const cached = cache.get(node);
  if (cached && cached.text === text && cached.address === address)
    return cached;
  const result: Source = {
    node,
    text,
    address,
    candidates: [],
    reason: "",
  };
  if (text.length <= 1000000) {
    try {
      const json: unknown = JSON.parse(text);
      const delivery = readPageDelivery(json, address);
      result.candidates = delivery.texts;
      result.reason = delivery.reason;
    } catch {
      /* Malformed or unsupported structured input cannot certify text. */
    }
  }
  cache.set(node, result);
  return result;
}
