import assert from "node:assert/strict";
import { test } from "bun:test";
import * as fs from "node:fs/promises";

test("delivery policy scopes document and native-client referral headers to WSJ", async () => {
  const manifest = JSON.parse(
    await fs.readFile("extension/manifest.json", "utf8"),
  ) as {
    permissions?: string[];
    host_permissions: string[];
    content_scripts: Array<{
      matches: string[];
      js?: string[];
      css?: string[];
    }>;
    declarative_net_request?: {
      rule_resources: Array<{ id: string; enabled: boolean; path: string }>;
    };
  };
  assert.deepEqual(manifest.permissions, [
    "declarativeNetRequestWithHostAccess",
  ]);
  assert.deepEqual(manifest.host_permissions, [
    "https://cn.wsj.com/*",
    "https://www.wsj.com/*",
  ]);
  assert.deepEqual(
    manifest.content_scripts
      .filter(({ js }) => js)
      .flatMap(({ matches }) => matches),
    ["https://cn.wsj.com/*"],
  );
  assert.deepEqual(
    manifest.content_scripts
      .filter(({ css }) => css)
      .map(({ matches, css }) => ({
        matches,
        css,
      })),
    [{ matches: ["https://cn.wsj.com/*"], css: ["wsj.css"] }],
  );
  const resources = manifest.declarative_net_request?.rule_resources;
  assert.deepEqual(resources, [
    { id: "article_delivery", enabled: true, path: "rules/article.json" },
  ]);
  const resource = resources?.[0];
  assert.ok(resource);
  const rules: unknown = JSON.parse(
    await fs.readFile("extension/" + resource.path, "utf8"),
  );
  assert.deepEqual(rules, [
    {
      id: 1,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          {
            header: "Referer",
            operation: "set",
            value: "https://www.drudgereport.com/",
          },
        ],
      },
      condition: {
        urlFilter: "|https://cn.wsj.com/articles/",
        isUrlFilterCaseSensitive: true,
        resourceTypes: ["main_frame"],
      },
    },
    {
      id: 2,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          {
            header: "x-original-referrer",
            operation: "set",
            value: "https://www.drudgereport.com/",
          },
        ],
      },
      condition: {
        urlFilter: "|https://www.wsj.com/client?legacy=false|",
        isUrlFilterCaseSensitive: true,
        initiatorDomains: ["cn.wsj.com"],
        requestMethods: ["get"],
        resourceTypes: ["xmlhttprequest"],
      },
    },
  ]);
});
