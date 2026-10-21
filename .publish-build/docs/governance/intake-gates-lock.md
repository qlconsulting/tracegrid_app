# Intake gate governance lock (hard)

Intake gates are hard-governing logic. Coherence, unsupported-claim detection, source augmentation, qualification, and the conductor's received-information directive are locked. **Nothing here may be altered inside Cursor or Teable without explicit written approval from the repository owner.**

## Scope of the lock

The following files are governed and their SHA-256 hashes are enforced by `tests/tracegrid-intake-gates-lock.test.ts`:

| Path | Purpose |
| --- | --- |
| `lib/tracegrid/intake/coherence.ts` | Deterministic check that a request or cue is meaningful writing. |
| `lib/tracegrid/intake/unsupported-claims.ts` | Single-source quantified and authorization claims. |
| `lib/tracegrid/intake/intake-gates.ts` | When ingested text may fill intake, and how received references are labeled. |
| `lib/tracegrid/intake/human-intent.ts` | Shared recognition of explicit human requests, including information requests and withdrawal. |
| `lib/tracegrid/intake/question-cues.ts` | Literal subject, country-location and relative-time cues from human research questions. |
| `lib/tracegrid/intake/qualification.ts` | Readiness: a coherent objective and grounded cues. |
| `lib/tracegrid/intake/description.ts` | Original human intent behind explicitly generated descriptions. |
| `lib/tracegrid/intake/ingestion-analysis.ts` | Source analysis, claim list, and augmentation status. |
| `lib/tracegrid/intake/suggestion-grounding.ts` | Quotation, date, scope, feature, and deliverable acceptance. |
| `lib/tracegrid/intake/prefill.ts` | Source review grounding and form application. |
| `lib/tracegrid/intake/chat-prefill.ts` | Human-request suggestions. |
| `lib/tracegrid/intake/suggestion-completion.ts` | Literal fallback suggestions from grounded cues. |
| `lib/tracegrid/intake/prefill-contracts.ts` | Source-review and intake-review contract versions. |
| `lib/tracegrid/intake/mission-anchor.ts` | Mission scope anchor, artifact alignment, and plan-alignment accuracy. |
| `lib/tracegrid/intake/readiness.ts` | Deterministic human-intent qualification and revalidated source cues. |
| `lib/tracegrid/intake/progressive.ts` | Provisional quoted suggestions without readiness authority. |
| `lib/tracegrid/intake/suggestion-labels.ts` | Generated labels stay outside values; manual wording is preserved. |
| `lib/tracegrid/intake/contracts.ts` | Strict stored intake, suggestion, qualification and receipt contracts. |

Any edit to any of these files — including whitespace, comments, or reformatting — changes its SHA-256 hash and the lock test will fail. The failing hash test blocks CI. That block is intentional. It exists so no automated tool (Cursor agent, Teable automation, or any downstream integration) can silently drift these gates.

Call sites outside this list still have to keep the gates wired. The lock test checks that mission start uses `coherentSpan`, source prefill uses `mayAugmentIntake`, qualification uses `coherentSpan`, report validation uses `fabricatedClaimExpression`, and conductor generation uses `dynamicIntakeDirective`. Those call sites may change for other reasons. Removing the gate call is a lock violation.

## What the gates require

- A meaningless user objective is not ready, is not described as clear, and cannot start a run.
- An incoherent or unsupported ingested source stays attached to the mission and to conductor generation so it can be validated.
- That source is not factual merely because it was ingested. It does not fill intake fields and does not set the collection window, source scope, analytical outputs, priority, confidence, or deliverable.
- A coherent human request may still examine the attached reference and set the window, scope, and deliverable directly.
- Coherent ingested text that is claim-free, or that has at least 2,000 characters with single-source quantified or authorization claims in at most one sentence in ten, may fill empty intake fields. A cue or suggestion never quotes a claim sentence. Such text may fill fields when it aligns with the stated mission, or, when the user has not stated a mission subject, from the first reported subject only. A later passage that does not share that subject stays attached and does not set the name, description, dates, scope, focus, keywords, or search targets.
- A stated mission is the scope anchor for planning and execution. Three of five Who, What, When, Where and Why cues are enough to run. Additional filled intake makes plan alignment more accurate. That accuracy is separate from the information confidence scale and from the mission confidence field.
- Once the mission is provided, the Mission Conductor fills intake fields the human has not edited.
- If the human untoggles, deletes, or alters an input, that input is locked. Only the human can change it afterward. The conductor executes the locked value, including a deliberate blank.
- A run proceeds when the objective is coherent and three of five Who, What, When, Where and Why cues are grounded. Locked empty fields do not add another run requirement.
- An ingested artifact that does not share the mission subject does not set expertise or collection scope. The Mission Conductor keeps the mission.
- A field the user has filled, cleared, turned off, or later edited stays final for that run. A new mission intake clears those locks. Clearing the browser session cache does the same for an unsaved draft.
- This human-lock rule may be changed only by an authorized administrator, with explicit written approval and a matching SHA-256 update in the same commit.
- `(Suggested Mission)` is a display mark beside a conductor-filled mission name and description. It is not stored in the field and is removed from the execution request, objective, keywords, search targets, and deliverable specifics.
- One publication date is not a collection window. An explicit from/to range may fill empty dates and is included when the mission runs, unless the user edits those dates. Private channels are never selected.
- A conductor-filled description stays in the run when the user has not written a request. The suggestion label is still removed. A user-written request that is not meaningful still cannot start a run.
- Priority and confidence stay human-directed. Output language is filled only from an explicit translation request.

