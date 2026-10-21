# Client controls and direct provider execution

## Result

Clients can review mission requirements, participating agents, collected material and the current plan. They cannot add or configure connections, choose tools, grant permissions, or run an individual agent task from the interface. Connection management is restricted to the chosen administrator, and connection catalogs are excluded from customer registry responses.

The active provider execution path uses credentials granted directly to this TraceGrid app. It has no Netlify worker fallback. Adding an app secret and refreshing the catalog do not create, enable, check or discover a connection.

## Source reviewed

Work began from `86c8c28e32a82cce949785268bf188a3094a84e3`, the version 113 release. The managed export matched that application source. Cursor's available conversation still contained 1,313 messages and reported additional catalog/router/provider work; that newer implementation was not present in managed source. This change does not claim to merge those branches or independently establish GitHub's current main/PR state. The existing mission workflow continues allocating authorized tools; the interface does not require clients to select them.

No governed source, approval ledger, lock hash or runtime fingerprint was changed. The existing Tool Mapping table and its natural agent associations remain intact. Admin now also displays a read-only natural-alignment reference instead of manual tool-grant and test-tool pickers.

## Access and presentation

- Admin navigation defaults to hidden, and the Admin page verifies the chosen administrator email as well as the role.
- `/api/runtime` authenticates reads and returns customer-safe readiness and owned activity. Browser configuration/execution commands require administrator access. The runtime service and provider setup also enforce authorization.
- Customer registry and mission views omit catalogs, grants, bindings, tool identifiers, agent implementation artifacts, and raw diagnostics. Authoritative saved records remain unchanged. Original quoted evidence is retained.
- Mission plan review retains the real revision/digest and explicit owner acceptance. Customers see agent assignments and source categories. They no longer see tool names or choose tools.
- The Agents page has no individual Run Task button or retry-policy controls. Shared evidence/result displays render readable material rather than raw JSON.
- Exact action approvals remain. Readable task details are shown to clients; a task whose details contain code or private technical information remains paused for administrator review. No approval is inferred from a plan discussion or catalog refresh.

## Source provenance

Customer source retrieval returns an opaque receipt and actual agent participation, without the internal provider, connection or tool identifiers. Saved workspace and intake responses also project older full source receipts into this representation.

Mission submission still requires a settled successful retrieval owned by the same caller. The receipt, exact source content, coverage and participant details must match that saved record. Altered receipts/content/participants and foreign owners are rejected. Earlier complete provenance remains supported without rewriting retrieval history. Retrieval continues to be distinct from validation and QA.

## Connections and transport

All 23 keyed catalog entries now have explicit direct app-secret mappings. These include MiroMiro, rtrvr, Notte, SiteBeacon, Rival Ads, Tracetify and ViralSky in addition to the previously direct integrations. The mappings preserve existing aliases, including `RIVAL_ADDS_API_KEY` and `SIGHT_BEACON_API_KEY`. A missing/revoked grant fails closed; no alternate account or worker is used. OAuth-only services retain their separate OAuth authentication.

Provider destinations and authentication headers stay server-side. Direct API requests are checked against their reviewed contracts, MCP protocol operations are bounded, and rtrvr agent execution retains disabled account tooling/cookie reuse and its credit ceiling. The rtrvr account check reads credits directly at its reviewed MCP endpoint. A lost direct response remains indeterminate with no automatic retry or fallback.

The legacy worker snapshot and its compatibility tests remain in the repository, but active adapters, credential resolution and provider setup no longer import or invoke it. No Netlify resources or stored credentials were deleted or rotated.

Admin's **Refresh catalog** performs a read. **Add connection** and **Test connection** are separate explicit actions. The old bulk Netlify sync endpoint/action is disabled, and its settings panel is removed from the integrations screen.

The catalog now has 29 options, including the newly verified PixelDrive MCP option. Its official documentation specifies `https://pixeldrive.pro/mcp`, Streamable HTTP and the same Bearer API token used by its REST API: <https://pixeldrive.pro/docs/mcp>.

Additional granted credentials appear under **Granted credentials awaiting a reviewed connection**. They are not presented as working MCP servers. Some providers have separate REST/API and OAuth authentication, and some endpoints or exact product identities remain unverified. Credential availability alone does not establish a working connection. None of these options was automatically connected or tested.

## Verification

- Full relevant runtime, mission, intake, source, storage, session, OAuth and cancellation suite: **460 tests across 53 files passed**.
- All four governance locks passed within that suite.
- Focused customer evidence-projection assertions passed after the final quoted-text preservation adjustment.
- Actual-component Chromium checks: **13 groups passed** — three client/admin control groups (including desktop/mobile source participation), five source status groups, three long-source groups and two preparation-recovery groups.
- The actual runtime route was exercised with controlled authenticated customer/admin identities: customers receive filtered reads and 403 responses for configuration/manual execution. The actual mission and intake handlers retain ownership, receipt and acceptance checks.
- Direct transport tests verify destinations, app grant lookup, headers, reviewed operation boundaries, uncertainty, no fallback and no automatic setup. These use controlled provider responses, not production provider calls.
- Scoped lint passed for **40 source/test files**; final focused lint and whitespace checks passed.
- TypeScript still reports the same **28 pre-existing diagnostics**, with none in the changed application code. A clean project-wide typecheck is not claimed.
- The managed Preview login returned HTTP 200. Browser component harnesses are not native authenticated production end-to-end evidence.

No production mission, provider connection, grant, external task or learning record was created by this verification. This request saves code for Preview; it does not publish a new release. The last verified published release remains version 113 until a separately authorized publication.
