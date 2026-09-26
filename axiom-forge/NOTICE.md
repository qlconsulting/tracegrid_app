# Axiom Forge — inline copy in TraceGrid

This folder is a byte-for-byte copy of the Axiom Forge Teable application (Teable base `bsefETWqluitbiLBUXL`, app id `appShWQa1KB8GTxHpE1`, version 15). The copy exists so TraceGrid can run Axiom Forge organically without depending on a live API connection to a separate Teable-hosted app.

- **Source of truth:** the Axiom Forge Teable app, version 15 (fetched via `GET /api/base/bsefETWqluitbiLBUXL/app/appShWQa1KB8GTxHpE1/files`).
- **File count:** 148 files, ~1.05 MB.
- **Top-level entries preserved as-is:** `README.md`, `teable.md`, `package.json`, `next.config.mjs`, `eslint.config.mjs`, `postcss.config.mjs`, `tsconfig.json`, `components.json`, `app/`, `components/`, `hooks/`, `lib/`, `docs/`, `public/`, `schema/`, `scripts/`.

## Status

This copy is present in the repository but is **not yet wired into TraceGrid execution**. Nothing under `lib/tracegrid/`, `components/tracegrid/`, or `automation/` imports from this folder. The Mission Conductor, agent `a12`, and provider dispatch continue to reach Axiom Forge over the API as they do today.

## Greenlight scope (planned, not yet implemented)

When wiring proceeds, only two Axiom Forge features will be greenlit for TraceGrid execution:

1. **Prompt generator** — the endpoint and pipeline that produces mission prompts.
2. **Agent generator** — the endpoint and pipeline that produces agent specifications (currently reached at `app/api/agents/specifications/route.ts`).

Every other Axiom Forge feature that ships in this folder stays dark for TraceGrid callers. Enabling any additional feature requires an explicit, owner-approved change under a new branch.

## Non-goals for this copy

- Do not modify these files inside Cursor or Teable except through the normal owner-approved workflow. Divergence between this copy and the upstream Teable app will only be reconciled by an owner-approved refresh.
- Do not import or execute code from this folder inside `lib/tracegrid/`, `components/tracegrid/`, `automation/`, or `src/localization_sandbox/` in this branch. The runtime wiring is a separate branch.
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