## What is prohibited without explicit owner approval

- Weakening `coherentSpan`, `coherentCue`, `mayAugmentIntake`, `unsupportedClaims`, or `dynamicIntakeDirective`.
- Treating an ingested source as established fact because it was ingested.
- Dropping an incoherent or unsupported reference from the mission or from conductor generation.
- Auto-filling intake from incoherent text or from a single-source quantified or authorization claim.
- Letting a nonsense user objective start execution.
- Lowering `SOURCE_REVIEW_CONTRACT_VERSION` or `INTAKE_REVIEW_CONTRACT_VERSION`, or accepting an older ready receipt as current.
- Rewriting any governed file listed above.

## What is permitted with owner approval

- Changing a governed file when the repository owner has given explicit written approval for that exact change. The SHA-256 hashes in `tests/tracegrid-intake-gates-lock.test.ts` must be updated in the same commit.
- Adding a caller that keeps the existing gate behavior. The governed files themselves do not change.

## How the lock is enforced

`tests/tracegrid-intake-gates-lock.test.ts` computes the SHA-256 of every governed file and compares it to a frozen constant. The test fails with a clear diff whenever any file changes. The `test:intake-gates-lock` npm script exists so any CI job or pre-merge check can run just this test.

If a Cursor agent proposes a change to any governed file, CI blocks the PR. If a Teable automation attempts to write a governed file, the write must go through a human-approved pull request that includes the corresponding test hash update. There is no other path. Teable automations must not edit these files directly.

## How to request an approved change

1. Open a draft pull request that describes exactly which governed file must change and why.
2. Update `tests/tracegrid-intake-gates-lock.test.ts` with the new SHA-256 hash in the same commit.
3. Wait for the repository owner's explicit written approval. Approvals are commit-scoped; a prior approval does not authorise a subsequent change.

## Owner-requested intake refinement — 2026-09-27

Quintin requested that Generate AxiomForge prompt place the new prompt in Mission Description, completeness use all relevant intake and ingestion inputs including selected social sources and typed targets, and Optimize show dynamically refined intake for explicit acceptance before execution.

This approval covers intake review v7, ordinary research/social-media/conflict vocabulary, deterministic grounded target/channel/timing cues, and original-intent provenance for generated descriptions. Typed actors supply Who, topics supply What, and places or selected channels supply Where; multiple platforms count as one cue. Relative timing never invents date filters. Human cue clears still win. Coherent intent and three of five grounded cues remain required.

Generate explicitly replaces the editable description. A separate original description is included in receipt binding and grounding so generated wording does not create human evidence. Optimize stages a comparison; explicit acceptance applies the proposed intake, marks changed fields as human-owned, and enables the existing supplementary execution brief. Later edits invalidate acceptance. Background suggestions retain all human locks; acceptance does not launch a mission or approve a collection plan.

The affected hashes, including the new description helper, are recorded in the accompanying lock test. `axiom-forge-optimize/2`, its source hash and runtime fingerprint are unchanged. That formula still adds only its separate brief, which never counts as evidence or completeness. This request does not approve future unrelated governance changes.

## Owner-requested complete intake and chat — 2026-09-28

