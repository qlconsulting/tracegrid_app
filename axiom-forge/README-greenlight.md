# Axiom Forge greenlight for TraceGrid

TraceGrid runs two Axiom Forge generators in-process. It does not call the published app (`https://appshwqa1kb8gtxhpe1.teable.app`) or a sandbox hostname.

| Generator | Call | Module |
| --- | --- | --- |
| Prompt generator | `generateAi({ action: 'final', mode: 'prompt', state })` | `axiom-forge/app/api/ai/generation.ts` via `lib/tracegrid/conductor/axiom-organic.ts` |
| Agent generator | `generateAi({ action: 'final', mode: 'agent', state })` | same module, used by `conductorClients.artifacts` |

Intake prompt generation (`lib/tracegrid/intake/axiom.ts`) and per-run agent specifications (`lib/tracegrid/conductor/clients.ts`) are the only TraceGrid callers.

## Dark for TraceGrid callers

These stay in the copied tree and are not mounted or fetched by TraceGrid:

- `app/api/beacon/route.ts` — page-view beacon
- `app/api/ai/route.ts` — HTTP prompt route, including `section`, `analysis`, and `reverse`
- `app/api/agents/specifications/route.ts` — HTTP agent route (the generator itself is called in-process, not over HTTP)
- Every other file under `axiom-forge/app`, `components`, `hooks`, `lib`, `docs`, `public`, `schema`, and `scripts`

`assertOrganicAxiomRequest` rejects any action other than `final` and any mode other than `prompt` or `agent`.

Enabling another Axiom Forge feature for TraceGrid needs an owner-approved change on a new branch.
