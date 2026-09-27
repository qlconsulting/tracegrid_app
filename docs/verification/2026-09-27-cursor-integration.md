# Cursor update integration — 2026-09-27

## Source and scope

The managed app export initially matched `d30b084`. A later `teable app get-code` returned 787 files, including 63 modified files and 16 additions compared with that commit. The older local managed draft was not imported because it would have removed the completed source-ingestion repair.

The connected Cursor agent conversation identifies the listed-account work and the mission-anchor, command-tool-authority, optional optimizer, and optimizer-lock stack as PRs 63–67. Its later messages report resolving the stack and pushing merged main. Those are Cursor's reports; this review independently compared the concrete managed export, not GitHub branch heads or PR merge state. No GitHub account connector, clone, remote change, or push was used.

The incoming governed files and their associated hashes were retained exactly as exported. The recent Cursor discussion contains the owner's mission/human-lock, command-agent authority, optimization, and owner-only lock requests. No new formula revision or governance exception was introduced here. The imported optimizer is `axiom-forge-optimize/2`; subsequent localization experiments mentioned in the still-running Cursor conversation are outside this received source snapshot.

## Integrated behavior

- Enabled listed customers may sign in as `User`. Configuration and Admin remain restricted to chosen administrator emails. Customer run, retrieval, mission, and history views are scoped to the account.
- The mission anchors intake and evidence relevance. Human edits, deliberately cleared fields, and disabled outputs remain human-controlled. The received three-of-five cue rule and separation of plan alignment from information confidence are preserved.
- Command-agent MCP tool and built-in skill authority, specialist assignments, and explicit execution approval remain governed by the incoming lock.
- Optional Axiom Forge optimization stores a separate execution brief, preserves the original mission and context, and rebuilds the brief on the server. It does not start collection or become evidence.
- Existing URL-retrieval contracts, honest participating-agent status, JSON authentication errors, saved-request recovery, cancellation, and session-specific workspaces remain present.

## Reconciliation fixes

The incoming OAuth callbacks still honored historical `from` URLs. Both now return to `/` after successful native exchange, preserving a blank workspace on every new sign-in. Native popup handling and provider failures remain intact. Directory denial maps to `access_denied`.

The existing Google completion policy was administrator-only and would reject the incoming customer role in popup relay. Completion now accepts an authenticated, enabled listed customer or a chosen administrator, using the same current-record identity service as protected routes. Unlisted, disabled, unchosen-administrator, and worker identities remain rejected. Google receives the entered login email as a selection hint; the hint grants no access and leaves native state, callback, scopes, and PKCE untouched.

The optimizer's internal brief contains provider names and execution details. The intake panel shows the endstate and participating planning agents while keeping that internal brief in the saved optimization and execution path.

## Live schema completion

The received schema documented `User`, but the live Role field contained only `Administrator`. Added the `User` choice to `fldCfbMLvoRYqcOD373`, preserving existing choice ID `chouTT4fh5d`. The generated User choice is `cho2dEEwQCp`. Updated both schema references and integration guides.

A read-only check confirmed original record `recHmQcAs6Na4a5lqP9` still has Email `quintin@tracegrid.ai`, Role `Administrator`, and Enabled `true`. No user record was created, reassigned, or edited by this review.

## Validation

- 416 tests passed across 44 suites: account isolation, listed access, OAuth policy/callbacks, runtime, mission submission, session workspaces, source recovery, intake grounding and human locks, cancellation, planning, MCP permissions, and all four governance locks.
- The received optimizer harness passed 10,000 generated cases with no invariant failures. Original text, context, receipts, run inputs, selected scope, and evidence anchoring remained unchanged; server rebuilding rejected client-supplied brief content. This was a bounded rerun of the received harness, not a new million-run or trillion-run claim.
- Optimizer browser checks passed at 1440px and 390px: add, save, remove, unchanged mission text/cues, no provider details rendered, no collection, no page errors or horizontal overflow.
- Four OAuth browser groups passed: enabled-account/alias feedback, standalone retry recovery, entered customer email in the embedded account hint, and real Google entry retaining the native callback. No Google credentials, consent, or verification codes were submitted.
- All six mission-submission browser groups passed, including original-request recovery and five-W review/save/submission with controlled APIs.
- All five source-retrieval browser scenarios passed: blocked, uncertain with the original saved request, retrieved URL, file, and mobile text. Inputs and honest agent status remained intact.
- The fresh-session browser suite passed: old mission URLs ignored, same-session drafts retained, logout/relogin and expired sign-in blank, old recovery hidden, explicit history isolated, mobile layout fitting, and embedded cookies rotated.
- Scoped ESLint passed for 71 changed JavaScript/TypeScript files; whitespace checks passed.
- Full TypeScript exits 2 with 28 diagnostics. The pre-integration and final runs have the same counts by file/error code. Existing diagnostics remain in the generated credential helpers, GRIDICON badge/scoring types, governed prefill/grounding code, and older gauge/handoff tests. No new file/error-code category was introduced by this integration.

The browser fixtures intercept mission/intake writes and provider/model calls. Native Preview sign-in performs the normal account reads. The regression checks created no production missions or evidence and sent no email.

## Release status

This review prepares and commits the merged app source for Preview. It does not publish a deployment. The app status after managed source arrival reported saved version 104 and status `idle`; the previously verified published deployment was version 103. A saved version or local commit alone is not proof of a new deployment or a GitHub synchronization result.
