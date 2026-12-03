export const articleDeliveryMatches = ["https://www.wsj.com/*"] as const;

export const articleRules = [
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
] as const;
