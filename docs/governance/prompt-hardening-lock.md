# Prompt-hardening lock (output leak-guard)

Model output must not reproduce TraceGrid's protected instructions. **Only repository owner Quintin can approve a change to this guard.** Nothing here may be altered inside Cursor, Claude, Teable or any other tool without his explicit written approval of that exact change.

## Governed files

These files are hash-locked by `tests/tracegrid-prompt-hardening-lock.test.ts`. Any edit, including whitespace or comments, changes a SHA-256 and fails the test.

- `lib/tracegrid/governance/output-leak-guard.ts`: the server-only check that withholds output which repeats the locked Mission Conductor foundation.
- `tests/tracegrid-output-leak-guard.test.ts`: the proof, including the case that legitimate analysis is not redacted.
- `scripts/publish-cloudflare-pages.mjs`: the deploy gate. It runs the governance lock tests and `pnpm test:prompt-hardening-lock` before `wrangler deploy`, and exits 1 if any fail.

## What the guard requires

- `assertNoFoundationLeak` runs on every successful intake, plan, and briefing result in `lib/tracegrid/ai.ts`, and on every mission-question answer in `lib/tracegrid/conductor/question-client.ts`.
- A match throws `FoundationLeakError`. The thrown message does not include the model output.
- Legitimate analysis that does not repeat an eight-word run from the foundation is returned unchanged.

## Prohibited without explicit owner approval

- Removing or bypassing the check.
- Lowering the shingle size, skipping a result field, or returning the withheld text.
- Treating a leak as a successful generation.

## How to request an approved change

1. Describe the exact change and why it is needed.
2. Wait for Quintin's written approval of that change. Approvals are change-scoped; a prior approval does not cover a later change.
3. In the same commit, update the governed files, their SHA-256 values in `tests/tracegrid-prompt-hardening-lock.test.ts`, and the ledger below.

## Approval ledger

- 2026-10-15. Quintin — in-session approval, 15 Oct 2026. The Cloudflare publish script's governance lock gate now also runs `tests/tracegrid-usage-limits-lock.test.ts` before `wrangler deploy`, so an unlocked change to the new owner-only daily usage caps (`lib/tracegrid/governance/usage-limits.ts`) cannot reach the Worker. This extends the compensating control while GitHub branch protection is unavailable on the private plan. No guard behavior, leak-guard, formula, or analytic output changed. Files: `scripts/publish-cloudflare-pages.mjs`, this lock document, and the hashes in `tests/tracegrid-prompt-hardening-lock.test.ts`.

- 2026-10-14. Quintin — in-session approval, 14 Oct 2026. OpenNext patches `getMiddlewareManifest` to return null, so the publish script no longer finds the dynamic `require(this.middlewareManifestPath)` it used to inline, and it exited before the lock gate. When that require is absent, publication continues to the governance lock tests. When the require is present, it is still inlined, or the publish stops. No guard behavior, formula, or analytic output changed. Files: `scripts/publish-cloudflare-pages.mjs`, this lock document, and the hashes in `tests/tracegrid-prompt-hardening-lock.test.ts`.

- 2026-10-14. Quintin — in-session approval, 14 Oct 2026. The Cloudflare publish script runs the governance lock tests and `pnpm test:prompt-hardening-lock` before `wrangler deploy`, and does not publish the Worker when any of them fail. This is the compensating control while GitHub branch protection is unavailable on the private plan. The guard's behavior is unchanged. Files: `scripts/publish-cloudflare-pages.mjs`, `package.json`, this lock document, and the hashes in `tests/tracegrid-prompt-hardening-lock.test.ts`.

- 2026-10-14. Quintin directed Cursor to apply Code 01 from `claude/code-01-output-leak-guard.md`: withhold model output that reproduces the locked Mission Conductor foundation. `lib/tracegrid/ai.ts` checks every successful intake, plan, and briefing result. `lib/tracegrid/conductor/question-client.ts` replaces the 80-character scan with the same check. Legitimate analysis that does not repeat the foundation is unchanged. No intake gate, tool authority, specification choice, model, or provider changed. This entry creates the lock over the two files above.
