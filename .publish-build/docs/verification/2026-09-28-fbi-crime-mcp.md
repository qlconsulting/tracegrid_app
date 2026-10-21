# FBI Crime Data MCP — September 28, 2026

The owner supplied the `com.olyport/fbi-crime` registry manifest (version `1.1.0`) and requested a connection without API secrets.

## Saved integration

| Property | Verified value |
| --- | --- |
| Display name | FBI Crime Data |
| TraceGrid provider | `fbi-crime-mcp` |
| Connection ID | `provider_fbi-crime-mcp` |
| Endpoint | `https://mcp.olyport.com/fbi-crime/mcp` |
| Transport | Streamable HTTP |
| Authentication | None; empty credential headers |
| Administrator credential status | No secret required |
| Connection health | Connected |
| Current available tool contracts | 4 |
| Saved check time | `2026-09-28T18:25:08.457Z` |
| Server-reported identity | `fbi-crime`, version `1.26.0` |

The manifest version and the server-reported runtime version are recorded separately. The host is OlyPort, serving FBI UCR/Crime Data Explorer data; it is not an FBI-operated endpoint.

The four discovered contracts are:

| Tool | Purpose | Input-schema SHA-256 |
| --- | --- | --- |
| `get_state_crime_estimates` | State crime estimates over a year range | `35222e6f0f6fb6331daab470ec817e918aca188d13803461707fc4503d6f58d7` |
| `get_national_crime_estimates` | National crime estimates over a year range | `eda631a2fca14a1e1bf27fcda6d81cc4777ba50e8bf2ce8c3705be9658f3fdbe` |
| `get_state_arrests` | State arrest statistics by offense category | `f2911b554ca776ebff4e48b56c136bde42038b6a8110b72923529ae2bb0f1c86` |
| `compare_state_crime` | Compare crime estimates across states for one year | `327e6f52e0eb2d1182ddeefc663c485ec67eada786e3813657a4cc38719d44de` |

## Setup and boundaries

A preliminary discovery at `2026-09-28T18:20:12.363Z` used the existing DNS-checked HTTPS transport with no credential headers and performed only initialization, initialized notification, stream connection and `tools/list`. No `tools/call` was permitted by that inspection helper.

After adding the fixed provider to the public-server catalog, the normal chosen-administrator APIs installed the connection and performed its explicit connection check. This saved the approved origin, connection and four discovered tool schemas. A real Preview browser verified the FBI Crime Data card shows **Connected**, **No secret required**, and **4 current tool contracts**.

The provider is keyless in both credential resolution and the administrator status projection. It does not request a Teable secret grant. Transport remains bound to the exact registered origin and `/fbi-crime/mcp` path; another service on the same OlyPort host is not implicitly authorized. Incoming credential headers are not inherited.

Discovery retains `effect: unknown` and `approvedForHarmlessTest: false` for all four tools. No permission was broadened based on names or descriptions. Existing mission, learning, argument, endpoint and task-approval checks still govern execution.

Before/after verification confirmed:

- Other saved connections and tools were identical.
- All eleven protected registry fields were identical: active mission, grants, cognitive runs, Conductor runs, source retrievals, agents, missions, tasks, invocations, evidence and handoffs.
- No tool grant was added and **zero crime-data tool calls** ran.
- No API key or OAuth token was requested, stored or transmitted.

## Validation and limits

- **220 tests passed across 25 files**, including all seven governance locks, MCP/runtime behavior, public-provider credential handling, administrator/customer boundaries and source-recovery protections.
- Added assertions cover the exact FBI endpoint, no secret/grant lookup, no invented tools during installation, keyless administrator status and refusal of another path on the same host.
- **Four changed code files passed ESLint**; `git diff --check` passed.
- The generated integration guide's prior owner-governance and role guidance was restored byte-for-byte from `b61442d`; no locked algorithm, hash or approval ledger changed.
- A new full-project type check was not run for this catalog-only addition. The prior task recorded 20 baseline diagnostics.

The schemas default to 2015–2023 for range queries and 2022 for comparisons. These defaults do not establish complete coverage or latest-year availability. Data accuracy, upstream responses and endpoint-specific usage limits were not tested because no data tool was invoked. The public OlyPort site advertises a general free tier; no endpoint-specific unlimited-use claim is made.

The connection is durably saved and verified in Preview. New provider support is saved in app code but **not published** by this request; the last confirmed public release remains version 126. A publication is needed before the public runtime can use this new provider definition.
