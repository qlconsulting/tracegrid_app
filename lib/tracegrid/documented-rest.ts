import type { ApiBinding, JsonObject } from './runtime/contracts';
/** Reviewed operations from docs/agents/direct-api-instructions.md. Paths and argument names come from that file. */
export type DocumentedRestTool = { remoteName: string; title: string; inputSchema: JsonObject; effect: 'read' | 'write' | 'unknown'; approvedForHarmlessTest: boolean; api: ApiBinding };
const TOOLS: Record<string, DocumentedRestTool[]> = {
  "tavily-api": [
    {
      "remoteName": "get-usage",
      "title": "Tavily credit totals for the current period",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/usage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-search",
      "title": "Search",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "query": {
            "type": "string",
            "minLength": 1,
            "maxLength": 400
          },
          "search_depth": {
            "type": "string",
            "enum": [
              "advanced",
              "basic",
              "fast",
              "ultra-fast"
            ]
          },
          "topic": {
            "type": "string",
            "enum": [
              "general",
              "news",
              "finance"
            ]
          },
          "time_range": {
            "type": "string",
            "enum": [
              "day",
              "week",
              "month",
              "year",
              "d",
              "w",
              "m",
              "y"
            ]
          }
        },
        "required": [
          "query"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-extract",
      "title": "Extract",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "urls": {
            "type": "array",
            "minItems": 1,
            "maxItems": 20,
            "items": {
              "type": "string",
              "maxLength": 2000
            }
          },
          "extract_depth": {
            "type": "string",
            "enum": [
              "basic",
              "advanced"
            ]
          }
        },
        "required": [
          "urls"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/extract",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-map",
      "title": "Map a site before crawl",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          }
        },
        "required": [
          "url"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/map",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-crawl",
      "title": "Crawl",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          },
          "extract_depth": {
            "type": "string",
            "enum": [
              "basic",
              "advanced"
            ]
          },
          "format": {
            "type": "string",
            "enum": [
              "markdown",
              "text"
            ]
          }
        },
        "required": [
          "url"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/crawl",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-research",
      "title": "Research",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "input": {
            "type": "string",
            "minLength": 1,
            "maxLength": 4000
          },
          "model": {
            "type": "string",
            "enum": [
              "mini",
              "pro",
              "auto"
            ]
          }
        },
        "required": [
          "input"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/research",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-research-request-id",
      "title": "Read a research task",
      "inputSchema": {
        "type": "object",
        "properties": {
          "request_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "request_id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/research/{request_id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "request_id"
        ]
      }
    },
    {
      "remoteName": "post-feedback",
      "title": "Send feedback",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/feedback",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-logs",
      "title": "Per-request logs",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/logs",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-org-usage",
      "title": "Organization usage",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "organization_name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "organization_name"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/org-usage",
        "queryKeys": [],
        "sendJsonBody": true
      }
    }
  ],
  "parallel-api": [
    {
      "remoteName": "post-v1-search",
      "title": "Search",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "search_queries": {
            "type": "array",
            "minItems": 1,
            "maxItems": 5,
            "items": {
              "type": "string",
              "minLength": 1,
              "maxLength": 200
            }
          },
          "objective": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          },
          "mode": {
            "type": "string",
            "enum": [
              "turbo",
              "fast",
              "basic",
              "advanced"
            ]
          }
        },
        "required": [
          "search_queries"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-extract",
      "title": "Extract pages",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "urls": {
            "type": "array",
            "minItems": 1,
            "maxItems": 20,
            "items": {
              "type": "string",
              "maxLength": 2000
            }
          }
        },
        "required": [
          "urls"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/extract",
        "queryKeys": [],
        "sendJsonBody": true
      }
    }
  ],
  "off-nadir-delta-api": [
    {
      "remoteName": "get-api-v1-version",
      "title": "/api/v1/version",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/api/v1/version",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-signals",
      "title": "/api/v1/signals",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/signals",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-signals-id",
      "title": "/api/v1/signals/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/signals/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-developments",
      "title": "/api/v1/developments",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/developments",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-events-eventId-thread",
      "title": "/api/v1/events/{eventId}/thread",
      "inputSchema": {
        "type": "object",
        "properties": {
          "eventId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "eventId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/events/{eventId}/thread",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "eventId"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-events-eventId-related",
      "title": "/api/v1/events/{eventId}/related",
      "inputSchema": {
        "type": "object",
        "properties": {
          "eventId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "eventId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/events/{eventId}/related",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "eventId"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-thermal-anomalies",
      "title": ", , , , and",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/thermal-anomalies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-nightlight-anomalies",
      "title": ", , , , and",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/nightlight-anomalies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-so2-anomalies",
      "title": ", , , , and",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/so2-anomalies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-quake-exposures",
      "title": ", , , , and",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/quake-exposures",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-cyclone-exposures",
      "title": ", , , , and",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/cyclone-exposures",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-transit-anomalies",
      "title": "/api/v1/transit-anomalies",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/transit-anomalies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-imagery",
      "title": "/api/v1/imagery",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/imagery",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-collection-plan",
      "title": "/api/v1/collection/plan",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/collection/plan",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-collection-priority",
      "title": "/api/v1/collection/priority",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/collection/priority",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-collection-observability",
      "title": "/api/v1/collection/observability",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/collection/observability",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-passes",
      "title": "/api/v1/passes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/passes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-elevation",
      "title": "/api/v1/elevation",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/elevation",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-api-v1-elevation",
      "title": "/api/v1/elevation",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/elevation",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-terrain",
      "title": "/api/v1/terrain",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/terrain",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-api-v1-index-series",
      "title": "/api/v1/index-series",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/index-series",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-v1-ships",
      "title": "/api/v1/ships",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/ships",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-brief",
      "title": "/api/v1/brief",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/brief",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-api-v1-assess",
      "title": "/api/v1/assess",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/assess",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-v1-analyst",
      "title": "/api/v1/analyst",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/analyst",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-analyst-jobId",
      "title": "/api/v1/analyst/{jobId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "jobId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "jobId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/analyst/{jobId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "jobId"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-entities",
      "title": "/api/v1/entities",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/entities",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-entities-entityId",
      "title": "/api/v1/entities/{entityId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "entityId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "entityId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/entities/{entityId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "entityId"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-standing-orders",
      "title": "/api/v1/standing-orders",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/standing-orders",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-watches",
      "title": "/api/v1/watches",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/watches",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-watches-watchId",
      "title": "/api/v1/watches/{watchId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "watchId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "watchId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/watches/{watchId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "watchId"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-notifications",
      "title": "/api/v1/notifications",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/notifications",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-layer-sets-layerSetId",
      "title": "/api/v1/layer-sets/{layerSetId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "layerSetId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "layerSetId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/layer-sets/{layerSetId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "layerSetId"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-uploads",
      "title": "/api/v1/uploads",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/uploads",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-usage",
      "title": "/api/v1/usage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/usage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-status",
      "title": "/api/v1/status",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/status",
        "queryKeys": [],
        "sendJsonBody": false
      }
    }
  ],
  "tubeonai-api": [
    {
      "remoteName": "get-api-developer-v1-usage",
      "title": "Usage stats",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/api/developer/v1/usage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-developer-v1-usage-credits",
      "title": "Credit balance",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/developer/v1/usage/credits",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-developer-v1-summaries",
      "title": "List summaries",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/developer/v1/summaries",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-developer-v1-summaries-id",
      "title": "Check one summary",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/developer/v1/summaries/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "post-api-developer-v1-summaries",
      "title": "Create a summary",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          },
          "type": {
            "type": "string",
            "enum": [
              "youtube",
              "article",
              "document",
              "rumble"
            ]
          }
        },
        "required": [
          "url"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/developer/v1/summaries",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-developer-v1-repurpose",
      "title": "Repurpose an existing summary",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "summary_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "format": {
            "type": "string",
            "enum": [
              "linkedin",
              "twitter",
              "blog",
              "email",
              "bullet_points",
              "custom"
            ]
          }
        },
        "required": [
          "summary_id"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/developer/v1/repurpose",
        "queryKeys": [],
        "sendJsonBody": true
      }
    }
  ],
  "pearch-api": [
    {
      "remoteName": "get-v1-api-keys-capabilities",
      "title": "/v1/api_keys/capabilities",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/v1/api_keys/capabilities",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-v2-search",
      "title": "/v2/search",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v2/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v2-search-count",
      "title": "/v2/search/count",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v2/search/count",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v2-search-company-leads",
      "title": "/v2/search_company_leads",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v2/search_company_leads",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v2-search-feedback",
      "title": "/v2/search/feedback",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v2/search/feedback",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v2-search-feedback",
      "title": "/v2/search/feedback",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v2/search/feedback",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "delete-v2-search-feedback",
      "title": "/v2/search/feedback",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "write",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "DELETE",
        "path": "/v2/search/feedback",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v1-profile",
      "title": "/v1/profile",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/profile",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-v1-profile-batch",
      "title": "/v1/profile/batch",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/profile/batch",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v2-company",
      "title": "/v2/company",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v2/company",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-v1-find-matching-jobs",
      "title": "/v1/find_matching_jobs",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/find_matching_jobs",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v1-list-jobs",
      "title": "/v1/list_jobs",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/list_jobs",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-api-call-history",
      "title": "/v1/api_call_history",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/api_call_history",
        "queryKeys": [],
        "sendJsonBody": false
      }
    }
  ],
  "newsapi-ai": [
    {
      "remoteName": "get-api-v1-article-getArticles",
      "title": "/api/v1/article/getArticles",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/article/getArticles",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-article-getArticlesForTopicPage",
      "title": "/api/v1/article/getArticlesForTopicPage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/article/getArticlesForTopicPage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-article-getArticle",
      "title": "/api/v1/article/getArticle",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/article/getArticle",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-minuteStreamArticles",
      "title": "/api/v1/minuteStreamArticles",
      "inputSchema": {
        "type": "object",
        "properties": {
          "recentActivityArticlesMaxArticleCount": {
            "type": "integer",
            "minimum": 1,
            "maximum": 2000
          },
          "recentActivityArticlesNewsUpdatesAfterUri": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "recentActivityArticlesBlogUpdatesAfterUri": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "recentActivityArticlesPrUpdatesAfterUri": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/minuteStreamArticles",
        "queryKeys": [
          "recentActivityArticlesMaxArticleCount",
          "recentActivityArticlesNewsUpdatesAfterUri",
          "recentActivityArticlesBlogUpdatesAfterUri",
          "recentActivityArticlesPrUpdatesAfterUri"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-articleMapper",
      "title": "/api/v1/articleMapper",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/articleMapper",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-event-getEvents",
      "title": "/api/v1/event/getEvents",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/event/getEvents",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-event-getEventsForTopicPage",
      "title": "/api/v1/event/getEventsForTopicPage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/event/getEventsForTopicPage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-event-getEvent",
      "title": "/api/v1/event/getEvent",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/event/getEvent",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-minuteStreamEvents",
      "title": "/api/v1/minuteStreamEvents",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/minuteStreamEvents",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-event-getBreakingEvents",
      "title": "/api/v1/event/getBreakingEvents",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/event/getBreakingEvents",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-suggestConceptsFast",
      "title": "/api/v1/suggestConceptsFast",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/suggestConceptsFast",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-suggestCategoriesFast",
      "title": "/api/v1/suggestCategoriesFast",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/suggestCategoriesFast",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-suggestSourcesFast",
      "title": "/api/v1/suggestSourcesFast",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/suggestSourcesFast",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-suggestAuthorsFast",
      "title": "/api/v1/suggestAuthorsFast",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/suggestAuthorsFast",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-suggestLocationsFast",
      "title": "/api/v1/suggestLocationsFast",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/suggestLocationsFast",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-getEventForText",
      "title": "/api/v1/getEventForText",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/getEventForText",
        "queryKeys": [],
        "sendJsonBody": false
      }
    }
  ],
  "newsapi-ai-analytics": [
    {
      "remoteName": "get-api-v1-annotate",
      "title": "/annotate",
      "inputSchema": {
        "type": "object",
        "properties": {
          "text": {
            "type": "string",
            "minLength": 1,
            "maxLength": 8000
          }
        },
        "required": [
          "text"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/annotate",
        "queryKeys": [
          "text"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-categorize",
      "title": "/categorize",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/categorize",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-semanticSimilarity",
      "title": "/semanticSimilarity",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/semanticSimilarity",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-sentiment",
      "title": "/sentiment",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/sentiment",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-sentimentRNN",
      "title": "/sentimentRNN",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/sentimentRNN",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-extractArticleInfo",
      "title": "/extractArticleInfo",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/extractArticleInfo",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-detectLanguage",
      "title": "/detectLanguage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/detectLanguage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    }
  ],
  "exa-api": [
    {
      "remoteName": "post-search",
      "title": "/search",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-contents",
      "title": "/contents",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/contents",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-answer",
      "title": "/answer",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/answer",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-monitors",
      "title": "/monitors",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/monitors",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-monitors-id",
      "title": "/monitors/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/monitors/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-monitors-id-runs",
      "title": "/monitors/{id}/runs",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/monitors/{id}/runs",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-monitors-id-runs-runId",
      "title": "/monitors/{id}/runs/{runId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "runId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id",
          "runId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/monitors/{id}/runs/{runId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id",
          "runId"
        ]
      }
    },
    {
      "remoteName": "get-agent-runs",
      "title": "/agent/runs",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/agent/runs",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-agent-runs-id",
      "title": "/agent/runs/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/agent/runs/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-agent-runs-id-events",
      "title": "/agent/runs/{id}/events",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/agent/runs/{id}/events",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-batches",
      "title": "/batches",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/batches",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-batches-id",
      "title": "/batches/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/batches/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v0-teams-me",
      "title": "/v0/teams/me",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/teams/me",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v0-websets",
      "title": "/v0/websets",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/websets",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v0-websets-id",
      "title": "/v0/websets/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/websets/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v0-websets-webset-searches-id",
      "title": "/v0/websets/{webset}/searches/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "webset": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "webset",
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/websets/{webset}/searches/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "webset",
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v0-websets-webset-enrichments-id",
      "title": "/v0/websets/{webset}/enrichments/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "webset": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "webset",
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/websets/{webset}/enrichments/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "webset",
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v0-websets-webset-items-id",
      "title": "/v0/websets/{webset}/items/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "webset": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "webset",
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/websets/{webset}/items/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "webset",
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v0-websets-webset-items",
      "title": "/v0/websets/{webset}/items",
      "inputSchema": {
        "type": "object",
        "properties": {
          "webset": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "webset"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/websets/{webset}/items",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "webset"
        ]
      }
    },
    {
      "remoteName": "get-v0-monitors",
      "title": "/v0/monitors",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/monitors",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v0-monitors-id",
      "title": "/v0/monitors/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/monitors/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v0-monitors-monitor-runs",
      "title": "/v0/monitors/{monitor}/runs",
      "inputSchema": {
        "type": "object",
        "properties": {
          "monitor": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "monitor"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/monitors/{monitor}/runs",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "monitor"
        ]
      }
    },
    {
      "remoteName": "get-v0-monitors-monitor-runs-id",
      "title": "/v0/monitors/{monitor}/runs/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "monitor": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "monitor",
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/monitors/{monitor}/runs/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "monitor",
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v0-events",
      "title": "/v0/events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v0-events-id",
      "title": "/v0/events/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v0/events/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    }
  ],
  "equibles-api": [
    {
      "remoteName": "get-v1-stocks-ticker-analyst-estimates",
      "title": "/v1/stocks/{ticker}/analyst-estimates",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/analyst-estimates",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-buyback-programs",
      "title": "/v1/stocks/{ticker}/buyback-programs",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/buyback-programs",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-atm-programs",
      "title": "/v1/stocks/{ticker}/atm-programs",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/atm-programs",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-fda-catalysts",
      "title": "/v1/fda/catalysts",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/fda/catalysts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-cftc-contracts",
      "title": "/v1/cftc/contracts",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/cftc/contracts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-cftc-contracts-marketCode-positions",
      "title": "/v1/cftc/contracts/{marketCode}/positions",
      "inputSchema": {
        "type": "object",
        "properties": {
          "marketCode": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "marketCode"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/cftc/contracts/{marketCode}/positions",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "marketCode"
        ]
      }
    },
    {
      "remoteName": "get-v1-cftc-positions-latest",
      "title": "/v1/cftc/positions/latest",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/cftc/positions/latest",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-congress-members",
      "title": "/v1/congress/members",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/congress/members",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-congress-trades",
      "title": "/v1/congress/trades",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/congress/trades",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-congress-members-id-net-worth",
      "title": "/v1/congress/members/{id}/net-worth",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/congress/members/{id}/net-worth",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v1-congress-market-activity",
      "title": "/v1/congress/market-activity",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/congress/market-activity",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-correlated",
      "title": "/v1/stocks/{ticker}/correlated",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/correlated",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-debt-profile",
      "title": "/v1/stocks/{ticker}/debt-profile",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/debt-profile",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-debt-instruments-instrumentId",
      "title": "/v1/stocks/{ticker}/debt-instruments/{instrumentId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "instrumentId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker",
          "instrumentId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/debt-instruments/{instrumentId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker",
          "instrumentId"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-dividends",
      "title": "/v1/stocks/{ticker}/dividends",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/dividends",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-investor-events",
      "title": "/v1/stocks/{ticker}/investor-events",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/investor-events",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-earnings-calls-fiscalYear-fiscalQuarter",
      "title": "/v1/stocks/{ticker}/earnings-calls/{fiscalYear}/{fiscalQuarter}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "fiscalYear": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "fiscalQuarter": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker",
          "fiscalYear",
          "fiscalQuarter"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/earnings-calls/{fiscalYear}/{fiscalQuarter}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker",
          "fiscalYear",
          "fiscalQuarter"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-earnings-calls-fiscalYear-fiscalQuarter-speakers",
      "title": "/v1/stocks/{ticker}/earnings-calls/{fiscalYear}/{fiscalQuarter}/speakers",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "fiscalYear": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "fiscalQuarter": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker",
          "fiscalYear",
          "fiscalQuarter"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/earnings-calls/{fiscalYear}/{fiscalQuarter}/speakers",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker",
          "fiscalYear",
          "fiscalQuarter"
        ]
      }
    },
    {
      "remoteName": "get-v1-investor-events-eventId-speakers",
      "title": "/v1/investor-events/{eventId}/speakers",
      "inputSchema": {
        "type": "object",
        "properties": {
          "eventId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "eventId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/investor-events/{eventId}/speakers",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "eventId"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-earnings-briefs",
      "title": "/v1/stocks/{ticker}/earnings-briefs",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/earnings-briefs",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-call-insights",
      "title": "/v1/stocks/{ticker}/call-insights",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/call-insights",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-investor-events-eventId-slides",
      "title": "/v1/investor-events/{eventId}/slides",
      "inputSchema": {
        "type": "object",
        "properties": {
          "eventId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "eventId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/investor-events/{eventId}/slides",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "eventId"
        ]
      }
    },
    {
      "remoteName": "get-v1-investor-events-eventId-slides-file",
      "title": "/v1/investor-events/{eventId}/slides/file",
      "inputSchema": {
        "type": "object",
        "properties": {
          "eventId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "eventId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/investor-events/{eventId}/slides/file",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "eventId"
        ]
      }
    },
    {
      "remoteName": "get-v1-etfs",
      "title": "/v1/etfs",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/etfs",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-etfs-ticker",
      "title": "/v1/etfs/{ticker}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/etfs/{ticker}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-etfs-ticker-holdings",
      "title": "/v1/etfs/{ticker}/holdings",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/etfs/{ticker}/holdings",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-exchange-ticker-director-transactions",
      "title": "/v1/stocks/{exchange}/{ticker}/director-transactions",
      "inputSchema": {
        "type": "object",
        "properties": {
          "exchange": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "exchange",
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{exchange}/{ticker}/director-transactions",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "exchange",
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-exchange-ticker-financial-reports",
      "title": "/v1/stocks/{exchange}/{ticker}/financial-reports",
      "inputSchema": {
        "type": "object",
        "properties": {
          "exchange": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "exchange",
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{exchange}/{ticker}/financial-reports",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "exchange",
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-exchange-ticker-financial-reports-native",
      "title": "/v1/stocks/{exchange}/{ticker}/financial-reports/native",
      "inputSchema": {
        "type": "object",
        "properties": {
          "exchange": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "exchange",
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{exchange}/{ticker}/financial-reports/native",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "exchange",
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-exchange-ticker-financial-reports-native-reportId",
      "title": "/v1/stocks/{exchange}/{ticker}/financial-reports/native/{reportId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "exchange": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "reportId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "exchange",
          "ticker",
          "reportId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{exchange}/{ticker}/financial-reports/native/{reportId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "exchange",
          "ticker",
          "reportId"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-exchange-ticker-european-fund-holdings",
      "title": "/v1/stocks/{exchange}/{ticker}/european-fund-holdings",
      "inputSchema": {
        "type": "object",
        "properties": {
          "exchange": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "exchange",
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{exchange}/{ticker}/european-fund-holdings",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "exchange",
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-filings",
      "title": "/v1/stocks/{ticker}/filings",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/filings",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-filings",
      "title": "/v1/filings",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filings",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-filings-documentId-lines",
      "title": "/v1/filings/{documentId}/lines",
      "inputSchema": {
        "type": "object",
        "properties": {
          "documentId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "documentId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filings/{documentId}/lines",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "documentId"
        ]
      }
    },
    {
      "remoteName": "get-v1-filings-documentId-keyword-search",
      "title": "/v1/filings/{documentId}/keyword-search",
      "inputSchema": {
        "type": "object",
        "properties": {
          "documentId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "documentId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filings/{documentId}/keyword-search",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "documentId"
        ]
      }
    },
    {
      "remoteName": "get-v1-filings-documentId-assets-name",
      "title": "/v1/filings/{documentId}/assets/{name}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "documentId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "documentId",
          "name"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filings/{documentId}/assets/{name}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "documentId",
          "name"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-fails-to-deliver",
      "title": "/v1/stocks/{ticker}/fails-to-deliver",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/fails-to-deliver",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-fails-to-deliver",
      "title": "/v1/securities/{ticker}/fails-to-deliver",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/fails-to-deliver",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-exempt-offerings",
      "title": "/v1/stocks/{ticker}/exempt-offerings",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/exempt-offerings",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-financial-statements-statement",
      "title": "/v1/stocks/{ticker}/financial-statements/{statement}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "statement": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker",
          "statement"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/financial-statements/{statement}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker",
          "statement"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-financial-facts-concept",
      "title": "/v1/stocks/{ticker}/financial-facts/{concept}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "concept": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker",
          "concept"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/financial-facts/{concept}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker",
          "concept"
        ]
      }
    },
    {
      "remoteName": "get-v1-fred-series",
      "title": "/v1/fred/series",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/fred/series",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-fred-series-seriesId-observations",
      "title": "/v1/fred/series/{seriesId}/observations",
      "inputSchema": {
        "type": "object",
        "properties": {
          "seriesId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "seriesId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/fred/series/{seriesId}/observations",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "seriesId"
        ]
      }
    },
    {
      "remoteName": "get-v1-fred-latest",
      "title": "/v1/fred/latest",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/fred/latest",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-fred-calendar",
      "title": "/v1/fred/calendar",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/fred/calendar",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-revenue-breakdown",
      "title": "/v1/stocks/{ticker}/revenue-breakdown",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/revenue-breakdown",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-customer-concentration",
      "title": "/v1/stocks/{ticker}/customer-concentration",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/customer-concentration",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-going-concern",
      "title": "/v1/stocks/{ticker}/going-concern",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/going-concern",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-funds",
      "title": "/v1/funds",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/funds",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-funds-ticker-holdings",
      "title": "/v1/funds/{ticker}/holdings",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/funds/{ticker}/holdings",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-funds-ticker-operations",
      "title": "/v1/funds/{ticker}/operations",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/funds/{ticker}/operations",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-fund-owners",
      "title": "/v1/stocks/{ticker}/fund-owners",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/fund-owners",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-fund-owners",
      "title": "/v1/securities/{ticker}/fund-owners",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/fund-owners",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-investment-advisers",
      "title": "/v1/investment-advisers",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/investment-advisers",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-investment-advisers-crd",
      "title": "/v1/investment-advisers/{crd}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "crd": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "crd"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/investment-advisers/{crd}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "crd"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-government-contracts",
      "title": "/v1/stocks/{ticker}/government-contracts",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/government-contracts",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-government-contracts-top",
      "title": "/v1/government-contracts/top",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/government-contracts/top",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-guidance",
      "title": "/v1/stocks/{ticker}/guidance",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/guidance",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-institutional-holders",
      "title": "/v1/stocks/{ticker}/institutional-holders",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/institutional-holders",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-institutional-holders",
      "title": "/v1/securities/{ticker}/institutional-holders",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/institutional-holders",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-institutional-ownership",
      "title": "/v1/stocks/{ticker}/institutional-ownership",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/institutional-ownership",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-institutional-ownership",
      "title": "/v1/securities/{ticker}/institutional-ownership",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/institutional-ownership",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-institutional-activity",
      "title": "/v1/stocks/{ticker}/institutional-activity",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/institutional-activity",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-institutional-activity",
      "title": "/v1/securities/{ticker}/institutional-activity",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/institutional-activity",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-13f-market-activity",
      "title": "/v1/13f/market-activity",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/13f/market-activity",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-13f-most-held",
      "title": "/v1/13f/most-held",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/13f/most-held",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-indexes",
      "title": "/v1/indexes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/indexes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-indexes-index",
      "title": "/v1/indexes/{index}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "index": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "index"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/indexes/{index}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "index"
        ]
      }
    },
    {
      "remoteName": "get-v1-indexes-index-changes",
      "title": "/v1/indexes/{index}/changes",
      "inputSchema": {
        "type": "object",
        "properties": {
          "index": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "index"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/indexes/{index}/changes",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "index"
        ]
      }
    },
    {
      "remoteName": "get-v1-indexes-index-forecast",
      "title": "/v1/indexes/{index}/forecast",
      "inputSchema": {
        "type": "object",
        "properties": {
          "index": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "index"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/indexes/{index}/forecast",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "index"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-insider-transactions",
      "title": "/v1/stocks/{ticker}/insider-transactions",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/insider-transactions",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-insider-ownership",
      "title": "/v1/stocks/{ticker}/insider-ownership",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/insider-ownership",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-proposed-sales",
      "title": "/v1/stocks/{ticker}/proposed-sales",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/proposed-sales",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-insiders",
      "title": "/v1/insiders",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/insiders",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-insider-sentiment-scores",
      "title": "/v1/insider-sentiment-scores",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/insider-sentiment-scores",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-institutions",
      "title": "/v1/institutions",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/institutions",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-institutions-cik-portfolio",
      "title": "/v1/institutions/{cik}/portfolio",
      "inputSchema": {
        "type": "object",
        "properties": {
          "cik": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "cik"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/institutions/{cik}/portfolio",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "cik"
        ]
      }
    },
    {
      "remoteName": "get-v1-institutions-cik-summary",
      "title": "/v1/institutions/{cik}/summary",
      "inputSchema": {
        "type": "object",
        "properties": {
          "cik": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "cik"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/institutions/{cik}/summary",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "cik"
        ]
      }
    },
    {
      "remoteName": "get-v1-institutions-cik-sector-allocation",
      "title": "/v1/institutions/{cik}/sector-allocation",
      "inputSchema": {
        "type": "object",
        "properties": {
          "cik": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "cik"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/institutions/{cik}/sector-allocation",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "cik"
        ]
      }
    },
    {
      "remoteName": "get-v1-institutions-cik-activity",
      "title": "/v1/institutions/{cik}/activity",
      "inputSchema": {
        "type": "object",
        "properties": {
          "cik": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "cik"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/institutions/{cik}/activity",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "cik"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-ir-news",
      "title": "/v1/stocks/{ticker}/ir-news",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/ir-news",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-ir-events",
      "title": "/v1/stocks/{ticker}/ir-events",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/ir-events",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-super-investors",
      "title": "/v1/super-investors",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/super-investors",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-consensus-holdings",
      "title": "/v1/consensus-holdings",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/consensus-holdings",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-ipos",
      "title": "/v1/ipos",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/ipos",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-ipos-cik",
      "title": "/v1/ipos/{cik}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "cik": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "cik"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/ipos/{cik}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "cik"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-kpis",
      "title": "/v1/stocks/{ticker}/kpis",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/kpis",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-non-gaap-bridge",
      "title": "/v1/stocks/{ticker}/non-gaap-bridge",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/non-gaap-bridge",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-market-put-call-ratios",
      "title": "/v1/market/put-call-ratios",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/market/put-call-ratios",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-market-vix",
      "title": "/v1/market/vix",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/market/vix",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-market-status",
      "title": "/v1/market/status",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/market/status",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-market-calendar",
      "title": "/v1/market/calendar",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/market/calendar",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-valuation-multiples",
      "title": "/v1/stocks/{ticker}/valuation-multiples",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/valuation-multiples",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-valuation-multiples-history",
      "title": "/v1/stocks/{ticker}/valuation-multiples/history",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/valuation-multiples/history",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-options-expirations",
      "title": "/v1/stocks/{ticker}/options/expirations",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/options/expirations",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-options-expirations",
      "title": "/v1/securities/{ticker}/options/expirations",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/options/expirations",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-options-chain",
      "title": "/v1/stocks/{ticker}/options/chain",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/options/chain",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-options-chain",
      "title": "/v1/securities/{ticker}/options/chain",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/options/chain",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-options-contract",
      "title": "/v1/stocks/{ticker}/options/contract",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/options/contract",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-options-contract",
      "title": "/v1/securities/{ticker}/options/contract",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/options/contract",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-executive-changes",
      "title": "/v1/stocks/{ticker}/executive-changes",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/executive-changes",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-executive-compensation",
      "title": "/v1/stocks/{ticker}/executive-compensation",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/executive-compensation",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-portfolios",
      "title": "/v1/portfolios",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/portfolios",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-portfolios-shared",
      "title": "/v1/portfolios/shared",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/portfolios/shared",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-portfolios-id",
      "title": "/v1/portfolios/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/portfolios/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-exchange-ticker-public-short-positions",
      "title": "/v1/stocks/{exchange}/{ticker}/public-short-positions",
      "inputSchema": {
        "type": "object",
        "properties": {
          "exchange": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "exchange",
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{exchange}/{ticker}/public-short-positions",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "exchange",
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-quote",
      "title": "/v1/stocks/{ticker}/quote",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/quote",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-quote",
      "title": "/v1/securities/{ticker}/quote",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/quote",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-quotes",
      "title": "/v1/quotes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/quotes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-screener-stocks",
      "title": "/v1/screener/stocks",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/screener/stocks",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-filings-search",
      "title": "/v1/filings/search",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filings/search",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-filings-search",
      "title": "/v1/stocks/{ticker}/filings/search",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/filings/search",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-filings-documentId-search",
      "title": "/v1/filings/{documentId}/search",
      "inputSchema": {
        "type": "object",
        "properties": {
          "documentId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "documentId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filings/{documentId}/search",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "documentId"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-short-volume",
      "title": "/v1/stocks/{ticker}/short-volume",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/short-volume",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-short-volume",
      "title": "/v1/securities/{ticker}/short-volume",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/short-volume",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-short-interest",
      "title": "/v1/stocks/{ticker}/short-interest",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/short-interest",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-short-interest",
      "title": "/v1/securities/{ticker}/short-interest",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/short-interest",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-short-interest-forecast",
      "title": "/v1/stocks/{ticker}/short-interest/forecast",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/short-interest/forecast",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-off-exchange-volume",
      "title": "/v1/stocks/{ticker}/off-exchange-volume",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/off-exchange-volume",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-off-exchange-volume",
      "title": "/v1/securities/{ticker}/off-exchange-volume",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/off-exchange-volume",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-short-interest-snapshot",
      "title": "/v1/short-interest/snapshot",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/short-interest/snapshot",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-short-volume-largest",
      "title": "/v1/short-volume/largest",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/short-volume/largest",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-short-squeeze-scores",
      "title": "/v1/short-squeeze-scores",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/short-squeeze-scores",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-stocks-exchange-ticker-short-disclosures",
      "title": "/v1/stocks/{exchange}/{ticker}/short-disclosures",
      "inputSchema": {
        "type": "object",
        "properties": {
          "exchange": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "exchange",
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{exchange}/{ticker}/short-disclosures",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "exchange",
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-prices",
      "title": "/v1/stocks/{ticker}/prices",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/prices",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-prices",
      "title": "/v1/securities/{ticker}/prices",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/prices",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-prices-latest",
      "title": "/v1/prices/latest",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/prices/latest",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-technicals-atr",
      "title": "/v1/stocks/{ticker}/technicals/atr",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/technicals/atr",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-technicals-atr",
      "title": "/v1/securities/{ticker}/technicals/atr",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/technicals/atr",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-technicals-bollinger-bands",
      "title": "/v1/stocks/{ticker}/technicals/bollinger-bands",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/technicals/bollinger-bands",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-technicals-bollinger-bands",
      "title": "/v1/securities/{ticker}/technicals/bollinger-bands",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/technicals/bollinger-bands",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-technicals-obv",
      "title": "/v1/stocks/{ticker}/technicals/obv",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/technicals/obv",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-technicals-obv",
      "title": "/v1/securities/{ticker}/technicals/obv",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/technicals/obv",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-technicals-stochastic",
      "title": "/v1/stocks/{ticker}/technicals/stochastic",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/technicals/stochastic",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-securities-ticker-technicals-stochastic",
      "title": "/v1/securities/{ticker}/technicals/stochastic",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/securities/{ticker}/technicals/stochastic",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-stocks-ticker-splits",
      "title": "/v1/stocks/{ticker}/splits",
      "inputSchema": {
        "type": "object",
        "properties": {
          "ticker": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "ticker"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/stocks/{ticker}/splits",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "ticker"
        ]
      }
    },
    {
      "remoteName": "get-v1-web-data-feeds",
      "title": "/v1/web-data-feeds",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/web-data-feeds",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-custom-data-sets",
      "title": "/v1/custom-data-sets",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/custom-data-sets",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-web-data-feeds-id",
      "title": "/v1/web-data-feeds/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/web-data-feeds/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v1-custom-data-sets-id",
      "title": "/v1/custom-data-sets/{id}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/custom-data-sets/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    }
  ],
  "brightdata-api": [
    {
      "remoteName": "get-dca-collectors-list",
      "title": "List Scraper Studio scrapers",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/dca/collectors_list",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-datasets-v3-scrape",
      "title": "Synchronous scrape",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "dataset_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/datasets/v3/scrape",
        "queryKeys": [
          "dataset_id"
        ],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-datasets-v3-trigger",
      "title": "Asynchronous scrape",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "dataset_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/datasets/v3/trigger",
        "queryKeys": [
          "dataset_id"
        ],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-datasets-v3-progress-snapshot-id",
      "title": "Async scrape progress",
      "inputSchema": {
        "type": "object",
        "properties": {
          "snapshot_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "snapshot_id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/datasets/v3/progress/{snapshot_id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "snapshot_id"
        ]
      }
    },
    {
      "remoteName": "get-datasets-v3-snapshot-snapshot-id",
      "title": "Download an async snapshot",
      "inputSchema": {
        "type": "object",
        "properties": {
          "snapshot_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "snapshot_id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/datasets/v3/snapshot/{snapshot_id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "snapshot_id"
        ]
      }
    },
    {
      "remoteName": "post-request",
      "title": "Web Unlocker or SERP request",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/request",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-datasets-search-dataset-id",
      "title": "Dataset Marketplace search",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "dataset_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "dataset_id"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/datasets/search/{dataset_id}",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "dataset_id"
        ]
      }
    },
    {
      "remoteName": "post-datasets-filter",
      "title": "Dataset Marketplace bulk filter",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/datasets/filter",
        "queryKeys": [],
        "sendJsonBody": true
      }
    }
  ],
  "apollo-api": [
    {
      "remoteName": "get-api-v1-auth-health",
      "title": "Test the Apollo key",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/api/v1/auth/health",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-api-v1-people-match",
      "title": "Match a person",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/people/match",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-v1-people-bulk-match",
      "title": "Bulk match people",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/people/bulk_match",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-organizations-enrich",
      "title": "Enrich one organization",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/organizations/enrich",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-api-v1-organizations-bulk-enrich",
      "title": "Bulk enrich organizations",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/organizations/bulk_enrich",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-v1-mixed-people-api-search",
      "title": "Search people",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/mixed_people/api_search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-v1-mixed-companies-search",
      "title": "Search companies",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/mixed_companies/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-organizations-organization-id-job-postings",
      "title": "Organization job postings",
      "inputSchema": {
        "type": "object",
        "properties": {
          "organization_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "organization_id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/organizations/{organization_id}/job_postings",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "organization_id"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-organizations-id",
      "title": "Read one organization",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/organizations/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-people-id",
      "title": "Read one person",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/people/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "post-api-v1-news-articles-search",
      "title": "Search news articles",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/news_articles/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-v1-accounts-search",
      "title": "Search saved accounts",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/accounts/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-accounts-id",
      "title": "Read one account",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/accounts/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-account-stages",
      "title": "List account stages",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/account_stages",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-api-v1-contacts-search",
      "title": "Search saved contacts",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/contacts/search",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-contacts-contact-id",
      "title": "View a contact",
      "inputSchema": {
        "type": "object",
        "properties": {
          "contact_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "contact_id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/contacts/{contact_id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "contact_id"
        ]
      }
    },
    {
      "remoteName": "get-api-v1-contact-stages",
      "title": "List contact stages",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/contact_stages",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-users-search",
      "title": "Search users",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/users/search",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v1-users-api-profile",
      "title": "Read the acting user",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/users/api_profile",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-api-v1-usage-stats-api-usage-stats",
      "title": "API usage stats",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/usage_stats/api_usage_stats",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-api-v1-usage-stats-credit-usage-stats",
      "title": "Credit usage stats",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/api/v1/usage_stats/credit_usage_stats",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-api-v1-webhook-result-request-id",
      "title": "Read a webhook result",
      "inputSchema": {
        "type": "object",
        "properties": {
          "request_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "request_id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v1/webhook_result/{request_id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "request_id"
        ]
      }
    }
  ],
  "worldmonitor-api": [
    {
      "remoteName": "get-api-health",
      "title": "Freshness of registered seed keys",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/api/health",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-version",
      "title": "Latest desktop release",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/version",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-geo",
      "title": "Geo-IP country for the caller",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/geo",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-reverse-geocode",
      "title": "Lat/lon to nearest country and city",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/reverse-geocode",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-list-airport-delays",
      "title": "/api/aviation/v1/list-airport-delays",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/list-airport-delays",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-get-airport-ops-summary",
      "title": "/api/aviation/v1/get-airport-ops-summary",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/get-airport-ops-summary",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-list-airport-flights",
      "title": "/api/aviation/v1/list-airport-flights",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/list-airport-flights",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-get-carrier-ops",
      "title": "/api/aviation/v1/get-carrier-ops",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/get-carrier-ops",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-get-flight-status",
      "title": "/api/aviation/v1/get-flight-status",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/get-flight-status",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-track-aircraft",
      "title": "/api/aviation/v1/track-aircraft",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/track-aircraft",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-search-flight-prices",
      "title": "/api/aviation/v1/search-flight-prices",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/search-flight-prices",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-list-aviation-news",
      "title": "/api/aviation/v1/list-aviation-news",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/list-aviation-news",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-search-google-flights",
      "title": "/api/aviation/v1/search-google-flights",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/search-google-flights",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-aviation-v1-search-google-dates",
      "title": "/api/aviation/v1/search-google-dates",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/aviation/v1/search-google-dates",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-climate-v1-list-climate-anomalies",
      "title": "/api/climate/v1/list-climate-anomalies",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/climate/v1/list-climate-anomalies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-climate-v1-list-climate-disasters",
      "title": "/api/climate/v1/list-climate-disasters",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/climate/v1/list-climate-disasters",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-climate-v1-get-co2-monitoring",
      "title": "/api/climate/v1/get-co2-monitoring",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/climate/v1/get-co2-monitoring",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-climate-v1-get-ocean-ice-data",
      "title": "/api/climate/v1/get-ocean-ice-data",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/climate/v1/get-ocean-ice-data",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-climate-v1-list-air-quality-data",
      "title": "/api/climate/v1/list-air-quality-data",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/climate/v1/list-air-quality-data",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-climate-v1-list-climate-news",
      "title": "/api/climate/v1/list-climate-news",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/climate/v1/list-climate-news",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-conflict-v1-list-acled-events",
      "title": "/api/conflict/v1/list-acled-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/conflict/v1/list-acled-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-conflict-v1-list-ucdp-events",
      "title": "/api/conflict/v1/list-ucdp-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/conflict/v1/list-ucdp-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-conflict-v1-get-humanitarian-summary",
      "title": "/api/conflict/v1/get-humanitarian-summary",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/conflict/v1/get-humanitarian-summary",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-conflict-v1-list-iran-events",
      "title": "/api/conflict/v1/list-iran-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/conflict/v1/list-iran-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-consumer-prices-v1-get-consumer-price-overview",
      "title": "/api/consumer-prices/v1/get-consumer-price-overview",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/consumer-prices/v1/get-consumer-price-overview",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-consumer-prices-v1-get-consumer-price-basket-series",
      "title": "/api/consumer-prices/v1/get-consumer-price-basket-series",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/consumer-prices/v1/get-consumer-price-basket-series",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-consumer-prices-v1-list-consumer-price-categories",
      "title": "/api/consumer-prices/v1/list-consumer-price-categories",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/consumer-prices/v1/list-consumer-price-categories",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-consumer-prices-v1-list-consumer-price-movers",
      "title": "/api/consumer-prices/v1/list-consumer-price-movers",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/consumer-prices/v1/list-consumer-price-movers",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-consumer-prices-v1-list-retailer-price-spreads",
      "title": "/api/consumer-prices/v1/list-retailer-price-spreads",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/consumer-prices/v1/list-retailer-price-spreads",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-consumer-prices-v1-get-consumer-price-freshness",
      "title": "/api/consumer-prices/v1/get-consumer-price-freshness",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/consumer-prices/v1/get-consumer-price-freshness",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-cyber-v1-list-cyber-threats",
      "title": "/api/cyber/v1/list-cyber-threats",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/cyber/v1/list-cyber-threats",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-displacement-v1-get-displacement-summary",
      "title": "/api/displacement/v1/get-displacement-summary",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/displacement/v1/get-displacement-summary",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-displacement-v1-get-internal-displacement",
      "title": "/api/displacement/v1/get-internal-displacement",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/displacement/v1/get-internal-displacement",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-displacement-v1-get-population-exposure",
      "title": "/api/displacement/v1/get-population-exposure",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/displacement/v1/get-population-exposure",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-fred-series",
      "title": "/api/economic/v1/get-fred-series",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-fred-series",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-list-world-bank-indicators",
      "title": "/api/economic/v1/list-world-bank-indicators",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/list-world-bank-indicators",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-energy-prices",
      "title": "/api/economic/v1/get-energy-prices",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-energy-prices",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-macro-signals",
      "title": "/api/economic/v1/get-macro-signals",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-macro-signals",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-china-macro-snapshot",
      "title": "/api/economic/v1/get-china-macro-snapshot",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-china-macro-snapshot",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-china-activity-nowcast",
      "title": "/api/economic/v1/get-china-activity-nowcast",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-china-activity-nowcast",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-energy-capacity",
      "title": "/api/economic/v1/get-energy-capacity",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-energy-capacity",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-bis-policy-rates",
      "title": "/api/economic/v1/get-bis-policy-rates",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-bis-policy-rates",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-bis-exchange-rates",
      "title": "/api/economic/v1/get-bis-exchange-rates",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-bis-exchange-rates",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-bis-credit",
      "title": "/api/economic/v1/get-bis-credit",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-bis-credit",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-list-grocery-basket-prices",
      "title": "/api/economic/v1/list-grocery-basket-prices",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/list-grocery-basket-prices",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-list-bigmac-prices",
      "title": "/api/economic/v1/list-bigmac-prices",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/list-bigmac-prices",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-national-debt",
      "title": "/api/economic/v1/get-national-debt",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-national-debt",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-list-fuel-prices",
      "title": "/api/economic/v1/list-fuel-prices",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/list-fuel-prices",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-bls-series",
      "title": "/api/economic/v1/get-bls-series",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-bls-series",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-economic-calendar",
      "title": "/api/economic/v1/get-economic-calendar",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-economic-calendar",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-crude-inventories",
      "title": "/api/economic/v1/get-crude-inventories",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-crude-inventories",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-nat-gas-storage",
      "title": "/api/economic/v1/get-nat-gas-storage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-nat-gas-storage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-ecb-fx-rates",
      "title": "/api/economic/v1/get-ecb-fx-rates",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-ecb-fx-rates",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-eurostat-country-data",
      "title": "/api/economic/v1/get-eurostat-country-data",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-eurostat-country-data",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-eu-gas-storage",
      "title": "/api/economic/v1/get-eu-gas-storage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-eu-gas-storage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-eu-yield-curve",
      "title": "/api/economic/v1/get-eu-yield-curve",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-eu-yield-curve",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-eu-fsi",
      "title": "/api/economic/v1/get-eu-fsi",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-eu-fsi",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-economic-stress",
      "title": "/api/economic/v1/get-economic-stress",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-economic-stress",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-fao-food-price-index",
      "title": "/api/economic/v1/get-fao-food-price-index",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-fao-food-price-index",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-oil-stocks-analysis",
      "title": "/api/economic/v1/get-oil-stocks-analysis",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-oil-stocks-analysis",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-oil-inventories",
      "title": "/api/economic/v1/get-oil-inventories",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-oil-inventories",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-energy-crisis-policies",
      "title": "/api/economic/v1/get-energy-crisis-policies",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-energy-crisis-policies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-list-global-tenders",
      "title": "/api/economic/v1/list-global-tenders",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/list-global-tenders",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-us-cpi-monthly",
      "title": "/api/economic/v1/get-us-cpi-monthly",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-us-cpi-monthly",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-us-treasury-par-yield-curve",
      "title": "/api/economic/v1/get-us-treasury-par-yield-curve",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-us-treasury-par-yield-curve",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-us-interest-rates",
      "title": "/api/economic/v1/get-us-interest-rates",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-us-interest-rates",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-world-cpi-monthly",
      "title": "/api/economic/v1/get-world-cpi-monthly",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-world-cpi-monthly",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-economic-v1-get-government-yield-curve",
      "title": "/api/economic/v1/get-government-yield-curve",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/economic/v1/get-government-yield-curve",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-forecast-v1-get-forecasts",
      "title": "/api/forecast/v1/get-forecasts",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/forecast/v1/get-forecasts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-forecast-v1-get-forecast-scorecard",
      "title": "/api/forecast/v1/get-forecast-scorecard",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/forecast/v1/get-forecast-scorecard",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-forecast-v1-get-simulation-package",
      "title": "/api/forecast/v1/get-simulation-package",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/forecast/v1/get-simulation-package",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-forecast-v1-get-simulation-outcome",
      "title": "/api/forecast/v1/get-simulation-outcome",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/forecast/v1/get-simulation-outcome",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-giving-v1-get-giving-summary",
      "title": "/api/giving/v1/get-giving-summary",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/giving/v1/get-giving-summary",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-health-v1-list-disease-outbreaks",
      "title": "/api/health/v1/list-disease-outbreaks",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/health/v1/list-disease-outbreaks",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-health-v1-list-air-quality-alerts",
      "title": "/api/health/v1/list-air-quality-alerts",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/health/v1/list-air-quality-alerts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-imagery-v1-search-imagery",
      "title": "/api/imagery/v1/search-imagery",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/imagery/v1/search-imagery",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-list-internet-outages",
      "title": "/api/infrastructure/v1/list-internet-outages",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/list-internet-outages",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-list-service-statuses",
      "title": "/api/infrastructure/v1/list-service-statuses",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/list-service-statuses",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-get-temporal-baseline",
      "title": "/api/infrastructure/v1/get-temporal-baseline",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/get-temporal-baseline",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-get-ip-geo",
      "title": "/api/infrastructure/v1/get-ip-geo",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/get-ip-geo",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-reverse-geocode",
      "title": "/api/infrastructure/v1/reverse-geocode",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/reverse-geocode",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-get-bootstrap-data",
      "title": "/api/infrastructure/v1/get-bootstrap-data",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/get-bootstrap-data",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-get-cable-health",
      "title": "/api/infrastructure/v1/get-cable-health",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/get-cable-health",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-list-temporal-anomalies",
      "title": "/api/infrastructure/v1/list-temporal-anomalies",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/list-temporal-anomalies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-list-internet-ddos-attacks",
      "title": "/api/infrastructure/v1/list-internet-ddos-attacks",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/list-internet-ddos-attacks",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-infrastructure-v1-list-internet-traffic-anomalies",
      "title": "/api/infrastructure/v1/list-internet-traffic-anomalies",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/infrastructure/v1/list-internet-traffic-anomalies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-risk-scores",
      "title": "/api/intelligence/v1/get-risk-scores",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-risk-scores",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-pizzint-status",
      "title": "/api/intelligence/v1/get-pizzint-status",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-pizzint-status",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-classify-event",
      "title": "/api/intelligence/v1/classify-event",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/classify-event",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-country-risk",
      "title": "/api/intelligence/v1/get-country-risk",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-country-risk",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-country-intel-brief",
      "title": "/api/intelligence/v1/get-country-intel-brief",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-country-intel-brief",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-country-coverage",
      "title": "/api/intelligence/v1/get-country-coverage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-country-coverage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-search-gdelt-documents",
      "title": "/api/intelligence/v1/search-gdelt-documents",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/search-gdelt-documents",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-satellites",
      "title": "/api/intelligence/v1/list-satellites",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-satellites",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-gps-interference",
      "title": "/api/intelligence/v1/list-gps-interference",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-gps-interference",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-oref-alerts",
      "title": "/api/intelligence/v1/list-oref-alerts",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-oref-alerts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-telegram-feed",
      "title": "/api/intelligence/v1/list-telegram-feed",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-telegram-feed",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-x-feed",
      "title": "/api/intelligence/v1/list-x-feed",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-x-feed",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-search-sec-filings",
      "title": "/api/intelligence/v1/search-sec-filings",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/search-sec-filings",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-material-events",
      "title": "/api/intelligence/v1/list-material-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-material-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-country-facts",
      "title": "/api/intelligence/v1/get-country-facts",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-country-facts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-security-advisories",
      "title": "/api/intelligence/v1/list-security-advisories",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-security-advisories",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-gdelt-topic-timeline",
      "title": "/api/intelligence/v1/get-gdelt-topic-timeline",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-gdelt-topic-timeline",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-cross-source-signals",
      "title": "/api/intelligence/v1/list-cross-source-signals",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-cross-source-signals",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-market-implications",
      "title": "/api/intelligence/v1/list-market-implications",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-market-implications",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-list-wsb-tickers",
      "title": "/api/intelligence/v1/list-wsb-tickers",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/list-wsb-tickers",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-social-velocity",
      "title": "/api/intelligence/v1/get-social-velocity",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-social-velocity",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-country-energy-profile",
      "title": "/api/intelligence/v1/get-country-energy-profile",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-country-energy-profile",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-compute-energy-shock",
      "title": "/api/intelligence/v1/compute-energy-shock",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/compute-energy-shock",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-country-port-activity",
      "title": "/api/intelligence/v1/get-country-port-activity",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-country-port-activity",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-china-decision-signals",
      "title": "/api/intelligence/v1/get-china-decision-signals",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-china-decision-signals",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-regional-snapshot",
      "title": "/api/intelligence/v1/get-regional-snapshot",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-regional-snapshot",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-regime-history",
      "title": "/api/intelligence/v1/get-regime-history",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-regime-history",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-regional-brief",
      "title": "/api/intelligence/v1/get-regional-brief",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-regional-brief",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-intelligence-v1-get-intel-timeline",
      "title": "/api/intelligence/v1/get-intel-timeline",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/intelligence/v1/get-intel-timeline",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-maritime-v1-get-vessel-snapshot",
      "title": "/api/maritime/v1/get-vessel-snapshot",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/maritime/v1/get-vessel-snapshot",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-maritime-v1-list-navigational-warnings",
      "title": "/api/maritime/v1/list-navigational-warnings",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/maritime/v1/list-navigational-warnings",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-market-quotes",
      "title": "/api/market/v1/list-market-quotes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-market-quotes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-crypto-quotes",
      "title": "/api/market/v1/list-crypto-quotes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-crypto-quotes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-commodity-quotes",
      "title": "/api/market/v1/list-commodity-quotes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-commodity-quotes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-physical-premiums",
      "title": "/api/market/v1/get-physical-premiums",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-physical-premiums",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-physical-divergence-index",
      "title": "/api/market/v1/get-physical-divergence-index",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-physical-divergence-index",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-sector-summary",
      "title": "/api/market/v1/get-sector-summary",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-sector-summary",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-stablecoin-markets",
      "title": "/api/market/v1/list-stablecoin-markets",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-stablecoin-markets",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-etf-flows",
      "title": "/api/market/v1/list-etf-flows",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-etf-flows",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-country-stock-index",
      "title": "/api/market/v1/get-country-stock-index",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-country-stock-index",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-price-history",
      "title": "/api/market/v1/get-price-history",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-price-history",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-gulf-quotes",
      "title": "/api/market/v1/list-gulf-quotes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-gulf-quotes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-analyze-stock",
      "title": "/api/market/v1/analyze-stock",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/analyze-stock",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-stock-analysis-history",
      "title": "/api/market/v1/get-stock-analysis-history",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-stock-analysis-history",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-backtest-stock",
      "title": "/api/market/v1/backtest-stock",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/backtest-stock",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-stored-stock-backtests",
      "title": "/api/market/v1/list-stored-stock-backtests",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-stored-stock-backtests",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-crypto-sectors",
      "title": "/api/market/v1/list-crypto-sectors",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-crypto-sectors",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-defi-tokens",
      "title": "/api/market/v1/list-defi-tokens",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-defi-tokens",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-ai-tokens",
      "title": "/api/market/v1/list-ai-tokens",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-ai-tokens",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-other-tokens",
      "title": "/api/market/v1/list-other-tokens",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-other-tokens",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-fear-greed-index",
      "title": "/api/market/v1/get-fear-greed-index",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-fear-greed-index",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-list-earnings-calendar",
      "title": "/api/market/v1/list-earnings-calendar",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/list-earnings-calendar",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-cot-positioning",
      "title": "/api/market/v1/get-cot-positioning",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-cot-positioning",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-insider-transactions",
      "title": "/api/market/v1/get-insider-transactions",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-insider-transactions",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-market-breadth-history",
      "title": "/api/market/v1/get-market-breadth-history",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-market-breadth-history",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-gold-intelligence",
      "title": "/api/market/v1/get-gold-intelligence",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-gold-intelligence",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-market-v1-get-hyperliquid-flow",
      "title": "/api/market/v1/get-hyperliquid-flow",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/market/v1/get-hyperliquid-flow",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-list-military-flights",
      "title": "/api/military/v1/list-military-flights",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/list-military-flights",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-get-theater-posture",
      "title": "/api/military/v1/get-theater-posture",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/get-theater-posture",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-get-aircraft-details",
      "title": "/api/military/v1/get-aircraft-details",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/get-aircraft-details",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-get-wingbits-status",
      "title": "/api/military/v1/get-wingbits-status",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/get-wingbits-status",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-get-usni-fleet-report",
      "title": "/api/military/v1/get-usni-fleet-report",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/get-usni-fleet-report",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-list-military-bases",
      "title": "/api/military/v1/list-military-bases",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/list-military-bases",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-get-wingbits-live-flight",
      "title": "/api/military/v1/get-wingbits-live-flight",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/get-wingbits-live-flight",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-list-defense-patents",
      "title": "/api/military/v1/list-defense-patents",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/list-defense-patents",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-military-v1-get-defense-industrial-base",
      "title": "/api/military/v1/get-defense-industrial-base",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/military/v1/get-defense-industrial-base",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-natural-v1-list-natural-events",
      "title": "/api/natural/v1/list-natural-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/natural/v1/list-natural-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-news-v1-summarize-article-cache",
      "title": "/api/news/v1/summarize-article-cache",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/news/v1/summarize-article-cache",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-news-v1-list-feed-digest",
      "title": "/api/news/v1/list-feed-digest",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/news/v1/list-feed-digest",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-news-v1-list-country-headlines",
      "title": "/api/news/v1/list-country-headlines",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/news/v1/list-country-headlines",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-positive-events-v1-list-positive-geo-events",
      "title": "/api/positive-events/v1/list-positive-geo-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/positive-events/v1/list-positive-geo-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-prediction-v1-list-prediction-markets",
      "title": "/api/prediction/v1/list-prediction-markets",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/prediction/v1/list-prediction-markets",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-radiation-v1-list-radiation-observations",
      "title": "/api/radiation/v1/list-radiation-observations",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/radiation/v1/list-radiation-observations",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-research-v1-list-arxiv-papers",
      "title": "/api/research/v1/list-arxiv-papers",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/research/v1/list-arxiv-papers",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-research-v1-list-trending-repos",
      "title": "/api/research/v1/list-trending-repos",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/research/v1/list-trending-repos",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-research-v1-list-hackernews-items",
      "title": "/api/research/v1/list-hackernews-items",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/research/v1/list-hackernews-items",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-research-v1-list-tech-events",
      "title": "/api/research/v1/list-tech-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/research/v1/list-tech-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-resilience-v1-get-resilience-score",
      "title": "/api/resilience/v1/get-resilience-score",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/resilience/v1/get-resilience-score",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-resilience-v1-get-resilience-indicators",
      "title": "/api/resilience/v1/get-resilience-indicators",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/resilience/v1/get-resilience-indicators",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-resilience-v1-get-food-stocks",
      "title": "/api/resilience/v1/get-food-stocks",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/resilience/v1/get-food-stocks",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-resilience-v1-get-demographics-capability",
      "title": "/api/resilience/v1/get-demographics-capability",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/resilience/v1/get-demographics-capability",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-resilience-v1-get-resilience-ranking",
      "title": "/api/resilience/v1/get-resilience-ranking",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/resilience/v1/get-resilience-ranking",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-resilience-v1-get-runtime-manifest",
      "title": "/api/resilience/v1/get-runtime-manifest",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/resilience/v1/get-runtime-manifest",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-safety-v1-get-toronto-safety",
      "title": "/api/safety/v1/get-toronto-safety",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/safety/v1/get-toronto-safety",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-sanctions-v1-list-sanctions-pressure",
      "title": "/api/sanctions/v1/list-sanctions-pressure",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/sanctions/v1/list-sanctions-pressure",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-sanctions-v1-lookup-sanction-entity",
      "title": "/api/sanctions/v1/lookup-sanction-entity",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/sanctions/v1/lookup-sanction-entity",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-scenario-v1-get-scenario-status",
      "title": "/api/scenario/v1/get-scenario-status",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/scenario/v1/get-scenario-status",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-scenario-v1-list-scenario-templates",
      "title": "/api/scenario/v1/list-scenario-templates",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/scenario/v1/list-scenario-templates",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-scorecard-v1-get-five-factor-scorecard",
      "title": "/api/scorecard/v1/get-five-factor-scorecard",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/scorecard/v1/get-five-factor-scorecard",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-scorecard-v1-list-five-factor-scorecards",
      "title": "/api/scorecard/v1/list-five-factor-scorecards",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/scorecard/v1/list-five-factor-scorecards",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-scorecard-v1-get-bloc-scorecard",
      "title": "/api/scorecard/v1/get-bloc-scorecard",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/scorecard/v1/get-bloc-scorecard",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-seismology-v1-list-earthquakes",
      "title": "/api/seismology/v1/list-earthquakes",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/seismology/v1/list-earthquakes",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v2-shipping-route-intelligence",
      "title": "/api/v2/shipping/route-intelligence",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v2/shipping/route-intelligence",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-v2-shipping-webhooks",
      "title": "/api/v2/shipping/webhooks",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/v2/shipping/webhooks",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-shipping-rates",
      "title": "/api/supply-chain/v1/get-shipping-rates",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-shipping-rates",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-chokepoint-status",
      "title": "/api/supply-chain/v1/get-chokepoint-status",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-chokepoint-status",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-chokepoint-history",
      "title": "/api/supply-chain/v1/get-chokepoint-history",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-chokepoint-history",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-critical-minerals",
      "title": "/api/supply-chain/v1/get-critical-minerals",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-critical-minerals",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-mineral-production",
      "title": "/api/supply-chain/v1/get-mineral-production",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-mineral-production",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-shipping-stress",
      "title": "/api/supply-chain/v1/get-shipping-stress",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-shipping-stress",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-country-chokepoint-index",
      "title": "/api/supply-chain/v1/get-country-chokepoint-index",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-country-chokepoint-index",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-bypass-options",
      "title": "/api/supply-chain/v1/get-bypass-options",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-bypass-options",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-country-cost-shock",
      "title": "/api/supply-chain/v1/get-country-cost-shock",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-country-cost-shock",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-country-products",
      "title": "/api/supply-chain/v1/get-country-products",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-country-products",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-multi-sector-cost-shock",
      "title": "/api/supply-chain/v1/get-multi-sector-cost-shock",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-multi-sector-cost-shock",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-sector-dependency",
      "title": "/api/supply-chain/v1/get-sector-dependency",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-sector-dependency",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-route-explorer-lane",
      "title": "/api/supply-chain/v1/get-route-explorer-lane",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-route-explorer-lane",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-route-impact",
      "title": "/api/supply-chain/v1/get-route-impact",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-route-impact",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-list-pipelines",
      "title": "/api/supply-chain/v1/list-pipelines",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/list-pipelines",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-pipeline-detail",
      "title": "/api/supply-chain/v1/get-pipeline-detail",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-pipeline-detail",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-list-storage-facilities",
      "title": "/api/supply-chain/v1/list-storage-facilities",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/list-storage-facilities",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-storage-facility-detail",
      "title": "/api/supply-chain/v1/get-storage-facility-detail",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-storage-facility-detail",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-list-fuel-shortages",
      "title": "/api/supply-chain/v1/list-fuel-shortages",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/list-fuel-shortages",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-fuel-shortage-detail",
      "title": "/api/supply-chain/v1/get-fuel-shortage-detail",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-fuel-shortage-detail",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-list-energy-disruptions",
      "title": "/api/supply-chain/v1/list-energy-disruptions",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/list-energy-disruptions",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-china-corridor-control-towers",
      "title": "/api/supply-chain/v1/get-china-corridor-control-towers",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-china-corridor-control-towers",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-country-vulnerabilities",
      "title": "/api/supply-chain/v1/get-country-vulnerabilities",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-country-vulnerabilities",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-get-chokepoint-dependencies",
      "title": "/api/supply-chain/v1/get-chokepoint-dependencies",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/get-chokepoint-dependencies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-supply-chain-v1-list-vulnerability-rankings",
      "title": "/api/supply-chain/v1/list-vulnerability-rankings",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/supply-chain/v1/list-vulnerability-rankings",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-thermal-v1-list-thermal-escalations",
      "title": "/api/thermal/v1/list-thermal-escalations",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/thermal/v1/list-thermal-escalations",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-get-trade-restrictions",
      "title": "/api/trade/v1/get-trade-restrictions",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/get-trade-restrictions",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-get-tariff-trends",
      "title": "/api/trade/v1/get-tariff-trends",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/get-tariff-trends",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-get-bilateral-tariff",
      "title": "/api/trade/v1/get-bilateral-tariff",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/get-bilateral-tariff",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-get-us-import-duty",
      "title": "/api/trade/v1/get-us-import-duty",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/get-us-import-duty",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-get-trade-flows",
      "title": "/api/trade/v1/get-trade-flows",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/get-trade-flows",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-get-trade-barriers",
      "title": "/api/trade/v1/get-trade-barriers",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/get-trade-barriers",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-get-customs-revenue",
      "title": "/api/trade/v1/get-customs-revenue",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/get-customs-revenue",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-trade-v1-list-comtrade-flows",
      "title": "/api/trade/v1/list-comtrade-flows",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/trade/v1/list-comtrade-flows",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-unrest-v1-list-unrest-events",
      "title": "/api/unrest/v1/list-unrest-events",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/unrest/v1/list-unrest-events",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-webcam-v1-list-webcams",
      "title": "/api/webcam/v1/list-webcams",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/webcam/v1/list-webcams",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-webcam-v1-get-webcam-image",
      "title": "/api/webcam/v1/get-webcam-image",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/webcam/v1/get-webcam-image",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-api-wildfire-v1-list-fire-detections",
      "title": "/api/wildfire/v1/list-fire-detections",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/api/wildfire/v1/list-fire-detections",
        "queryKeys": [],
        "sendJsonBody": false
      }
    }
  ],
  "leadocean-api": [
    {
      "remoteName": "get-coverage",
      "title": "Dataset coverage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/coverage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-people-search",
      "title": "Search people",
      "inputSchema": {
        "type": "object",
        "properties": {
          "keywords": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "limit": {
            "type": "integer",
            "minimum": 1,
            "maximum": 10000
          },
          "count": {
            "type": "boolean"
          },
          "cursor": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "reveal_email": {
            "type": "boolean"
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/people/search",
        "queryKeys": [
          "keywords",
          "limit",
          "count",
          "cursor",
          "reveal_email"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-companies-search",
      "title": "Search companies",
      "inputSchema": {
        "type": "object",
        "properties": {
          "limit": {
            "type": "integer",
            "minimum": 1,
            "maximum": 10000
          },
          "count": {
            "type": "boolean"
          },
          "cursor": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/companies/search",
        "queryKeys": [
          "limit",
          "count",
          "cursor"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-companies-count",
      "title": "Count companies",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/companies/count",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-companies-domain-people",
      "title": "People at one company",
      "inputSchema": {
        "type": "object",
        "properties": {
          "limit": {
            "type": "integer",
            "minimum": 1,
            "maximum": 10000
          },
          "cursor": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "domain": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "domain"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/companies/{domain}/people",
        "queryKeys": [
          "limit",
          "cursor"
        ],
        "sendJsonBody": false,
        "pathKeys": [
          "domain"
        ]
      }
    },
    {
      "remoteName": "get-v1-people-enrich",
      "title": "Enrich one person",
      "inputSchema": {
        "type": "object",
        "properties": {
          "linkedin_url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "email": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "phone": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "person_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "reveal_email": {
            "type": "boolean"
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/people/enrich",
        "queryKeys": [
          "linkedin_url",
          "email",
          "phone",
          "person_id",
          "reveal_email"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-people-phone",
      "title": "Phone numbers for one person",
      "inputSchema": {
        "type": "object",
        "properties": {
          "linkedin_url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "email": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "phone": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "person_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/people/phone",
        "queryKeys": [
          "linkedin_url",
          "email",
          "phone",
          "person_id"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-companies-enrich",
      "title": "Enrich one company",
      "inputSchema": {
        "type": "object",
        "properties": {
          "domain": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "linkedin_url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/companies/enrich",
        "queryKeys": [
          "domain",
          "linkedin_url"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v2-people-email-work",
      "title": "Current work email",
      "inputSchema": {
        "type": "object",
        "properties": {
          "linkedin_url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "email": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "phone": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "person_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v2/people/email/work",
        "queryKeys": [
          "linkedin_url",
          "email",
          "phone",
          "person_id"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v2-people-email-personal",
      "title": "Personal email",
      "inputSchema": {
        "type": "object",
        "properties": {
          "linkedin_url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "email": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "phone": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "person_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v2/people/email/personal",
        "queryKeys": [
          "linkedin_url",
          "email",
          "phone",
          "person_id"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v2-people-phone",
      "title": "Phone numbers",
      "inputSchema": {
        "type": "object",
        "properties": {
          "linkedin_url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "email": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "phone": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "person_id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v2/people/phone",
        "queryKeys": [
          "linkedin_url",
          "email",
          "phone",
          "person_id"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v2-people-reverse",
      "title": "Reverse lookup",
      "inputSchema": {
        "type": "object",
        "properties": {
          "email": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "phone": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          }
        },
        "required": [],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v2/people/reverse",
        "queryKeys": [
          "email",
          "phone"
        ],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-filters",
      "title": "List filters",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filters",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-filters-people",
      "title": "People filters",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filters/people",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-filters-companies",
      "title": "Company filters",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/filters/companies",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-enums",
      "title": "List enums",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/enums",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-enums-name",
      "title": "Find an enum value",
      "inputSchema": {
        "type": "object",
        "properties": {
          "q": {
            "type": "string",
            "minLength": 1,
            "maxLength": 500
          },
          "limit": {
            "type": "integer",
            "minimum": 1,
            "maximum": 10000
          },
          "name": {
            "type": "string",
            "enum": [
              "industry",
              "company_type",
              "employee_range",
              "funding_type",
              "job_function",
              "job_level",
              "continent",
              "sales_region",
              "country",
              "seniority",
              "email_type",
              "reachable",
              "email_status",
              "tech_category",
              "naics_sector"
            ]
          }
        },
        "required": [
          "name"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/enums/{name}",
        "queryKeys": [
          "q",
          "limit"
        ],
        "sendJsonBody": false,
        "pathKeys": [
          "name"
        ]
      }
    }
  ],
  "altgen-api": [
    {
      "remoteName": "post-v1-scraper-scan",
      "title": "Scan a page",
      "inputSchema": {
        "type": "object",
        "properties": {
          "url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          }
        },
        "required": [
          "url"
        ],
        "additionalProperties": false
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/scraper/scan",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-images-generate",
      "title": "Generate images",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "url": {
            "type": "string",
            "minLength": 1,
            "maxLength": 2000
          },
          "style": {
            "type": "string",
            "enum": [
              "terse",
              "concise",
              "direct",
              "elaborated"
            ]
          },
          "preset": {
            "type": "string",
            "enum": [
              "ecommerce",
              "real_estate",
              "food_restaurant",
              "travel_hospitality",
              "fashion",
              "art_gallery",
              "medical_healthcare",
              "news_editorial",
              "social_media",
              "technical_documentation"
            ]
          },
          "customPrompt": {
            "type": "string",
            "minLength": 1,
            "maxLength": 300
          }
        },
        "required": [
          "url"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/images/generate",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-upload-file",
      "title": "Request an upload URL",
      "inputSchema": {
        "type": "object",
        "properties": {
          "key": {
            "type": "string",
            "minLength": 1,
            "maxLength": 300
          }
        },
        "required": [
          "key"
        ],
        "additionalProperties": false
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/upload/file",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-batches",
      "title": "Create a batch",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "images": {
            "type": "array",
            "minItems": 1,
            "maxItems": 5000
          }
        },
        "required": [
          "images"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/batches",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v1-batches",
      "title": "List batches",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/batches",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-batches-id",
      "title": "Read a batch",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/batches/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "post-v1-batches-id-retry-failed",
      "title": "Retry failed batch images",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/batches/{id}/retry-failed",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v1-images",
      "title": "List images",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/images",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-images-id",
      "title": "Read one image",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/images/{id}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "patch-v1-images-id",
      "title": "Update one image",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": true
      },
      "effect": "write",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "PATCH",
        "path": "/v1/images/{id}",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "delete-v1-images-id",
      "title": "Delete one image",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "write",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "DELETE",
        "path": "/v1/images/{id}",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "post-v1-images-id-retry",
      "title": "Retry one image",
      "inputSchema": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "id"
        ],
        "additionalProperties": false
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/images/{id}/retry",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "id"
        ]
      }
    },
    {
      "remoteName": "get-v1-export",
      "title": "Export images",
      "inputSchema": {
        "type": "object",
        "properties": {
          "format": {
            "type": "string",
            "minLength": 1,
            "maxLength": 40
          }
        },
        "required": [
          "format"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/export",
        "queryKeys": [
          "format"
        ],
        "sendJsonBody": false
      }
    }
  ],
  "socialclaw-api": [
    {
      "remoteName": "get-health",
      "title": "/health",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": true,
      "api": {
        "method": "GET",
        "path": "/health",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-v1-keys-validate",
      "title": "/v1/keys/validate",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/keys/validate",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v1-me-usage",
      "title": "/v1/me/usage",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/me/usage",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-workspace-health",
      "title": "/v1/workspace/health",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/workspace/health",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-jobs",
      "title": "/v1/jobs",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/jobs",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-v1-connections-start",
      "title": "/v1/connections/start",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/connections/start",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v1-connections",
      "title": "/v1/connections",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/connections",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-connections-health",
      "title": "/v1/connections/health",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/connections/health",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-connections-connectionId",
      "title": "/v1/connections/{connectionId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "connectionId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "connectionId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/connections/{connectionId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "connectionId"
        ]
      }
    },
    {
      "remoteName": "get-v1-accounts",
      "title": ", , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/accounts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-accounts-capabilities",
      "title": ", , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/accounts/capabilities",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-accounts-accountId-capabilities",
      "title": ", , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "accountId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/accounts/{accountId}/capabilities",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "accountId"
        ]
      }
    },
    {
      "remoteName": "get-v1-accounts-accountId-settings",
      "title": ", , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "accountId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/accounts/{accountId}/settings",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "accountId"
        ]
      }
    },
    {
      "remoteName": "get-v1-accounts-accountId-actions",
      "title": ", , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "accountId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/accounts/{accountId}/actions",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "accountId"
        ]
      }
    },
    {
      "remoteName": "post-v1-accounts-accountId-actions-actionId",
      "title": ", , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "accountId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "actionId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "accountId",
          "actionId"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/accounts/{accountId}/actions/{actionId}",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "accountId",
          "actionId"
        ]
      }
    },
    {
      "remoteName": "delete-v1-accounts-accountId",
      "title": ", , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "accountId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "accountId"
        ],
        "additionalProperties": true
      },
      "effect": "write",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "DELETE",
        "path": "/v1/accounts/{accountId}",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "accountId"
        ]
      }
    },
    {
      "remoteName": "get-v1-posts",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/posts",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "get-v1-posts-postId",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {
          "postId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "postId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/posts/{postId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "postId"
        ]
      }
    },
    {
      "remoteName": "get-v1-posts-postId-attempts",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "properties": {
          "postId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "postId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/posts/{postId}/attempts",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "postId"
        ]
      }
    },
    {
      "remoteName": "post-v1-posts-postId-reconcile",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "postId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "postId"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/posts/{postId}/reconcile",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "postId"
        ]
      }
    },
    {
      "remoteName": "post-v1-posts-validate",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/posts/validate",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-posts-apply",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/posts/apply",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-posts-postId-retry",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "postId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "postId"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/posts/{postId}/retry",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "postId"
        ]
      }
    },
    {
      "remoteName": "delete-v1-posts-postId",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "postId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "postId"
        ],
        "additionalProperties": true
      },
      "effect": "write",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "DELETE",
        "path": "/v1/posts/{postId}",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "postId"
        ]
      }
    },
    {
      "remoteName": "post-v1-posts-postId-delete",
      "title": ", , , , , ,",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "postId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "postId"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/posts/{postId}/delete",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "postId"
        ]
      }
    },
    {
      "remoteName": "get-v1-runs-runId",
      "title": "/v1/runs/{runId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "runId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "runId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/runs/{runId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "runId"
        ]
      }
    },
    {
      "remoteName": "get-v1-runs-runId-status",
      "title": "/v1/runs/{runId}/status",
      "inputSchema": {
        "type": "object",
        "properties": {
          "runId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "runId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/runs/{runId}/status",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "runId"
        ]
      }
    },
    {
      "remoteName": "get-v1-runs-runId-campaign",
      "title": "/v1/runs/{runId}/campaign",
      "inputSchema": {
        "type": "object",
        "properties": {
          "runId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "runId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/runs/{runId}/campaign",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "runId"
        ]
      }
    },
    {
      "remoteName": "get-v1-runs-runId-table",
      "title": "/v1/runs/{runId}/table",
      "inputSchema": {
        "type": "object",
        "properties": {
          "runId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "runId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/runs/{runId}/table",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "runId"
        ]
      }
    },
    {
      "remoteName": "post-v1-runs-runId-publish",
      "title": "/v1/runs/{runId}/publish",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "runId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "runId"
        ],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/runs/{runId}/publish",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "runId"
        ]
      }
    },
    {
      "remoteName": "get-v1-assets",
      "title": "/v1/assets",
      "inputSchema": {
        "type": "object",
        "properties": {},
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/assets",
        "queryKeys": [],
        "sendJsonBody": false
      }
    },
    {
      "remoteName": "post-v1-assets-upload",
      "title": "/v1/assets/upload",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/assets/upload",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-assets-import",
      "title": "/v1/assets/import",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/assets/import",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v1-assets-assetId",
      "title": "/v1/assets/{assetId}",
      "inputSchema": {
        "type": "object",
        "properties": {
          "assetId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "assetId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/assets/{assetId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "assetId"
        ]
      }
    },
    {
      "remoteName": "post-v1-assets",
      "title": "/v1/assets",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/assets",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "delete-v1-assets-assetId",
      "title": "/v1/assets/{assetId}",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {
          "assetId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "assetId"
        ],
        "additionalProperties": true
      },
      "effect": "write",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "DELETE",
        "path": "/v1/assets/{assetId}",
        "queryKeys": [],
        "sendJsonBody": true,
        "pathKeys": [
          "assetId"
        ]
      }
    },
    {
      "remoteName": "post-v1-campaigns-preview",
      "title": "/v1/campaigns/preview",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/campaigns/preview",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "post-v1-analytics-refresh",
      "title": "before reading native stats",
      "inputSchema": {
        "type": "object",
        "maxProperties": 40,
        "properties": {},
        "required": [],
        "additionalProperties": true
      },
      "effect": "unknown",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "POST",
        "path": "/v1/analytics/refresh",
        "queryKeys": [],
        "sendJsonBody": true
      }
    },
    {
      "remoteName": "get-v1-analytics-posts-postId",
      "title": "before reading native stats",
      "inputSchema": {
        "type": "object",
        "properties": {
          "postId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "postId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/analytics/posts/{postId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "postId"
        ]
      }
    },
    {
      "remoteName": "get-v1-analytics-accounts-accountId",
      "title": "before reading native stats",
      "inputSchema": {
        "type": "object",
        "properties": {
          "accountId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "accountId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/analytics/accounts/{accountId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "accountId"
        ]
      }
    },
    {
      "remoteName": "get-v1-analytics-runs-runId",
      "title": "before reading native stats",
      "inputSchema": {
        "type": "object",
        "properties": {
          "runId": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          }
        },
        "required": [
          "runId"
        ],
        "additionalProperties": false
      },
      "effect": "read",
      "approvedForHarmlessTest": false,
      "api": {
        "method": "GET",
        "path": "/v1/analytics/runs/{runId}",
        "queryKeys": [],
        "sendJsonBody": false,
        "pathKeys": [
          "runId"
        ]
      }
    }
  ]
};
export function documentedRestTools(id: string): DocumentedRestTool[] { return TOOLS[id] ?? []; }