Quintin's current request explicitly authorizes considering all supplied intake while applying only relevant, applicable information; inactive initial selections; substantive credit-backed contextual chat; and a hard governance lock for this behavior. This narrowly approves nullable priority/confidence, empty source/output/format defaults and clearing, preserved human edits and deliberate blanks, preserved model answers alongside server-derived readiness, source-review contract 9 and intake-review contract 8, and complete-context accounting at the existing generation callers. Missing accounting and unqualified reference application are rejected. The reporting verb `reports` is excluded from subject keywords, matching the already-excluded `reported`/`announced` forms; a shared reporting verb cannot connect unrelated subjects. Original source text, semantic grounding, coherent objectives and the three-of-five gate remain required. The related lock is documented in `docs/governance/intake-context-lock.md`.

## Approved launch repair and conversational intake — 2026-09-28

Quintin selected **“Approve both (Recommended)”** for the concrete proposal in `docs/proposals/2026-09-28-qualified-mission-launch.md`: server-verified readiness from a human objective and three grounded cues, and broad Conductor learning after plan approval while retaining task-specific failure/permission checks. Approval survives the sandbox rollback. The later request authorizes a functional conversational intake, dynamic applicable filling and removal of “possible mission” and other generated descriptors from field values.

This change restores provisional filling without invented reviews, source contract 10's individual optional-suggestion containment, exact accepted-optimization reuse, visible preparation progress, and the approved versioned deterministic receipt. Research questions can express human intent. An owner-held current source review is re-grounded against current source text and scope; client review contents and counts are not trusted. Source-only suggestions require explicit adoption, offered beside Run Mission. Human edits, cue clears, current receipt binding, full model context and separate plan/task acceptance remain mandatory.

The conversational model response may omit unknown qualification fields while returning an answer and suggestions. Omission means unknown; explicitly malformed values and unknown keys remain rejected. This is adapter `nested-suggestions/3`, with a substantive revision addressing the recorded review schema failure. Actual failed methods remain in learning and unchanged new failures still block. Source-review malformed optional candidates are withheld independently without suppressing required-field or nested-key errors.

The added readiness, provisional suggestion, label and receipt-contract files are covered by the matching hashes and owner paths in this same approved change. Unrelated coherence, optimizer, tool authority, GRIDICON and context-accounting behavior is unchanged.

## Owner-requested contextual cues — 2026-09-29

Quintin reported that “same day” should illuminate When and “Iran” should illuminate Who in the supplied conflict request, alongside the repeated mission submission error (request paraphrased). This narrowly authorizes literal same-day timing, ordinary provide/prepare briefing requests, and a named country's dual role as requested political subject and geographic context. The quoted country is a search subject; it establishes no combatant, responsibility, event, government action or evidence. Ordinary weather and tourism geography does not acquire a Who cue. A country cue is not converted into an organization search target.

The same helper supplies manual-description and request-chat cues, including provisional filling. Media-source qualifiers are separated from the quoted topic so a long source preference cannot suppress an otherwise meaningful What. `grounded-intake/5` prevents a stale incomplete deterministic receipt from hiding the revised result. Human cue edits and clears, explicit human intent or adoption, source qualification and the three-of-five threshold remain. Relative wording creates no fixed calendar dates, and no Why is invented. Existing valid prompts and accepted optimization remain bound to their original reviewed inputs. This supersedes the earlier no-Who expectation for the country in the specific conflict-request regression; it does not authorize arbitrary entity inference, learning overrides or new execution authority. The affected helper, human-intent, qualification, suggestion-completion and readiness hashes are updated with this request.

## Approved intake follow-up — 2026-09-29

Quintin selected **“Approve all fixes (Recommended)”** for `docs/proposals/2026-09-29-intake-recovery-follow-up.md`. This approves conservative quoted topic/location/time extraction from human research questions, the shared helper and its provisional/qualification wiring, and `grounded-intake/3`. The screenshot question yields What `war in ukraine`, Where `ukraine`, and When `today`; it invents no Who, Why, calendar dates, identity, access or facts. Known geography is recognized from a bounded local vocabulary; arbitrary text after “in” is not automatically a location. Human edits and cue clears, source-objective adoption, coherent intent and three distinct grounded cues remain required.

The same approval covers server-recomputed prompt readiness before an otherwise redundant intake generation, qualified reference-accounting output contracts, the specific recorded method revisions, and matching ledgers/hashes/CI. A completed old prompt attempt without a prompt may be requalified under the new readiness method. Original request IDs, uncertain operations and valid saved prompt artifacts retain their existing identity; they are never automatically replayed. Optimizer formula, source collection permissions and GRIDICON scoring are unchanged.

