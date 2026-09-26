# AxiomForge agent specification API

AxiomForge independently supplies agent specifications. TraceGrid owns mission execution, provenance, and learning. No StratSight initiation, identifier, credential, or dependency is required.

## Machine endpoint and authentication

```text
GET  <current AxiomForge origin>/api/agents/specifications
POST <current AxiomForge origin>/api/agents/specifications
Authorization: Bearer <TraceGrid's AXIOM_FORGE_API_KEY>
```

The exact machine path is `/api/agents/specifications`. Both methods require the same bearer credential. TraceGrid must send its existing `AXIOM_FORGE_API_KEY` from server-side code only. Do not put it in URLs, browser code, `NEXT_PUBLIC_*` variables, request state, model prompts, reports, or logs. `x-api-key` is not accepted as an incoming substitute.

AxiomForge reads the existing server-only `AXIOMFORGE_TRACEGRID_KEY_SHA256` binding. It computes SHA-256 over the incoming key's UTF-8 bytes and compares the 32-byte digest with the configured 64-character hexadecimal verifier using Node's constant-time `timingSafeEqual`. It does not store or forward the caller key. Missing or malformed verifier configuration fails closed with HTTP 503. With a valid verifier configured, missing, malformed, and incorrect bearer credentials return HTTP 401 with a `WWW-Authenticate: Bearer realm="AxiomForge"` challenge.

All machine responses use `Cache-Control: no-store`. Neither credentials nor their hashes are returned or logged. Machine generation errors are generic; upstream response bodies are not exposed. No key records or credential bindings are changed by this implementation.

### Preview address status

Verified on 2026-09-25: the current working public Preview origin is:

```text
https://857c6883-7db4-4288-a68b-3d95e9456781-3000.sandbox.teable.ai
```

The exact TraceGrid machine endpoint is:

```text
https://857c6883-7db4-4288-a68b-3d95e9456781-3000.sandbox.teable.ai/api/agents/specifications
```

The supported platform restart-preview had created this sandbox, but its workspace contained only the framework baseline, so Next.js returned HTML 404s. Restoring the saved 144-file app snapshot into the active app workspace and installing its saved dependencies restored the UI and API routes. No additional sandbox restart or publication was needed. Application code, authentication boundaries, credential bindings, and AI configuration were preserved.

Both `http://127.0.0.1:3000` and the public Preview origin above passed these nonbillable checks:

| Request | Local | Public Preview | Result |
| --- | --- | --- | --- |
| `GET /` | 200 | 200 | AxiomForge HTML UI |
| `OPTIONS /api/ai` | 204 | 204 | `Allow: OPTIONS, POST` |
| `GET /api/agents/specifications`, no credential | 401 | 401 | JSON `{ "error": "Unauthorized" }` |
| `GET /api/agents/specifications`, deliberately incorrect bearer fixture | 401 | 401 | JSON `{ "error": "Unauthorized" }` |

Preview addresses can change after sandbox replacement. Discover the current AxiomForge Preview origin from app metadata and append `/api/agents/specifications`. A framework HTML 404 is not an authentication response; the machine handler returns JSON.

TraceGrid independently verified this public Preview at **2026-09-25T17:03:35.992Z**, as reported by the user:

| TraceGrid check | Result |
| --- | --- |
| Authenticated `GET /api/agents/specifications` using its existing app-granted `AXIOM_FORGE_API_KEY` | HTTP 200, `application/json`, `{ "ready": true }` |
| Missing and deliberately incorrect bearer credentials | JSON 401 with the Bearer challenge |
| Actual `conductorClients.preflight` | Empty blocker list |

TraceGrid used its existing server-side credential without sharing or changing it. No generation or mission ran. This independent check confirms live authenticated readiness in addition to the restoration's local/public reachability checks and offline contract tests.

## Nonbillable readiness

Send authenticated `GET /api/agents/specifications` without a request body.

When both existing `TEABLE_AI_API_BASE_URL` and `TEABLE_AI_API_KEY` environment values are nonempty, HTTP 200:

```json
{ "ready": true }
```

If either AI environment value is unavailable or blank, HTTP 503:

```json
{ "ready": false }
```

Authentication always runs first. A missing/malformed verifier instead returns the generic 503 error described below. Readiness reads configuration only; it does not contact the gateway, fetch the model catalog, check credit balance, generate an artifact, or execute a mission. `ready: true` confirms local configuration, not upstream availability, model eligibility, or credit sufficiency.

TraceGrid server-side readiness example (the origin is configuration owned by TraceGrid):

```ts
import "server-only"

const origin = process.env.AXIOMFORGE_BASE_URL
const key = process.env.AXIOM_FORGE_API_KEY
if (!origin || !key) throw new Error("AxiomForge client is not configured")

const response = await fetch(new URL("/api/agents/specifications", origin), {
  method: "GET",
  headers: { Authorization: `Bearer ${key}` },
  cache: "no-store",
  redirect: "error",
})
if (!response.ok) throw new Error(`AxiomForge readiness failed (${response.status})`)
const { ready } = await response.json()
```

