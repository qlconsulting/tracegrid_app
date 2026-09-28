# Native intake and stalled-review repair — 2026-09-28

## Confirmed cause

Read-only inspection of runtime revision 994 found cognitive run `9ce0e39a-5670-40b7-8ac4-2c0357cca23d` reserved for Conductor a1 since `2026-09-28T00:52:15.344Z`. Its parent review, `4329788d-08c8-4f4e-8dc5-f301decb24e0`, was already indeterminate. The global running-generation guard rejected later source-review, cue and review requests through 19:07 UTC. The original interruption's underlying exception was not retained, so this report does not infer it.

Retrieval itself had succeeded for a 9,852-character Independent article and a 59,562-character CBS article; their subsequent source reviews were blocked by that reservation. A separate recent URL returned 403 and failed public-address verification. Those site restrictions are not successful extraction.

## Implemented behavior

- Intake and the Conductor's preparatory source endpoint now use the native source service. Neither service receives MCP adapters or creates MCP tasks/grants. Intake capability context excludes the MCP catalog. The intake screen no longer displays mission-tool readiness blockers before execution is requested.
- Supported single pages use Teable's native scraper through the existing app credential. Other covered catalog entries must have a single known URL input; search/feed/comment/discovery modes are excluded. Uncovered pages use the bounded public-page reader. Files and pasted text retain their existing native extraction and grounding.
- Native requests reserve durably before POST, pass exactly one URL with `limitPerInput: 1`, save the returned snapshot, and poll it. Repeated UI checks preserve the request ID. Unknown triggers are never repeated. Public URL/address checks, bounded responses, exact-page identity, readable-body checks and source coverage remain enforced.
- Native receipt handling accepts the platform's actual `sd_...` identifiers. GitHub's same-file `?raw=true` result is accepted only for an otherwise exact GitHub blob URL, with a matching input receipt when supplied. Arrays of text lines are retained; metadata alone cannot substitute for content.
- Credit-backed review still selects only `isInstance` system models. There is no BYOK or MCP fallback. Complete context accounting, source quotes, blank defaults and human ownership remain in place.
- Intake generation has a 180-second deadline and a further 120-second administrative recovery grace. Only the verified chosen administrator can release a matching expired intake reservation, with a recorded reason. Mission execution reservations cannot be released. Original unknown outcomes remain indeterminate, and late generation completions cannot overwrite recovered state.
- Admin now has an Intake recovery panel. Recovery does not trigger a new generation, execute a tool, rewrite a mission or clear mandatory learning failures.

## Actual recovery and live checks

The normal authenticated Preview endpoint identified the exact expired run above. Its administrator recovery POST returned 200. A subsequent GET returned no remaining recovery candidates; the original preparation remained indeterminate. The browser recovery script exceeded its outer timeout after the server accepted the POST, so it was not rerun. Read-only confirmation established completion. No claim is made for a before/after registry hash comparison lost with that diagnostic process.

A separate, isolated source review used the real Teable credit model and an in-memory journal. At `2026-09-28T20:53:52.922Z`, it completed in 23,883 ms, found all five grounded descriptors, and filled name, description, start/end dates, keywords, analytical outputs and search targets. Applying the result after a human title edit preserved that title. The isolated registry contained zero MCP connections and zero tool invocations; there were zero production journal writes from that model probe.

Native scraper app access was verified against the catalog and a real trigger/poll sequence. The first controlled Preview job requested the MCP public README (`55f77f0d-2c12-4e0a-b87b-2010fc0e5808`). Validation exposed an incorrect `s_`-only receipt assumption. Its unknown receipt was retained without repeating the trigger. A distinct controlled public LICENSE request returned 201 with snapshot `sd_mulq50ux2kjqveixhh`. Only that saved snapshot was subsequently polled. After adapting the documented result representation, it yielded one readable 14,981-character source at `2026-09-28T20:59:39.563Z`. These were two distinct test submissions, not retries of one job; native submissions and the model probe can consume credits. No crime queries, MCP tools or mission execution were used.

## Protection and verification

The new `docs/governance/intake-ingestion-lock.md` records this request's approval and protects the native boundary and recovery wiring with a fingerprint, CODEOWNERS, Cursor rules, Teable guidance and CI behavior tests. The shared governance hashes and ledger were updated for this additional lock. The optimizer formula and all prior algorithm fingerprints remain unchanged. GitHub required-review settings have not been independently verified through the managed app link; CODEOWNERS merge enforcement requires those settings.

The sandbox restart preserved implementation files but removed temporary diagnostic logs. The managed baseline again reverted both OAuth callbacks and the governance guide. Their proven reversions were restored from `a7855ac`; incoming unrelated work was retained.

Final validation:

- **354 tests across 41 files passed**, including all eight governance locks, intake/source grounding, human ownership, lifecycle recovery, mandatory learning, mission planning/acceptance, account/session isolation and OAuth safeguards.
- **Two actual-component browser scenarios passed**, at 1440px and 390px: empty MCP registry, mission execution unavailable, native pending → ready, same request ID on polling, automatic field fill, a human edit during review, no execution POSTs, no browser errors and no horizontal overflow.
- **31 changed source/test files passed ESLint**; the final generation-fencing and native-result parsing edits were rechecked. Whitespace validation passed.
- Actual Preview login returned 200, Admin recovery rendered, and an unauthenticated recovery request returned 401 JSON with `private, no-store`.
- Full-project TypeScript verification did not complete. The first attempt was interrupted by the sandbox restart; subsequent 384 MB and 512 MB heap-bounded attempts exhausted their heaps. No clean typecheck, unchanged diagnostic count, or production build is claimed.
- No new optimizer million-case proof was run; the optimizer code, proof sources and runtime fingerprint did not change.

This repair is saved for Preview. No publication was performed. The separate Cursor-source delivery/publication task remains pending its managed repository import.
