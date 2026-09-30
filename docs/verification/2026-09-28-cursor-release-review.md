# Cursor review and delivered release preflight — September 28, 2026

The owner requested review of Cursor's GitHub updates, updating TraceGrid and publication. This report identifies the source actually available for that release, separately from work reported by Cursor.

## Source review

- Workspace baseline: `f36def3`, following verified link-intake repair `bbf07b2`.
- The managed app export returned 832 files. Application code matched the verified repair. Its differences from the workspace were generated table metadata and the integration guide; `.gitignore` was not included in the export.
- The workspace's new `Abstract_MCP_Category` metadata was corroborated against the live Mission Tool Map (`tblAZ3kiy9z5nZammqU`). Field `fldAbstrMcpCategory` exists with the eleven documented category choices. This was a read-only check, not a new migration. The new field metadata is retained.
- No GRIDLOCK category router, `docs/routing/doctrinal-gateway.md`, local semantic embedder, corresponding package dependencies or new planner-routing implementation appeared in the delivered source. The table field alone does not implement these features.
- The generated `teable.md` had again lost the exact owner-governance notice and Users-role guidance. Both were restored from the reviewed release, alongside a factual note about the live category field and the absent runtime implementation. No locked source, formula, fingerprint or approval ledger changed.

## Cursor evidence and delivery gap

The existing granted Cursor connection reported agent `bc-fe0b7ff2-27e0-4b7c-966c-612f8ce70bd0` as **RUNNING** for `qlconsulting/tracegrid_app`, branch `cursor/axiom-optimize-ab-stress-0bd0`, with PR 68 in its metadata. The conversation contained 1,725 messages; the last 35 were reviewed with credential-bearing messages omitted from the review output.

Cursor reported category-based planner integration, a live tool-map migration, doctrinal/lexical routing, and a 20-case diagnostic matrix. Its own report distinguishes simulation proxies from available real tools, reports general-intake category recall below the target, and says three extended Conductor tests fail on both its branch and base. These are Cursor's claims, not independently reproduced results in this workspace.

The latest user instruction in that conversation requested local `all-MiniLM-L6-v2` embeddings and real crime/public-safety and information-integrity services. Cursor's latest messages describe installing dependencies, downloading/checking a model, editing parsing/evaluation code, and rerunning evaluation. No final completion result for that work was present.

The app's managed GitHub link is the required source-transfer route and is reported as `error` in the project context. Available app APIs did not expose a repository-head or sync-repair action. No alternate GitHub connector, clone, remote push, branch merge, message to Cursor, or remote PR mutation was used. Consequently, this review does not establish the current GitHub main SHA, merge state, CI status, or availability of Cursor's in-progress branch. Those changes remain pending delivery through the existing app link.

## Release candidate

The release candidate contains the verified link-intake repair: complete aggregate capability inventory beyond 500 tools, early approved-endpoint checks, exact reviewed reader schema and learning revisions, explicit public-read proxy mode, and accurate website-access/recovery notices. Existing fresh-sign-in safeguards, mission ownership, human intake controls, substantive app-credit chats, source provenance and seven governance locks remain intact.

The NYT article remains access-restricted. This publication does not claim new article extraction, connect pending providers, run migrations, make category fields mandatory, or execute a mission.

## Verification

- **178 tests passed across 16 release-preflight files**, covering all seven governance locks, aggregate capabilities, public-source recovery, exact schema handling, source privacy, MCP transport, OAuth callbacks, session isolation, tool-map behavior and archived research assets.
- The unchanged repair previously passed **494 tests across 58 files**, lint on 14 changed code files and six actual-component source-intake browser scenarios. Those checks are recorded in `2026-09-28-link-intake-repair.md`; this review does not relabel them as a new full-suite run.
- Preview `/login` returned HTTP 200.
- `git diff --check` passed.
- Full TypeScript checking completed with **20 diagnostics in seven files**, all unchanged from the current baseline. This comprises the previously recorded 19 diagnostics plus one in the platform-managed `lib/credentials.ts` helper. That helper is not editable by this app task. No clean full-project type-check claim is made; the existing deployment configuration already skips TypeScript build errors.

Publication is explicitly authorized by the current request. Deployment outcome and public endpoint checks are reported to the owner after the publish command reaches a final state. New GRIDLOCK and embedding code must be reviewed after the managed link delivers it before a release can claim those features.
