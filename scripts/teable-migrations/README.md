# Teable migrations (2026-10-18)

Scripts used to apply the GRIDLOCK single-source-of-truth build and the per-country table consolidation directly against the Teable base `bsefETWqluitbiLBUXL`. These operate on **Teable data** (the database), not on app code — kept here for provenance and re-use.

**Credentials:** every script reads the Teable app token from the `TEABLE_APP_TOKEN` environment variable. No tokens are hardcoded. Set it before running:
```sh
export TEABLE_APP_TOKEN="…"   # the base-scoped app token (also in .dev.vars, gitignored)
```

## Scripts

- `consolidate-country-tables.py` — consolidates the three per-country families (`<X> — Doctrinal References`, `<X> — Official Sources`, `<X> — Information Environment`) into one wide `<X> — Country File` table per entity, with a `Record Type` column (group by it to see sections) and an OSR_ section for Open Source Repositories. Copy-verify-then-delete: a source table is deleted only after its rows are confirmed copied. Resumable (skips entities already migrated). Run `python3 consolidate-country-tables.py full` (or `test` for the 3-country sample). Motivation: the base hit Teable's hard 1,000-table cap; the data was row-light but table-heavy (Doctrinal References averaged ~2 rows across 295 tables), so consolidation frees ~590 table slots with ample row headroom (≈50k of 1M rows used).
- `seed-tool-functional-capabilities.py` — seeds the `Functional Capabilities` column on every Mission Tool Map row (what each MCP tool enables), mapped to the functional-capability vocabulary GRIDLOCK uses. Marked `[SEED]` for Teable refresh.
- `seed-gridlock-agents.py` — seeds the self-contained `GRIDLOCK Agents` table (Base LLM, Primary API, use case, functional capabilities, allowed tools, allowed tables).
- `seed-gridlock-tools.py` — copies the Mission Tool Map into the self-contained `GRIDLOCK Tools` table.

## Related documentation (in the project, not the repo)
- `claude/gridlock-table-structure-2026-10-18.md` — the three GRIDLOCK tables and how routing resolves within them.
- `claude/country-table-consolidation-plan-2026-10-18.md` — the consolidation plan and options.
- `claude/teable-changes-2026-10-18.md` — full log of Teable changes this session.