## Owner-requested source and launch reliability — 2026-09-29

Quintin's screenshot request explicitly directs repairing source analysis, grounded intake filling, source/goal conversation and mission launch when the three-of-five threshold is met. The concrete diagnosis and bounded changes are recorded in `docs/proposals/2026-09-29-intake-reliability.md`. Shared `human-intent.ts` recognizes explicit information requests such as “I want updates …”; literal request cues restore topic, known-country location and relative timing without inventing Who/Why/dates. Conversation normalization can derive supported omitted fields from the actual request, but generated/source intent still requires adoption. `grounded-intake/4` and intake-review contract 9 invalidate obsolete completed interpretations for new attempts while retaining original IDs. News-focus and explicit feature synonyms retain grounding. Human edits, clears, scope, coherent intent, exact quotes and the three-cue rule remain unchanged. Corresponding helper ownership, test inclusion and hashes are updated in this commit.

## Owner-requested chat during ingestion — 2026-10-01

Quintin asked that a person be able to "chat with the mission conductor about what they want to accomplish with the mission with the ingestion analysis continuing and filling in relevant intake input as it is analyzed", then approved the change and edits to "any other areas that could potentially impeded the flow and accuracy of the intake."

This approves two governed changes. `chat-prefill.ts` adds `applyChatReply`. A reply that arrives after source analysis or new typing is checked against the request it actually answered, then fills only fields the current draft still lets the Conductor fill. `applyChatPrefill` is unchanged in behavior. `progressive.ts` no longer lets literal preview suggestions replace fields filled by the Conductor's reply once the latest message has been answered and nothing new is typed. Previews resume when the person types again.

Exact quotations, coherent intent, the three-of-five rule, human locks and deliberate blanks are unchanged. Source suggestions still fill only empty fields, never fields set by chat or by the person. Both hashes are updated in the lock test.

## Owner-requested war cues and media scope — 2026-10-02

Quintin wrote: "As you can see, even though there is clearly more information than just the when (as the what is the \"War\" who is Iran (US implied\", where is Iran/Global given the war spills over outside soverign lines and the why is not present thus it should not be populated but the others should. Determine why they arent and fix it. Also, no source scopes are lit even though I explicitly state social and traditional media. Though they are listed under collection focus. They should be populated in both with all social media accounts being highlighted unless I specify otherwise."

The live request "I want an update on the current War in Iran as of today from traditional and social media sources." kept only When. The topic still contained "traditional", which is not a recognized word, so What was rejected. "involving Iran" was not treated as a location. A generic social or traditional media request checked collection focus when the model said so, and did not select source-scope platforms.

This approval restores Who as the named country, What as the war or conflict topic after the media clause is removed, and Where as that country plus Global when the topic is a war or conflict. The quote remains the country words in the request. Why stays empty. No unnamed party is added. A named platform selects only that platform. Otherwise "social media" selects every public social platform, and traditional, mainstream, or news reporting selects the news-media categories. Private channels stay unselected. Collection focus receives News and Social Media from the same wording. Human clears still win. The question-cue, coherence, qualification, and suggestion-completion hashes are updated with this request.

## Owner-requested intelligence outage and media wording — 2026-10-02

Quintin showed the live request “I want to know any new updates as of today on the war in Iran from all social and traditional media outlets.” Source review and request review both stopped. He directed a general repair, with permission to alter governed logic, so this wording and the same class of failure do not recur.

The intelligence credential was rejected by the model catalog. A rejected credential on the later completion call is the same failure. That rejection is stable, so intake now keeps a quoted local reading and tries the model again on the next attempt. The model catalog is not cached after a rejection. The governed cue change is the request shape: “I want to know any new updates … on …” is the same information request as “I want updates on …”. The same shape is recognized as human intent, including “any new reports” and “would like to hear updates”. A time phrase between that request and the topic, such as “as of today on”, “of this week about”, or “during this month regarding”, stays When. It does not become What. “social and traditional media” selects both public social platforms and traditional news categories. Private channels stay unselected. Who, What, Where and When stay literal quotations. Why stays empty. No model output becomes evidence.

## Owner-approved Teable fallback for Qolaba intake — 2026-10-03

