# Intake Teable fallback, rebased (exact change for owner approval)

Owner decisions, 2026-10-03:
- “Resort to teable if qolaba fails”;
- “Also, use teable for the intake chat until Qolaba is back up”.

Patch: `docs/proposals/2026-10-03-intake-teable-fallback-rebased.patch`
SHA-256: `89321fdbe7c34f2bea010118a83cd401b30eb49dc142dcf6a1d0e25021a77e00`
Base: `6b3d360`, which includes the approved proportional claim gate. `git apply --check` passes there.

Nothing here is applied. This replaces `docs/proposals/2026-10-03-intake-qolaba-teable-fallback.patch` (base `7e57350`), which no longer applies after the claim gate.

## Behaviour

Unchanged from that package, which `docs/proposals/2026-10-03-intake-qolaba-teable-fallback.md` describes in full:

- Intake chat, cue preview and source review of a URL or pasted text call Qolaba first.
- These cases send the same reading once to Teable, with the same prompt, schema, grounding and deadline: no Qolaba key, HTTP 401 or 403, HTTP 404, 408, 429 or 5xx, or no response.
- There is no fallback on a schema or invalid response, a timeout, a cancellation, or after a context-tool round has started.
- The provider and model that served the reading are recorded on the intake operation.
- One server instance skips Qolaba for 60 seconds after a failure.
- The quoted offline reading appears only when both providers fail.
- Uploaded-file review, prompt, optimize and mission execution stay on Teable.

The rebase changes no code relative to the original patch: `ai.ts`, `qolaba.ts`, `qolaba-response.ts` and `contracts.ts` hash the same as before. Only these change:
- `intake/service.ts` adds its one `served` callback to the claim-gate version of the line;
- the ledger entries also quote the second decision and name this patch;
- each entry sits above its claim-gate entry;
- the hashes are recomputed.

## Hashes (computed from a temp copy at `6b3d360`)

| File or fingerprint | Old | New |
| --- | --- | --- |
| Intake-ingestion fingerprint | `c12536c0b7fb345e6748a79182aac360b37c67da1abf8b794eb41f665794cb00` | `6d171166ac918f26b7268b54de0a468c38056452518d66933c2ccc91981a148b` |
| `docs/governance/intake-context-lock.md` (intake-context lock) | `07a135c5e6764f8cfd0e16445c2136e908f65c5d9e1825440bcfaf55f21caaab` | `27eb7873bbe3c5d16ff7f5a20f4d12b15c505b6256b3994c06fe93007d999b0f` |
| `lib/tracegrid/intake/contracts.ts` (intake-gates lock) | `413ae27d986f2a5e70b948798dae029f6b706435ec2596147a36b4b0ea62050c` | `22d2b7f54f3359f47d303818ccb39e082d7d5f7b1a0fd4196f17f006818e332d` |
| `lib/tracegrid/intake/service.ts` (in the ingestion fingerprint) | `8bfe8a3cc5e53cde308d12aeeb686efbda849af15ed7fe0f1acbb791b5ea953c` | `7143f23b6045c8f457a3460cce01dd71beab7f1a06c5e01a8a33c3ef5dce62f0` |
| `docs/governance/intake-ingestion-lock.md` | `669359021ab8f7f21f147a0eaf850752073282ba949569f9a094fca472389097` | `a7881f18f3b0257938928283d144b9652ccaa355978fffffb3df24b1af9c3b70` |
| `docs/governance/intake-gates-lock.md` (not hash-locked) | `eaa665960fde790779d40e1f2e64e00d2ef6c77b3fdc543f039580790dc34ebf` | `e74e5e3d5c69d29b1ef9b29c498ad0654b387bd63c910bec90f4e4ef6b4bc446` |
| `lib/tracegrid/ai.ts` (wiring regexes only) | `faa66618acf6ece2b86cdfc6a8e59ca88ca145a6db95d55ca0d2a6051552bf35` | `f749c4a411d44ccae8b2eab59979fd75c49f9130ad959efaac2582ac252cc005` |
| `lib/tracegrid/intake/qolaba.ts` | `f88fa9a2fea4af30d9dfecd58fd8a5b1822fd36c1f6604252dbe2e1d09672c02` | `03aba8b5ebfc0201943e5f9a0028ffe22b0ffa7b781c1e95e9196a3ed812b044` |
| `lib/tracegrid/chat/qolaba-response.ts` | `942ef8b484390b2d681dfc49268380b5330e3c713185d902aa785ea059eb8761` | `9dfdccb96838aa73ff466c14d8091f7dcfcf5892244fa60fdd0c80bf62a0d808` |
| `lib/tracegrid/intake/intake-gates.ts` | `f4fb016829cdacba6b16a41b774ac7f9661aa8d5336956996d97e636bc3f471d` | unchanged |
| Mission-specification fingerprint | `9fd087312ea263dbedce55ed8eb24875a227cec4bf1e4595bbaa62967190f5bb` | unchanged |

## Tests (temp copy at `6b3d360`, patch applied)

143 of 143 pass across 22 files:
- all 9 `*-lock.test.ts` files;
- the 8 fallback tests in `tracegrid-intake-qolaba-teable-fallback`;
- `qolaba-intake`, `chat-intake`, `intelligence-fallback`, `source-review-contract`, `intake-context`, `native-intake`, `intake-generation-recovery`, `intake-background`, `teable-model-selection`, `no-execution-learning-reads`, `claim-gate-proportional`, `intake-gates` and `workers-fetch`.
