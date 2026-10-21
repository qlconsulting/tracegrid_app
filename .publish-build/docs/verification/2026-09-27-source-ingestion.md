# Intake retrieval and agent status verification

## Problem and findings

The reported URL failed before extraction because the discovered public-page reader was classified `unknown`, while source intake allowed only an existing `read` classification. The browser fallback requires a separate session and cannot serve as a single-call reader. Live discovery also showed a reviewed optional proxy-settings schema update, and the reader returns `tabs[].content` rather than the generic `finalUrl`/`text` shape previously required.

Read-only registry inspection found 12 MCP connections, including 10 marked Connected. The connected inventory includes unrelated messaging, scheduling, account and write operations; connection alone is not permission to invoke those operations for intake.

Bounded live checks of the reported Sky News URL before a sandbox restart established additional website restrictions: direct HTTP returned 403; the first browser reader and the independent HTML reader returned Access Denied pages; the alternate page-extraction tool returned an explicit unsuccessful result. These are not article content. No successful extraction of this particular URL is claimed. Checks used an isolated runtime journal and did not create a production mission. The original uncertain production retrieval observed during inspection was not replayed.

## Repair

- Allow narrowly reviewed public reads only for source-retrieval tasks. Pin the registered endpoint, operation, reviewed schema, and exact arguments. Exclude extra URLs, account tokens, instructions, browser interaction, webhooks and code execution. Keep global tool classification unchanged and retain ordinary exact-task approval requirements.
- Check connected page readers in bounded order, continuing only after confirmed failure/unavailability. Stop after success or uncertainty. Include the independent single-page extraction capabilities while preserving the original browser preference and historical response order.
- Accept the reviewed tab and HTML response envelopes, validate destination identity, and reject access checks, missing or incomplete text, oversized results and partial-result references.
- Permit a schema transition only when both input contracts independently match the release's reviewed public-read allowlist and exact arguments. Record the actual executed schema digest. Unreviewed schema changes still block dispatch.
- Supply every registered MCP capability, eligibility and permitted agent roster to Conductor intake review for URL, file, text and request inputs. Capability inventory is context, not an execution receipt. Account/write/unrelated capabilities still require their own relevant task and authorization; this release does not execute every connected operation on every source.
- Replace tool-labelled retrieval tiles with agents supported by invocation provenance and the actual source-review state. List an agent only when retrieval was invoked or review was attempted. Never equate extraction or intake review with factual validation.
- Use authored public notices instead of upstream diagnostics, provider names, extraction identifiers or raw response bodies. Internal provenance remains in the administrator runtime records. Preserve tabs, inputs, upload rules, human-owned fields, readiness requirements and uncertain-request IDs.

## Verification

- 129 tests passed across source retrieval, runtime authorization, MCP transport, public URL handling, source-review contracts, intake grounding/prefill, mission submission, fresh-session isolation, API responses and governed intake hashes.
- Five Chromium scenarios passed: blocked URL, uncertain URL with identical request ID on status recovery, retrieved source, uploaded text file, and pasted text at mobile width. Verified agent names, lack of provider/technical leakage, preserved inputs and no browser runtime errors. All external/model operations in these UI tests were controlled fixtures.
- Scoped ESLint and whitespace checks passed.
- Full-project TypeScript still reports 31 existing diagnostics outside the changed implementation/tests, including scaffold credentials, previously modified authentication narrowing, GRIDICON and governed intake files. No clean full-project type check is claimed.
- A sandbox restart removed uncommitted edits and temporary diagnostics. The focused repair was reapplied to the restored baseline, preserving its incoming authentication callback changes, then checkpointed and retested.

## Operational limits

The site itself can still deny automated access. The UI must explain that condition and offer Direct Entry or a readable upload, without substituting a search snippet or an access-check page. Session-based browser interaction remains outside this bounded single-page reader. Uncertain requests remain recover-only to prevent duplicate execution.