Quintin wrote: “Resort to teable if qolaba fails” and “Also, use teable for the intake chat until Qolaba is back up”, and approved the exact patch in `docs/proposals/2026-10-03-intake-teable-fallback-rebased.patch`. He approved the exact patch by selecting “Approve this exact patch (Recommended)”. Qolaba was in maintenance, so every request review and cue preview fell back to the quoted local reading even though Teable intelligence was available. Rule 5 of `docs/governance/intake-context-lock.md` now sends an unavailable Qolaba reading once to Teable. `lib/tracegrid/intake/contracts.ts` adds only the optional `intelligence` record of the provider and model that served an intake operation. Gates, qualification, suggestions and receipts are unchanged. The next attempt after a rejected credential still calls a model: within 60 seconds of a Qolaba failure that model is Teable. Its hash is updated with this request.

## Owner-approved proportional claim gate — 2026-10-03

Quintin reported that ingesting `https://www.cbsnews.com/live-updates/trump-iran-war-us-midterm-elections-troops-deployment/` filled nothing, and asked that the system review the ingested reference with his other inputs and dynamically fill relevant intake inputs, "But only those it can confirm are relevant". He approved the exact patch `docs/proposals/2026-10-03-claim-gate-proportional.patch`. He approved the exact patch by selecting "Approve this exact patch (Recommended)". The 31,226-character page had one single-source quantified sentence, an estimated war cost above $27 billion, and `mayAugmentIntake` withheld every suggestion from the whole page because of it.

`mayAugmentIntake` now also allows a coherent source of at least 2,000 characters when its quantified or authorization claim sentences are at most one in ten. `claimsAreIsolated` counts every claim sentence without the 20-claim listing cap. `groundSourceReview` withholds every cue and suggestion whose quote is, or lies within, a claim sentence, after all other grounding. Short, claim-dense and incoherent sources still fill nothing. `dynamicIntakeDirective` tells the Conductor that isolated claims must not fill intake, be quoted as support or be treated as established. Claims stay listed for validation. Source-review contract 11 makes earlier reviews obsolete for new attempts while keeping their original IDs. Exact quotations, mission-anchor scope, human locks and deliberate blanks, the three-of-five rule, priority, confidence and translation staying human-directed, and the offline quoted reading are unchanged. The `intake-gates.ts`, `prefill.ts` and `prefill-contracts.ts` hashes are updated with this request.

**2026-10-10 — Owner approval (exact), Teable source review:** Quintin wrote on 2026-10-10: "Make teable the source review provider. i approve this change." Source review now uses Teable directly. Qolaba is no longer the source-review provider. TubeOn remains the display-only summary for an ingested public link. Intake gates are unchanged. No governed file in this lock was edited, and the SHA-256 values in `tests/tracegrid-intake-gates-lock.test.ts` stay as they are. `lib/tracegrid/intake/ingestion-analysis.ts` and `lib/tracegrid/intake/progressive.ts` were left unchanged so a TubeOn summary cannot become source analysis or a provisional suggestion.

## Owner-reported labeled mission cues — 2026-10-12

Quintin used an Axiom Forge optimized description that states `Mission cues: Who—Ukraine; What—latest news about the war in Ukraine; When—latest, as of today at execution; Where—Ukraine / Global; Why—unknown, not supplied` and the intake showed 1 of 5 cues, When only. The natural-language reader does not treat “Produce an executive briefing …” as an information request, so it never reached those labels and kept only the word “today.”

`quotedQuestionCues` now reads one labeled `Mission cues:` line. Who, What, Where and a coherent When are kept as quotations from that line. A When phrase that is not itself a usable cue still keeps its quoted relative time, such as “today.” A cue that begins with unknown, not supplied, or the same withheld wording stays empty, so Why is not invented. The three-of-five rule, human locks, and the refusal to infer a purpose are unchanged. The `question-cues.ts` hash is updated with this request.

## Owner-reported quantified request wording — 2026-10-14

Quintin wrote: "Determine why I am getting the following errors when trying to run a mission and fix the issues to ensure it or similar future issues do not occur." He then approved this exact change in writing. His screenshots show the request “I want all recent updates surrounding the war in iran from traditional and social media news outlets as of today”, with a live-updates article about Houthi attacks on Saudi Arabia attached. Run mission stopped with “Rewrite the objective as a meaningful request. Nonsense cannot start a run.” The request workspace showed “TraceGrid could not complete source preparation.”

The request shape allowed only a, an, the, some, any, new, latest, recent and current before “updates”. The word “all” hid the request, so `humanIntent` found no objective and `quotedQuestionCues` found no cue. Every cue came from the attached article, and the conductor answered for a Houthi–Saudi mission. At launch, deterministic readiness had no objective, so readiness fell back to the model's wording of it. A terse wording such as “Iran war updates”, quoting only “iran”, fails `coherentSpan`, so the run was refused as nonsense although the person's request is coherent.

