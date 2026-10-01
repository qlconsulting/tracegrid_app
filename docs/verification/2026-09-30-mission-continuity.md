# Concise collection plans and independent mission continuation

Owner request: greatly abbreviate collection plans without losing their intent or scope; hide tool identities in normal mission screens; prepare and activate every mission-selected collector, signal monitor and entity-discovery/research agent first; overlap downstream preparation with collection; continue approved missions independently of navigation or refresh; preserve cancellation and required safeguards; support questions to the Mission Conductor during execution.

## Delivered behavior

- Plans show a short objective, source categories, requested features, deliverable, time window, agent responsibilities, sequence and limitations. Repeated coverage directives are omitted from the display and deduplicated in generated assignment inputs. Proposal tasks are limited to 700 characters and planning output to 4,000 tokens. Original requirements, accepted plans, bindings, grants and approval digests remain authoritative.
- Normal plan and mission progress text hides operational provider/tool identities even for an administrator. Exact-operation approvals retain the details needed for a real decision. Original evidence and accepted specification outputs are preserved; the dedicated Agents panel still displays the owner's immutable outputs.
- Newly accepted plans use the collection-first pipeline. Every selected first-group agent is prepared before collection, including a3, a4, a5 and a7 when selected, plus other agents explicitly assigned collection tasks. Initial assignments are interleaved so repeated searches and newly found sources cannot starve another initial agent. Once every first-group agent has actually entered authorized dispatch, downstream definition preparation can overlap collection. This does not claim that every provider call runs simultaneously.
- Manual tailoring and definition generation have separate checkpoints. Source validation, extraction, individual QA reviews and final Conductor review are also saved bounded steps. Existing accepted plans without the new pipeline marker keep their saved ordering.
- The mission page polls saved state after acceptance and sends no browser-driven advancement loop. Refresh, GET, navigation and mission questions cannot drive execution. The old execution Continue button is removed; the separate pre-approval configuration/planning flow retains Continue preparation.
- Questions have owner-bound, durable request IDs and content digests. Answers use the saved mission, complete intake accounting, the pinned Conductor foundation and accepted manual instructions. They have no execution tools and cannot change the approved plan. Uncertain answers are retained without automatic regeneration.

## Background execution and retained boundaries

The signed worker claims at most one existing durable step, then hands off the next eligible step. A production schedule runs every minute to recover idle missed handoffs. The signed Next endpoint is `/api/missions/worker.json`; production execution uses the Netlify Node background function with its 15-minute host limit, separate from the existing 110-second mission reservation. Preview uses the Next `after()` handoff. `after()` is not treated as extending a host's function limit.

Signatures bind the timestamp, method, canonical path and exact body to this application's existing server credential. Bodies are bounded. Browser Host/Forwarded headers cannot choose a handoff destination. Before each step, the runner verifies the current enabled directory identity against the stored approving subject and runs in the original workspace. It stores no browser cookie and cannot assume administrator execution authority.

Cancellation, terminal results, pending exact-operation approval, learning waits and **any active reservation, including an expired one**, are fenced. Expired or uncertain model/provider operations are not replayed. Receiver-generation failures remain saved. Missing execution configuration is checked before claiming work: approved missions stay queued and become eligible when configuration is available.

The existing completion requirements remain: actual invocation-backed collection, source review, a nonempty deliverable and independent passed QA. No application authentication, OAuth callback, proxy, credentials-helper or login deployment changes were made.

## Verification

