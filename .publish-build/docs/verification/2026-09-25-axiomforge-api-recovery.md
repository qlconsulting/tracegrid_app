# AxiomForge API connection recovery — 2026-09-25

TraceGrid's existing AxiomForge API connection is working again in Preview. At `2026-09-25T17:03:35.992Z`, the authenticated readiness endpoint returned HTTP 200 with `{ "ready": true }`, and TraceGrid's actual `conductorClients.preflight()` returned an empty blocker list. Missing and incorrect credentials returned HTTP 401.

## Reported failure and cause

The supplied screenshot showed the saved `Iran Test` mission blocked with:

> AxiomForge’s agent API is not available. Restore its standalone app and authenticated agent route before generating specifications.

A live check reproduced that failure. Both required credential bindings existed: TraceGrid's `AXIOM_FORGE_API_KEY` and AxiomForge's `AXIOMFORGE_TRACEGRID_KEY_SHA256`. The TraceGrid key was loaded in its runtime; no configuration blocker was reported.

The platform's AxiomForge Preview discovery returned sandbox `e2c0a12c-a3b1-49bf-aff2-d2b96cf3fee9`. Its API response was HTTP 404, plain text, with `OpenSandbox Ingress: sandbox not found`. This failed before reaching the API's authentication code.

The supported Preview restart created sandbox `857c6883-7db4-4288-a68b-3d95e9456781`, but the replacement initially served Next.js HTML 404s for `/`, `/api/ai`, and `/api/agents/specifications`. The saved AxiomForge snapshot contained 144 application files, including all three routes. The AxiomForge builder confirmed that the replacement workspace contained only the framework baseline and restored the saved application files and dependencies while preserving the environment and credential bindings.

## Recovery scope

The restoration was handled in the AxiomForge app (`appShWQa1KB8GTxHpE1`) through its existing builder, generation `cmmuPu3qL1ngjTwgvZd`. TraceGrid's application code, credential bindings, mission history, and agent settings were not changed. No credential value or verifier was printed, recorded in this report, rotated, or rebound. The configured historical Preview origin was not overwritten; TraceGrid's existing discovery logic resolves the current Preview origin.

Current verified Preview origin:

`https://857c6883-7db4-4288-a68b-3d95e9456781-3000.sandbox.teable.ai`

The origin is a temporary Preview address. TraceGrid obtains the active address from the platform rather than treating this value as permanent.

## Nonbillable live verification

All requests used `GET /api/agents/specifications`; none requested artifact generation.

| Request | Result |
| --- | --- |
| Existing TraceGrid app-granted Bearer credential | HTTP 200, `application/json`, `{ "ready": true }` |
| No credential | HTTP 401, `{ "error": "Unauthorized" }` |
| Deliberately incorrect fixture credential | HTTP 401, `{ "error": "Unauthorized" }` |
| Authentication challenge for rejected credentials | `Bearer realm="AxiomForge"` |
| TraceGrid configuration blockers | `[]` |
| Actual TraceGrid AxiomForge preflight blockers | `[]` |

The valid key was supplied only through TraceGrid's existing destination-bound server transport. These checks establish endpoint reachability, correct authentication, and AxiomForge's local AI configuration. They do not exercise a paid model call, upstream credit/model eligibility, or full mission execution.

Three focused existing tests passed: mandatory learning failure prevents AxiomForge/provider execution; unavailable AxiomForge readiness blocks work before generation or collection; API keys remain confined to authorization headers and are not included in validation errors.

## Saved mission remains historical

A read-only authenticated inspection confirmed:

- Mission: `Iran Test`.
- Run: `conductor_bd40760f-7440-4a7f-802a-97a16cbdaed3`.
- Status: `blocked`; execution: `terminal`.
- Lifecycle: `Blocked`, `ended: true`.
- Persisted, ended, and workspace-reset time: `2026-09-25T16:50:28.149Z` (9:50:28 AM America/Los_Angeles).

That saved error describes the failed attempt before recovery. Refreshing its status does not launch it again. No mission was advanced, replanned, replayed, or started during this connection verification. No production publication or deployment was requested or performed by TraceGrid.