Use the same header for POST. Do not print the fetch options or credential values.

## Specification request

Send `POST /api/agents/specifications` with bearer authentication and `Content-Type: application/json`:

```json
{
  "action": "final",
  "mode": "agent",
  "state": {
    "identity": {
      "role": "Research analyst"
    }
  }
}
```

Only these three top-level fields are accepted. `action` must be `"final"`, `mode` must be `"agent"`, and `state` must be a JSON object. Supply the completed AxiomForge agent state; the example is abbreviated. The existing sections are defined in `app/axiom/store/agentState.js`. Section, prompt, analysis, and reverse requests are not accepted on the machine endpoint.

Authentication happens before content-type checks, content-length checks, or body reads. The body is limited to **65,536 bytes (64 KiB)** of UTF-8 JSON, including whitespace. The limit is enforced while streaming, including when Content-Length is absent or understates the actual size. Malformed JSON and invalid UTF-8 are rejected before any AI request.

Authenticated valid POST requests invoke the shared existing generation implementation in `app/api/ai/generation.ts`. It selects only Teable-credit models (`isInstance === true`), preserves the existing prompts and billing behavior, and uses AxiomForge's own server-side `TEABLE_AI_API_KEY` for gateway headers. The incoming bearer key and its verifier never enter gateway headers or prompts. POST generation can consume Teable credits; it is not a readiness probe. No live generation was performed during this repair.

## Successful specification response

HTTP 200, preserving the existing response contract:

```json
{
  "data": {
    "system": "Agent system prompt text",
    "doctrine": "Behavioral and operational doctrine text",
    "spec": "Structured agent specification text"
  },
  "model": "<selected Teable-credit model identifier>"
}
```

The generator requests these artifacts as plain-text strings. As with the existing browser API, it parses the model's JSON without performing full output schema validation. TraceGrid should validate the response shape before consuming it. No mission is executed by AxiomForge.

## Status codes

| Status | Meaning | Response |
| --- | --- | --- |
| 200 | Authenticated readiness with AI configured | `{ "ready": true }` |
| 200 | Specification generated | `{ "data": { "system": "…", "doctrine": "…", "spec": "…" }, "model": "…" }` |
| 401 | Missing, malformed, or incorrect bearer credential | `{ "error": "Unauthorized" }` |
| 400 | Malformed JSON, invalid length, or unsupported request shape | `{ "error": "<fixed validation message>" }` |
| 413 | Body exceeds 64 KiB | `{ "error": "Request body exceeds 64 KiB" }` |
| 415 | POST content type is not application/json | `{ "error": "Content-Type must be application/json" }` |
| 503 | Verifier unavailable or malformed | `{ "error": "Machine API unavailable" }` |
| 503 | Authenticated GET, AI configuration unavailable | `{ "ready": false }` |
| 503 | Authenticated valid POST, AI configuration unavailable | `{ "error": "Agent generation unavailable" }` |
| 502 | Model selection, gateway, or generation failure | `{ "error": "Agent specification generation failed" }` |

The existing `/api/ai` browser endpoint and standalone UI workflows remain available with their previous behavior. `/api/ai` does not gain bearer authentication as part of this change; this implementation secures the dedicated machine endpoint, not every generation path. TraceGrid must use `/api/agents/specifications` for the authenticated machine contract.

## Verification

Run from the app root:

```sh
node scripts/verify-agent-api.cjs
```

The checks run the actual handlers and Node crypto with fixture credentials and mocked gateway responses, with no real network access. They cover:

- GET and POST rejection of missing, incorrect, and malformed credentials before body access.
- Missing and malformed verifier configuration failing closed.
- Correct keyed readiness with configured and missing/blank AI environment, making zero gateway calls.
- Valid keyed POST returning exactly `data.system`, `data.doctrine`, `data.spec`, and `model` through the shared generator.
- Media type, request shape, malformed JSON/UTF-8, declared and streamed body limits, and the 64 KiB boundary.
- No caller key or verifier in gateway headers/prompts, responses, or machine logs, including simulated upstream errors.
- Teable-credit-only model selection and preservation of existing browser agent and prompt generation.

On 2026-09-25, the local and public Preview checks in the table above passed using GET and OPTIONS only. The existing offline suite also passed authenticated readiness and specification POST contracts using fixture credentials and mocked generation. The original TraceGrid key and the bound verifier were not retrieved, printed, rotated, overwritten, or rebound during restoration. Grant metadata confirms that the existing verifier binding remains present. TraceGrid's independently reported check at 2026-09-25T17:03:35.992Z confirms successful live authentication with its original key and an empty conductor preflight blocker list. No live generation POST or mission was run.

The changed API files pass targeted TypeScript and ESLint checks. Repository-wide TypeScript checking is blocked by pre-existing unresolved `cn` imports in scaffold UI components and a type mismatch in the platform-owned `lib/credentials.ts`; these files were not changed.
