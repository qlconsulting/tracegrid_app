# Axiom Forge — inline copy in TraceGrid

This folder is a byte-for-byte copy of the Axiom Forge Teable application (Teable base `bsefETWqluitbiLBUXL`, app id `appShWQa1KB8GTxHpE1`, version 15). The copy exists so TraceGrid can run Axiom Forge organically without depending on a live API connection to a separate Teable-hosted app.

- **Source of truth:** the Axiom Forge Teable app, version 15 (fetched via `GET /api/base/bsefETWqluitbiLBUXL/app/appShWQa1KB8GTxHpE1/files`).
- **File count:** 148 files, ~1.05 MB.
- **Top-level entries preserved as-is:** `README.md`, `teable.md`, `package.json`, `next.config.mjs`, `eslint.config.mjs`, `postcss.config.mjs`, `tsconfig.json`, `components.json`, `app/`, `components/`, `hooks/`, `lib/`, `docs/`, `public/`, `schema/`, `scripts/`.

## Status

TraceGrid calls the prompt generator and the agent generator in-process through `lib/tracegrid/conductor/axiom-organic.ts`. That module imports `axiom-forge/app/api/ai/generation.ts` only. See `README-greenlight.md`.

## Greenlight scope

Only two Axiom Forge features are greenlit for TraceGrid execution:

1. **Prompt generator** — `generateAi({ action: 'final', mode: 'prompt', state })`.
2. **Agent generator** — `generateAi({ action: 'final', mode: 'agent', state })`.

Every other Axiom Forge feature that ships in this folder stays dark for TraceGrid callers. The copied HTTP routes are not fetched. Enabling any additional feature requires an explicit, owner-approved change under a new branch.

## Local deviations

- `docs/agent-api.md` line 3 reads "No external initiation, identifier, credential, or dependency is required." instead of naming a separate application. Owner instruction, 2026-09-27: TraceGrid code must not mention that application. Make the same change in the Axiom Forge app, or a refresh will restore the original sentence.

## Non-goals for this copy

- Do not modify the copied Axiom Forge sources except through an owner-approved refresh from the Teable app. `NOTICE.md` and `README-greenlight.md` are TraceGrid notes, not part of the upstream app.
- Do not import any file under this folder from `lib/tracegrid/`, `components/tracegrid/`, `automation/`, or `src/localization_sandbox/` except `axiom-forge/app/api/ai/generation.ts`, and only from `lib/tracegrid/conductor/axiom-organic.ts`.
- Do not enable any Axiom Forge feature outside the greenlight scope above without owner approval.

## How to refresh this copy

Re-run the fetch:

```
curl -H "Authorization: Bearer $TEABLE_APP_TOKEN" \
     -H "Accept-Encoding: identity" \
     "$TEABLE_API_URL/api/base/bsefETWqluitbiLBUXL/app/appShWQa1KB8GTxHpE1/files" \
  | python3 <unpack script>
```

The unpack script mirrors each entry's `path` under `axiom-forge/`. The refresh is a pull-only operation; it does not push local changes back to the Axiom Forge Teable app.
