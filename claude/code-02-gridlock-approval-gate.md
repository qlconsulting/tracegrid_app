# Code 02 — GRIDLOCK no longer waives owner approval (Wave 2.1)

Owner directive, 14 Oct 2026 (Quintin, in session): **"GRIDLOCK trumps agent autonomy."** This
REVERSES the prior owner decision ("a tool GRIDLOCK routed runs without approval, whatever its
effect"). New rule: GRIDLOCK routing scopes tools for a mission; any non-read tool still requires
the owner's exact-task approval, and mission tool containment can refuse it outright. Reads stay
autonomous.

Cite that directive in every ledger entry touched below.

Integrity/credibility: read-only collection is unaffected (still autonomous), so normal
evidence-gathering missions behave as before. Only tools that mutate/act/execute/spend credits now
pause for owner approval — a human gate on side effects, which does not alter analytic output.
Accepted trade-off: an unattended mission that needs a non-read tool will await approval rather than
auto-run.

All edits are string-match replacements (robust to line drift). Apply with the lock updates noted.

## 1) `lib/tracegrid/runtime/engine.ts` — drop the routed-approval exemption
Find:
```
  // A collection task on a tool GRIDLOCK routed for the run needs no approval. Containment and account tools above have already applied.
  const gridlockRouted = task.purpose === "collection" && context.gridlockRouted === true;
  if ((tool.effect !== "read" || mediaApprovalRequired(connection,tool,task.arguments)) && !reviewedRead && !gridlockRouted) {
```
Replace with:
```
  // GRIDLOCK routing places a tool in mission scope but does NOT waive owner approval (owner directive 14 Oct 2026). Containment and account tools above have already applied.
  if ((tool.effect !== "read" || mediaApprovalRequired(connection,tool,task.arguments)) && !reviewedRead) {
```
`context.gridlockRouted` is now unused in this function; leave the `context` type as-is (it is still
set and used for scope elsewhere). Lock: engine.ts is wired-checked by the mission-tool-containment
lock — update that lock test's expectation (see step 7) and its ledger.

## 2) `lib/tracegrid/governance/mission-tool-containment.ts` — contain mutating 'unknown' tools too
Find:
```
  if (tool.effect === 'write' && EXTERNAL_RECORD.test(text)) return 'it changes records kept in an external system, which are viewed there rather than in TraceGrid.';
```
Replace with:
```
  if (EXTERNAL_RECORD.test(text)) return 'it changes records kept in an external system, which are viewed there rather than in TraceGrid.';
```
By this line `effect` is 'write' or 'unknown' (line 31 already returns for read/reviewedRead), so this
now refuses mutating-named 'unknown' tools, matching how automation/outbound already apply. This file
is a single-file SHA lock: update the frozen hash in `tests/tracegrid-mission-tool-containment-lock.test.ts`
and add a ledger entry in the same commit.

## 3) `lib/tracegrid/conductor/interactive.ts` — conductor awaits approval for any non-read tool
Find:
```
if(tool.effect!=='read'&&!gridlockRoutedGrant(record.toolGrants,task.agentId,tool.id,tool.connectionId)) {
          flow.awaitingApproval=true;
```
Replace with:
```
if(tool.effect!=='read') {
          flow.awaitingApproval=true;
```
Keep `gridlockRoutedGrant`/`gridlockRoutedIds` where they mark routing *scope* (e.g. the
`store.conductorAssign(...,gridlockRoutedIds(catalog))` calls stay). Only the approval exemption is
removed. If `gridlockRoutedGrant` becomes an unused import here, drop it. Lock: mission-specification +
intake-ingestion — update hashes/fingerprints (`node scripts/fingerprint-locks.mjs`) + ledger.

## 4) Rule text — `lib/tracegrid/conductor/tool-coverage.ts` (TOOL_COVERAGE_RULE)
Replace the sentence:
```
A tool GRIDLOCK routed runs without a separate approval, whatever its effect, unless mission tool containment refuses it.
```
with:
```
A tool GRIDLOCK routed is in mission scope, but if it is not read-only it still needs the owner's exact-task approval before it runs, and mission tool containment can refuse it outright.
```

## 5) Rule text — `GRIDLOCK_EXECUTION_RULE` (lib/tracegrid/conductor/gridlock-grants.ts)
Replace:
```
A tool GRIDLOCK routed for this run executes without a separate owner approval, whatever its effect.
```
with:
```
A tool GRIDLOCK routed for this run is in mission scope; if it is not read-only it still requires the owner's exact-task approval before it executes.
```

## 6) Rule text — executionGuidance toolSelection (lib/tracegrid/governance/execution.ts)
Replace:
```
A listed tool GRIDLOCK routed for this run may be called without a separate approval, whatever its effect
```
with:
```
A listed tool GRIDLOCK routed for this run is in scope, but any tool that is not read-only still needs the owner's exact-task approval before it is called
```

## 7) `tests/tracegrid-gridlock-execution.test.ts` — rewrite to spec the new rule
This test encodes the OLD decision; rewriting it records the reversal. Make it assert:
- a GRIDLOCK-routed NON-READ task now throws `approval_required` (was doesNotThrow);
- a GRIDLOCK-routed READ task does NOT throw (reads stay autonomous — add this case);
- containment still runs before the approval check and still refuses a routed automation;
- the engine source no longer contains `&& !gridlockRouted` — update the source-mirror regex at the
  old line ~37 to the new `if ((tool.effect !== "read" || mediaApprovalRequired(connection,tool,task.arguments)) && !reviewedRead) {`;
- the interactive source-mirror regex (old line ~72) matches `if(tool.effect!=='read') {`;
- the rule-text assertions match the new strings in steps 4–6 and the new `GRIDLOCK_EXECUTION_RULE`
  prefix: `A tool GRIDLOCK routed for this run is in mission scope;`.
Rename the "GRIDLOCK routing replaces the owner approval" case to "GRIDLOCK routing scopes tools but
does not replace owner approval." Keep the grant/scope tests (gridlockRoutedGrant marking) unchanged —
routing still scopes.

## 8) Verify the execution tools are actually gated (catalog check)
With the exemption gone, a non-read tool is gated automatically — UNLESS it is mis-classified `effect:'read'`.
Confirm in `lib/tracegrid/provider-catalog.ts` (selectProviderTools / apiTools / customJsTools) that these
are `'write'` or `'unknown'`, never `'read'`: rtrvr-api `agent`; customjs run-javascript / scrape /
screenshot; notte session tools. Reclassify any that resolve to `'read'`. (No change expected, but verify.)

## New-lock coverage
These are edits to already-locked files plus rule text; the prompt-hardening lock does not need new
governed files here. Each touched existing lock gets its hash/fingerprint + ledger entry citing the
14 Oct 2026 directive, in the same commit.

## Verify before push
- `pnpm test:tracegrid` (watch tracegrid-gridlock-execution, tracegrid-conductor, tracegrid-tool-coverage, tracegrid-mcp)
- the mission-tool-containment, mission-specification, intake-ingestion, and (if they reference the rule text) command-tool-authority / split-ops lock tests pass with updated hashes
- `pnpm build:next` clean
- run any newly-failing files on the merge-base to confirm no NEW failures vs base
- Manual: a read-only collection mission runs without new pauses; a mission needing a write/agent/code tool now shows the owner an exact-task approval instead of auto-running.
