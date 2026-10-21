# Cursor and linked-source publication check — 2026-09-27

The owner requested: “Ensure to check cursor and git hub for updates and to publish those updates.”

## Source evidence

- Local baseline `c38d473` had three differences from the version-109 source commit `10e4212`: regenerated Google/Teable callbacks and regenerated `teable.md`. The callback changes removed listed-account feedback and Google completion checks, and restored historical `from` navigation. Those regressions were repaired using the already verified release behavior.
- `teable app get-code` returned 796 files. Comparing every received file with the workspace found only those same three files different; no added Cursor files were present. `.gitignore` was absent from the export and retained locally. Platform-injected preview files were excluded from inspection.
- Managed app metadata reported version 109, commit `10e42125e37b006a3c031d49e2c27b5eedc0a597`, publishedVersion 109 and successful deployment `dpl_FqUPYLZnSNJCbQuuqsv9uFiDLvoF`. `unpublishedChangesReason` was null. This identifies the managed app source and release; it does not prove remote GitHub branch heads or PR merge state.
- Repository: `qlconsulting/tracegrid_app`, branch `main`. The project requires this linked repository to use its managed GitHub link; the separate account connector, clone, remote changes, direct push and merge from this workspace are prohibited. No such operations were performed. Supported app CLI and API discovery exposed no remote PR/head inspection or sync-trigger operation.

## Cursor evidence

Read-only `CURSOR_LIST_AGENTS` returned agent `bc-fe0b7ff2-27e0-4b7c-966c-612f8ce70bd0` as FINISHED, with target `cursor/axiom-optimize-ab-stress-0bd0` and PR 68. Its metadata listed nine changed files; metadata alone was not treated as a current PR diff.

The agent conversation contained 1,210 messages. The last 60 were extracted locally with credential-bearing messages omitted and token-like values redacted before review. The recent conversation describes:

- PR https://github.com/qlconsulting/tracegrid_app/pull/68 — optimizer formula v4, multilingual mission handling, complete bounded briefs, and A/B stress tests.
- PR https://github.com/qlconsulting/tracegrid_app/pull/69 — blank-slate MCP assignments, a shared server/domain registry, and Python mission-router scaffolding. Cursor reported merging latest main into its branch; this does not establish that GitHub main contains the PR.
- The latest user request in Cursor asked for review/recommendations before final changes to a proposed deterministic router and Teable schema. Cursor explicitly reported making no repository changes in that final review. Suggested routing-v2 and telemetry-table changes are proposals, not available implementation.

Neither PR's new files/formula are present in the managed snapshot. This verification therefore does **not** claim to have imported or published PR 68 or PR 69. Their concrete source must arrive through the linked repository before it can be reconciled with the current intake repairs and owner-lock ledgers. Their reported simulation/CI results have not been independently rerun here.

## Available-source verification

- Restored root-on-sign-in routing, Google current-account completion, listed-account denial handling, and the owner-governance/role documentation. Application source now matches release 109 exactly; the table-list ordering in regenerated documentation is harmless and retained.
- 56 callback, OAuth, Preview, session-isolation, API-response and governance tests passed.
- Four OAuth browser groups passed: enabled-account feedback, standalone failure recovery, embedded customer account hint/relay recovery, and real Google entry with unchanged native callback. No credentials, consent or verification codes were submitted.
- Scoped callback ESLint and whitespace checks passed.
- Native OAuth state, scopes, callback, PKCE, exchange and popup behavior remain intact. No production mission, learning, evidence or account record was created or edited.

The current publication authorization covers the verified available source. Publication of the missing Cursor PR implementations remains blocked on receipt of their merged source through managed sync. Verify those PRs in GitHub before claiming completion; if the app reports a managed sync conflict, its prescribed resolution is https://github.com/qlconsulting/tracegrid_app/compare/main...teable-sync. No conflict was established by this check.