- **648 automated checks passed across 74 server test files**, with zero failures. Coverage includes the new continuation tests, existing conductor/manual flows, plan revisions, runtime permissions, account/session isolation, cancellation, journal persistence, learning, providers, containment, GRIDLOCK and all governance locks.
- The configured workflow replay exercised **12 missions: 12 completed, zero failures, eight analysis runs, four extraction runs, three formatted deliverables and 12 final Conductor reviews**. The test's optional 1,000-run default was not rerun; the verification explicitly used `WORKFLOW_RUNS=12`.
- Chromium checks passed at **1440 px and 390 px**: concise plan without operational names; questions during preparation; status-only refresh; departure from the mission page with no further browser requests; background completion and completed return without Continue; plan changes/clarification; standard/manual configuration; unchanged immutable outputs and inheritance in the Agents panel. No page errors or horizontal overflow were reported.
- Fresh worker/store instances completed saved missions without browser advancement. Separate cases cover duplicate delivery, owner revocation/mismatch, original-workspace retention after a fresh sign-in, cancellation during dispatch, uncertain receiver generation, interleaved first-group collection and two-source validation/QA across resumed steps.
- Real Preview HTTP probes returned **401 unsigned** and **202 for a valid signed request targeting an absent mission ID**. They did not start a mission.
- The final background worker was bundled and packaged using the deployment configuration. Its manifest identifies `mission-step-background` as background execution and the scheduler's `* * * * *` schedule. The package includes runtime reference data, governance packages and VADER lexicons. An extracted package ran under ordinary **Node v24.19.0, without a react-server condition or TS loader**: unsigned 401, signed absent-mission 204, zero reported initialization/continuation errors. This is a local artifact check, not a deployed function invocation.
- Changed-file lint passed with **zero errors and zero warnings across 36 code files**. TypeScript still reports the same **23 pre-existing diagnostic locations/codes**, with no new diagnostics. This is not a claim that the repository has a clean type check.

The first broad run exposed existing fixture assumptions about deferred learning, the explicit configuration gate and date suggestion/launch requirements. Baseline source reproduced the earlier failures before those fixtures were updated. Additional expectations were updated for conceptual display text and preparation controls. Authoritative routing assertions still inspect the original stored instructions and grants. No runtime intake-date behavior was changed.

## Preservation and governance

Authoritative main was independently read as `b4374aca4bf767d4f3496f78e01a71c5faf18d6e`; the generated workspace baseline was `7417f62`. The missing owner-governance header was restored while retaining the current table documentation.

Schema comparison also found that the root Mission Tool Map copy had lost the mandatory category annotation while the AxiomForge copy lacked the newer Source_Scope and Source_Reach fields. Both copies now retain all those fields, `REFERENCE_HOLDINGS`, the original mandatory description and `notNull: true`, and are byte-identical. This restores the source contract; no live database schema migration was run.

Authentication, provider implementation, the credentials/request helpers, permanent foundation packages, optimizer algorithm, public assets and retained data archives remain preserved. No files were deleted to reduce upload size. The new worker is generated during the normal build and is not committed as a prebuilt bundle.

The scoped owner amendment, protected paths, CODEOWNERS and CI checks were updated together. Final mission-boundary fingerprint: `613af787a2c6603833f139bacf677c1e62871828bc73a64eb190950e7077a643`. Intake fingerprint: `1da688176e9abab70de320fb35360a7d74a1dac40526ae551e184bc901c615fe`. Optimizer source remains `b8a72173df6fb679b09adedcbd326b0f01683af959e6892b868ade97e1c556a4`; its shared-file ledger hashes were updated without changing the formula or proofs.

## Deployment prerequisites and limits

Read-only Netlify metadata checked on 2026-10-01 confirmed the Pro plan includes background functions, and the existing app token, app/base IDs and API URL have production function scope. **TEABLE_AI_API_KEY and TEABLE_AI_API_BASE_URL are absent from the site's environment, legacy build environment and shared account environment.** The production deployment must supply the existing app AI configuration and verify the selected providers' execution credentials. Until then, the readiness check leaves approved work queued.

No hosting credential, account setting, provider activation or login configuration was changed. Publication remains on the previously requested hold. No production schedule, deployed background execution, live provider completion, production login or model latency has been verified in this work. After an authorized deployment, verify signed handoff and scheduled recovery using the real function environment, then an owner-approved mission. Outages, required approvals, revoked access and uncertain outcomes remain real boundaries.

Evidence is retained under `/home/agent/workspace/outputs`: `mission-final-server.log`, `mission-final-ui-results.json`, the three `mission-final-*-browser.log` files, `mission-continuity-type-comparison.json`, `mission-continuity-lint.log`, `mission-worker-preview-check.log`, `mission-worker-packaged-check.json`, `mission-worker-artifact.json`, `mission-host-requirements.json`, the configured function manifest/archives, screenshots and source recovery copies.
