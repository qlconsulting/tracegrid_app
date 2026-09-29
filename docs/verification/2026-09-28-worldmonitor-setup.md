# World Monitor MCP setup check — September 28, 2026

The owner explicitly requested setup of `https://worldmonitor.app/mcp`.

## Verified configuration

A read-only request through TraceGrid's normal administrator API found the existing connection:

- Provider: World Monitor MCP (`worldmonitor`)
- Saved connection: `provider_worldmonitor`, revision 1, enabled
- Endpoint: `https://worldmonitor.app/mcp`
- Transport: Streamable HTTP
- Health: **Not configured**
- Last discovery: none; current tool contracts: **0**
- Authentication route: app-granted `WORLDMONITOR_API_KEY`, sent server-side as `X-WorldMonitor-Key`

The app's credential-binding inventory contains no `WORLDMONITOR_API_KEY` grant. The connection does not contain an OAuth token. Searching available managed connectors did not identify a World Monitor connector.

## Official requirements

The current [quickstart](https://www.worldmonitor.app/docs/mcp-quickstart) and [server card](https://worldmonitor.app/.well-known/mcp/server-card.json) distinguish API-plan keys from OAuth access tokens. API Starter, API Business and API Enterprise support API keys; Pro uses OAuth. Anonymous catalog access is separate from successful authenticated initialization. Most data tools require subscription entitlements. The documented anonymous `get_sources` exception does not authorize other tools or establish paid-data access.

TraceGrid's supplied World Monitor connection currently implements the API-key route. It does not offer interactive World Monitor OAuth sign-in. No subscription or entitlement was inferred from the endpoint or from the public catalog.

## Blocker and next step

A secure credential card for `WORLDMONITOR_API_KEY` was shown and **cancelled**. No credential was stored, no key value entered chat/source, and no immediate replacement card was requested. The existing connection was retained without mutation.

To complete this route, the owner must grant the API key through the secure app credential interface under `WORLDMONITOR_API_KEY`. Then run the normal administrator connection check to verify initialization and `tools/list`, report the actual discovered contracts, and confirm published runtime credential availability. If the owner prefers OAuth, that authentication path needs explicit selection and implementation/review before it can be used.

No World Monitor provider tool was invoked, no subscription operation was performed, no tool permission was granted, and no mission or learning record was changed. Setup remains pending authentication; this report does not claim a Connected status or a successful discovery. No publication was performed for this setup request.