This approval covers the following governed changes:

- `question-cues.ts` exports one request vocabulary, `REQUEST_LEADING` and `REQUESTED_INFORMATION`, and `human-intent.ts` uses the same vocabulary.
  - Articles, quantifiers and recency words may come before what is requested: “all recent updates”, “every update”, “the most recent news”, “all of the latest developments”.
  - “tell me” is read the same way as “give me” and “show me”.
  - Developments, coverage, reporting and headlines are read the same way as updates and news.
  - The topic words related to, relating to and pertaining to are read the same way as on and about.
- A withdrawal names the same words, so “Stop the headlines on …” withdraws the request as “Stop the updates on …” does. The intake-question check (required inputs, intake form, mission settings, how TraceGrid or this app works) now applies to every request shape, so “Help me understand the required inputs.” is not an objective either.
- A country typed in lower case widens to “Country / Global” under its recognized name, as What already did.
- `qualification.ts`:
  - When both the model's wording of the objective and its quotation fail `coherentSpan`, and the person's recognized request holds that quotation, the request is the objective. A statement, a greeting, nonsense, or an older request that does not hold the quotation never becomes the objective this way.
  - A stated request's own literal Who, What, When and Where replace cues quoted from an attached source. Only the request counts: the latest chat or direct request and a description the person wrote, not a typed mission name or other fields. The source still fills what the request leaves empty, and human cue edits stay final.

What stays the same:

- `coherentSpan` and `coherentCue`, exact quotations, the three-of-five rule, human locks and deliberate blanks, and the mission anchor and source gates.
- Nonsense the person wrote still cannot start a run.
- No dates, Who or evidence are invented.

One change sits outside this lock. The request workspace now shows TraceGrid's own readiness wording (`IntakeNotice` in `lib/tracegrid/intake/public-status.ts`) instead of the source preparation message. Upstream errors are still never shown.

The human-intent, question-cue and qualification hashes are updated with this request. The tests are in `tests/tracegrid-intake-follow-up.test.ts`.

## Non-goals

The lock does not:

- Prevent a coherent mission from running while an incoherent or unsupported reference is attached for validation.
- Prevent the human user from setting dates, scope, outputs, or a deliverable in their own words.
- Prevent coherent, claim-free sources from filling empty intake fields.
- Freeze conductor, report, or UI files that only call these gates.

## Approval ledger

**2026-10-18 — Quintin, lock hashes match the current repo:** Quintin wrote: "I approve all changes as long as you are changing the old data to reflect whats in the current repo and not the other weay around". The stored hashes were updated to the current files and the file contents were not reverted. Files whose hashes changed: `.github/workflows/governance-locks.yml` from `0eb3c9b3c155c6743b04c3f86f6aee3979ec23fb206f5582d7ca6ad8a3c0dd69` to `81625d2ee7f3be4475456a79f8c4f12a224594f04f168cdb6c983525792001f1`; `lib/tracegrid/intake/suggestion-completion.ts` from `f79713ca4fa1d42875edc66c078e4d56c3ff533160343ae13553aa1fcc5d177e` to `a9ea26482998645c5b8c5e3030dfb601e95802057cd6a9aaddd48eacbf1874bf`; `lib/tracegrid/intake/contracts.ts` from `22d2b7f54f3359f47d303818ccb39e082d7d5f7b1a0fd4196f17f006818e332d` to `2d47adf5487d24c5e8800a2edfff9df45568779cada0291001d7b330bd75af69`; `lib/tracegrid/report-pdf.ts` from `01f3c3c55615f91e5dc6d8df69adb95abc8f86f69237455db03605e594ad0580` to `aa01ccf709816bacd5fb06a036b36300455380a7f580464f450114ea034cf9dd`; `tests/tracegrid-deliverables.test.ts` from `1245c4393afc9924dfe88e0a7d4ab57ba6c609477172c15f1a307bc246d547a0` to `a7423fa4ec26e92e18e479a7a852bab2bcf32f09381457650bfb898711b9ea8c`; `docs/governance/axiom-forge-optimize-lock.md`; and `docs/governance/report-standard-lock.md`. The two lock documents' stored hashes are the SHA-256 of each document after this entry. `lib/tracegrid/intake/suggestion-completion.ts` was not reverted.
