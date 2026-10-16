# DISARM / ATT&CK → GRIDLOCK mapping — architecture, draft matrix & evaluation plan (15 October 2026)

Investigation and proposal for Quintin's review. **Nothing here changes code, activates baselines, populates tables, changes permissions, alters routing logic, or publishes.** It extends `claude/framework-integration-proposal.md` with the deeper mapping-model analysis, a source-grounded draft matrix, and an evaluation plan, now that the catalogs have actually landed on `main`.

Throughout, three labels separate epistemic status:
- **[VERIFIED]** — read in current code/data on `main` @ `9b8583e` (clone of `qlconsulting/tracegrid_app`) or in the pinned DISARM source.
- **[PROPOSED]** — a design choice I'm recommending, not built.
- **[OPEN]** — a question only you can answer, or an input I could not access.

And five distinctions are held throughout, because the whole proposal turns on them:
1. A **collection hypothesis** (a reason to look) is not an **observed technique** (a cited finding).
2. A **framework relationship** (DISARM↔ATT&CK link in the source) is not a **cross-framework equivalence** (same behavior).
3. Confidence in a **mapping** (this technique is worth collecting for) is not confidence in a **finding** (this technique occurred).
4. **Semantic relevance** (the words match) is not **collection capability** (a connected tool can actually gather the evidence).
5. An **unavailable capability** (no tool is connected/eligible) is not a **failed collection attempt** (a tool ran and found nothing).

---

## 0. What is actually true today (verified baseline)

Before any proposal, the as-built state, because the routing docs contain historical experiments and the catalogs are newly staged.

**GRIDLOCK routing [VERIFIED]** (`lib/tracegrid/gridlock/*`, `lib/tracegrid/conductor/*`):
- Path: `missionIntake` → `missionToolMap` → `routeMission(intake, history, reader, source)` → `resolveIntake` (intake → 11 doctrinal capabilities → 12 Abstract MCP Categories) → `bindTools` (Mission Tool Map rows by category) → `planningCatalog(state, 8, routing)` → `plannerCatalog` (≤48 tools) → authorized execution.
- Category resolution is **hybrid**: `Final = 0.5·vector + 0.3·lexicon + 0.2·UI`, local `all-MiniLM-L6-v2` embeddings with a lexical fallback; a category is inferred at text-part ≥ 0.15, a doctrinal match always infers its categories. The 12 categories: `GEOPOLITICAL_RISK, OPEN_WEB_INTEL, REALTIME_MONITORING, CORPORATE_REGISTRY, PEOPLE_SOURCING, POLICY_RESEARCH, BOOKS_WIKI, FINANCIAL_MARKETS, CRIME_PUBLIC_SAFETY, INFORMATION_INTEGRITY, MEDIA_EXTRACTION, REFERENCE_HOLDINGS`.
- Tools are joined to categories **and** agents **in the Mission Tool Map (Teable), not in code**. A row is usable only if `renderable && agentIds.length`. Collectors: **a3 Public page collection** ("Browser Collector"), **a4 Public social monitoring** ("Signal Monitor"), **a5 Entity discovery**, **a7 Entity and record research** (plus a1/a2 conductor/planning, a6 validation, a8–a12 extraction/local/technical/QA/sentiment). `assertAgentAssignments` refuses tasking an agent a source outside its contract.
- **Candidate categories** (next two by text evidence, `minimumText 0.05`) are already **bound and routable** today — the `candidate` label is display/ranking only, not an eligibility gate.
- **Execution rule on `main` [VERIFIED]** (`conductor/gridlock-grants.ts`): *"A tool GRIDLOCK routed for this run executes without a separate owner approval, whatever its effect"* — the per-task approval bypass is scoped to `task.purpose === 'collection'` (`runtime/durable-store.ts:58`); containment still refuses automations/outbound/external writes first, and a non-routed write/unknown/credit tool still needs exact-task approval. **Your decided reversal ("GRIDLOCK trumps agent autonomy" — a routed non-read tool still needs exact-task approval) is not on `main` yet.** This single fact dominates the mapping-model choice (§2).
- GRIDLOCK has **zero** reference to the framework catalogs or the mapping table. They are unrelated systems today.

**Framework catalogs [VERIFIED]** (`lib/tracegrid/intelligence/framework-*.ts`, `docs/reference/framework-catalogs.md`, `docs/verification/2026-10-15-framework-catalogs.md`):
- All three baselines **Staged**, owner-approval blank; a read requires exactly one approved+verified Active Baseline per framework, so **Active Baseline reads return empty until you activate** — empty is not missing.
- Counts match the brief: DISARM Red 391 techniques, Blue 140 countermeasures, 4 phases / 16 tactics per version; ATT&CK Enterprise 15 tactics, 706 techniques/sub, 44 mitigations; 1,336 catalog rows + 3 registry rows; mapping table empty. Pins: DISARM `49df5f6…`, ATT&CK `20664a8…`. Licenses present (DISARM CC BY-SA 4.0 with the documented README/CC BY 4.0 discrepancy; MITRE ToU).
- The run-time reference path is a **lexical selector** (`frameworks.ts:38-42`): tokenize the query (≤80 terms), score `id +12 / name substring +3 / summary substring +1`, take the **top 24**, then pad with related countermeasures/mitigations to **36** total. It feeds Information Domain Analysis, Entity Search, and the dictionary API as **context, projected to ≤280-char summaries** — the verbatim `Official Description` field is never even read by the reader. A term match is explicitly *not* evidence of intent/attribution/coordination/equivalence.
- The **TraceGrid Technique Mapping** table (`tblmSAwuJRigFwl8xws`) is **empty, admin-only, excluded from the reader schema and public projection, with no reader and no routing integration**. Its fields: Mapping Key; DISARM Technique (single link → Red); ATT&CK Technique (single link); Collectors (multi: `a3 Browser Collector, a4 Signal Monitor, a5, a7`); GRIDLOCK Categories (multi: the 12); Report Sections (multi: IDA Narratives, IDA Information Integrity, IDA Audience Lines, Entity Authenticity & Content Reliability, Entity Influence Exposure); Curation Status (Draft/Reviewed/Approved); Curated By/Date; Notes.
- **[OPEN / missing input]** The repo holds **no catalog row data and no full official descriptions** — only schema and (via Teable) 280-char summaries. The parsed records are in `outputs/framework-catalogs-20261015` outside the repo (not on the connected device path I can see). For this proposal I therefore grounded the DISARM side in the **pinned upstream source** (DISARM v1.6.1 @ `49df5f6`, which I cloned and read verbatim); the ATT&CK crosswalks are grounded against the staged ATT&CK v20.0 rows. **[RESOLVED 2026-10-16]** the owner provided the full staged export; counts, staging and all 22 DISARM rows are confirmed and the ATT&CK crosswalks grounded in real v20.0 techniques — see §10.

---

## 1. Architecture recommendation (concise verdict)

**Adopt the hybrid (Option C), but build it report-enrichment-first and gate the collection-hypothesis half behind the execution-rule change.**

Concretely, two layers with a hard wall between them:

- **Layer E — Report enrichment (build now, safe under any execution rule).** A reviewed mapping attaches DISARM (and, where justified, ATT&CK) technique IDs to **already-observed, already-cited** behaviors in Information Domain Analysis and Entity Search, and selects the report section(s) the tag belongs in. It never touches collection or routing. This is pure classification-on-top, under the existing "amplification ≠ attribution" and accuracy-before-depth discipline, and passes the output-leak guard (IDs/names/public summaries only; collectors/categories/routing stay server-side).

- **Layer H — Collection hypothesis (design now, build later, owner-gated).** A **Reviewed** mapping emits a *collection hypothesis*: "a mission whose question implicates technique X should consider evidence requirements E, which these GRIDLOCK categories and collectors could gather." This enters the Conductor **as a candidate suggestion alongside GRIDLOCK's own category resolution — never as a tool-authority grant** — and is subject to the owner's normal plan approval, exact-task approval, source scope, and containment. Evidence **validation** in the analyst rounds, not the mapping, decides whether technique X is *assessed as observed* and therefore classified into a report section.

**Why this and not the pure alternatives:**
- *Pure report-enrichment (A)* is safe but leaves the brief's most valuable idea — using the frameworks to make collection more complete — on the table. Keep it as the floor, not the ceiling.
- *Pure collection-routing (B)* is the dangerous one **specifically because of the verified execution rule**: on `main`, a GRIDLOCK-routed collection tool runs with no exact-task approval. If a curated mapping row could add a GRIDLOCK category, then an **admin editing a reference-overlay table would be silently expanding the set of tools that auto-execute for collection** — reference data acquiring routing authority, exactly what the catalogs' "closed external standard, never Operational Contradictions / Approved Override" posture forbids in spirit. That is unacceptable until routed non-read tools require approval.
- *Hybrid (C)* lets reviewed mappings **inform** collection while keeping **evidence validation** in charge of findings and keeping the owner's gates in charge of authority. It matches the existing split (data in Teable, logic locked; GRIDLOCK resolves, the owner authorizes).

**The sequencing hook:** Layer H should ship only after the execution rule becomes "a routed non-read tool still needs exact-task approval" (your already-made decision, not yet on `main`). Until then, a mapping-driven category must be treated as **read-only candidate evidence** (it may add read collectors, which are already approval-free, but must not expand write/outbound/credit authority), or deferred entirely. Layer E needs none of this and can proceed immediately.

**One structural caution [VERIFIED behavior, design implication]:** GRIDLOCK already binds candidate categories' tools. So "add a category as a hypothesis" is *not* a no-op — its tools become routable. Layer H must feed hypotheses as a **distinct, labelled, owner-visible input** (e.g., a `framework-hypothesis` reason on the routing record), not by quietly widening `result.categories`, so the owner can see and veto the framework's influence on collection.

---

## 2. The mapping model, relation by relation (A–G)

The brief's seven relationships, mapped onto the verified architecture. This is the decision flow; §3 diagrams it.

| | Relationship | Where it lives | Control |
|---|---|---|---|
| **A** | Mission question → candidate framework concepts | `frameworks.ts` lexical selector (today) → **[PROPOSED]** reviewed-mapping lookup keyed by resolved GRIDLOCK category + mission features | Retrieval only; never evidence |
| **B** | Framework technique → observable evidence requirements | **[PROPOSED]** curated `Observables`/`Evidence` on the mapping row (not in schema yet — §5) | Curation; this is the heart of Layer H |
| **C** | Evidence requirement → doctrinal capability / GRIDLOCK category | **[PROPOSED]** mapping's GRIDLOCK Categories, but **routed through** `resolveIntake`, not instead of it | GRIDLOCK owns category resolution; mapping only nominates candidates |
| **D** | Category → eligible collectors & dynamically bound tools | `bindTools` + Mission Tool Map (today) | **Unchanged.** Tool availability, agent eligibility, renderable/active still decide — the mapping's `Collectors` are an *eligibility hint to verify*, never a grant |
| **E** | Collected evidence → supported technique assessment | Analyst rounds (IDA/Entity Search) + validation (a6) | **Evidence validation decides findings**, not the mapping |
| **F** | Supported assessment → report section + defensive refs | Layer E: mapping's Report Sections + DISARM Blue / ATT&CK mitigations | Owner-reviewed; public output shows IDs/names/summaries only |
| **G** | DISARM ↔ ATT&CK relationship | Only where the **source** carries it (392 Blue→Red, 1,477 ATT&CK mitigation→technique are relationships; cross-framework equivalence is almost never asserted) | Label the relation type explicitly; never force 1:1 |

Relation **D** is the firewall: **semantic/curated relevance never becomes collection capability.** A mapping saying "T0098 Inauthentic News Sites → CORPORATE_REGISTRY (domain ownership)" is a *hypothesis*; whether any connected, eligible tool can actually pull WHOIS/registration for that domain is decided by `bindTools` at run time, and a gap there is reported as a **capability gap**, not a failed collection.

---

## 3. Proposed mapping & decision flow (diagram)

```mermaid
flowchart TD
  Q[Mission question + features + source scope] --> RES[GRIDLOCK resolveIntake<br/>hybrid category resolution]
  subgraph REF[Framework reference - read only, Active Baseline]
    SEL[Lexical selector 24/36<br/>context only, not evidence]
    MAP[(Reviewed TraceGrid<br/>Technique Mapping)]
  end
  Q --> SEL
  RES -->|resolved + candidate categories| HYP{Layer H:<br/>reviewed mapping<br/>-> collection hypothesis}
  MAP -.keyed by category+features.-> HYP
  HYP -->|labelled candidate evidence requirement<br/>NEVER a tool grant| PLAN[Conductor plan]
  RES --> BIND[bindTools + Mission Tool Map<br/>eligibility, renderable, agentIds]
  HYP -.suggested collectors to VERIFY.-> BIND
  BIND --> PLAN
  PLAN --> APPR{Owner gates:<br/>plan approval,<br/>exact-task approval,<br/>containment, source scope}
  APPR --> COLL[Authorized collection<br/>a3/a4/a5/a7]
  COLL --> VAL[Analyst rounds + validation a6<br/>EVIDENCE decides findings]
  VAL -->|technique assessed as OBSERVED + cited| TAG[Layer E:<br/>DISARM/ATT&CK tag + confidence]
  VAL -->|not supported| ABST[Abstain / report as gap]
  TAG --> SEC[Report section + Blue/mitigation refs]
  SEC --> OUT[Public report: IDs + names + summaries<br/>routing/collectors stay server-side]
  MAP -.report-enrichment only.-> TAG
```

Read it as: GRIDLOCK still resolves categories and binds tools from the mission text; the reviewed mapping only *nominates* collection hypotheses and candidate collectors (dotted = advisory, never authority); owner gates and containment are unchanged; **evidence validation**, not the mapping, promotes a technique to "observed"; only then does Layer E tag it and place it in a report section with defensive references.

---

## 4. Source-grounded draft mapping matrix

Ground rules honored: full DISARM descriptions are from the **pinned v1.6.1 source** (`github.com/DISARMFoundation/DISARMframeworks` @ `49df5f649e16dfbf11e3859913c256c875c02692`); identity is **framework + version + official ID** (never a bare ID or name); every row is **Curation Status = Draft**; relation types are labelled; one-sided and "no defensible mapping" are allowed; no ATT&CK ID is asserted as verified (ATT&CK v20.0 rows were not readable — see §0/§6). Countermeasures are the DISARM Blue counters the source links to that technique. **These are collection hypotheses and classification aids, not findings.**

Mapping Key scheme (version-scoped): `TGM-D1.6.1-<TechID>` (DISARM-primary) or `TGM-D1.6.1-<TechID>+A20.0-<AttackID?>` (crosswalk). Collectors use the table's option labels.

> Legend for each entry: **DISARM ID (v1.6.1) · name · tactic/phase** → source rationale · relation type · doctrinal capability · GRIDLOCK category (primary; secondary) · observables & evidence · benign/disconfirming/abstention · eligible collectors + capability gaps · report section(s) · defensive refs · confidence (basis) · Mapping Key.

### Group 1 — Inauthentic identity & legitimacy (Entity Search core)

1. **T0143.002 · Fabricated Persona · TA16 Establish Legitimacy (Prepare).** Source: an individual/institution "pretending to have a persona without any legitimate claim to that persona." Relation: **DISARM-primary, one-sided** (no ATT&CK equivalent). Capability: IDENTITY_INTELLIGENCE. GRIDLOCK: **PEOPLE_SOURCING** (primary); OPEN_WEB_INTEL (secondary). Observables/evidence: claimed credentials vs verifiable record; account-creation date vs claimed history; reused/stock/AI profile imagery; cross-platform identity inconsistencies. Benign/disconfirm/abstain: pseudonymity and privacy are not fabrication; a verified authentic persona (T0143.001) disconfirms; **abstain** if identity can't be independently corroborated. Collectors: a5 Entity discovery, a7 Entity & record research (primary); a4 for behavior. Capability gap: no identity-verification/KYC tool is a connected collector today — verify at bind time. Report: **Entity Authenticity & Content Reliability**. Defensive: — (no Blue counter linked in source). Confidence: **High** (directly observable, central to Entity Search). `TGM-D1.6.1-T0143.002`.

2. **T0097.102 · Journalist Persona · TA16 (Prepare).** Source: presents as reporter/journalist; "presenting as a journalist is not an indication of inauthentic behaviour," but actors fabricate journalists for legitimacy. Relation: **DISARM-primary; conditional on T0143.002** (only adversarial when the persona is fabricated/co-opted). Capability: IDENTITY_INTELLIGENCE. GRIDLOCK: PEOPLE_SOURCING (primary); OPEN_WEB_INTEL (secondary). Observables: byline footprint, outlet affiliation, press credentials, publication history. Benign/disconfirm/abstain: **most journalists are authentic** — this row must never fire on persona type alone; **abstain unless paired with fabrication/co-option evidence.** Collectors: a5, a7. Report: Entity Authenticity & Content Reliability. Confidence: **Medium** (high false-positive risk; explicitly a conditional, not a standalone, mapping). `TGM-D1.6.1-T0097.102`.

3. **T0146.007 · Automated Account Asset · TA15 Establish Assets (Prepare).** Source: "an account which is displaying automated behaviour, such as republishing or liking other accounts' content." Relation: DISARM-primary. Capability: IDENTITY_INTELLIGENCE / PATTERN_OF_LIFE. GRIDLOCK: **PEOPLE_SOURCING** (primary); **REALTIME_MONITORING** (secondary). Observables: posting cadence/regularity, duplicate content, follower/following anomalies, burst timing. Benign/disconfirm/abstain: scheduled brand/newsroom automation is legitimate; **abstain** without behavioral evidence over time (a single snapshot can't establish automation). Collectors: a4 Signal Monitor (primary), a5. Capability gap: temporal/behavioral sampling depends on tools that return timestamps — verify. Report: Entity Authenticity & Content Reliability; IDA Information Integrity. Confidence: **Medium-High** (observable, but needs longitudinal data). `TGM-D1.6.1-T0146.007`.

4. **T0145.002 · AI-Generated Account Imagery · TA15 (Prepare).** Source: AI-generated profile imagery used "to present themselves as a real person without compromising their own identity." Relation: DISARM-primary. Capability: IDENTITY_INTELLIGENCE. GRIDLOCK: PEOPLE_SOURCING (primary); MEDIA_EXTRACTION (secondary, to fetch the image). Observables: GAN artifacts, reverse-image uniqueness, stock/copied imagery. Benign/disconfirm/abstain: AI avatars are a mainstream privacy choice; **abstain** absent corroborating inauthenticity; detector outputs are probabilistic — treat as indicator, not proof. Collectors: a3 (fetch image), a5. Capability gap: no synthetic-image detector is a connected collector today. Report: Entity Authenticity & Content Reliability. Confidence: **Medium**. `TGM-D1.6.1-T0145.002`.

5. **T0098 · Establish Inauthentic News Sites · TA16 (Prepare).** Source: "imposter news sites… superficial markers of authenticity… many can be quickly exposed with reference to their ownership, reporting history and advertising details." Relation: DISARM-primary. Capability: ORDER_OF_BATTLE_NETWORKS / OPEN_SOURCE_COLLECTION. GRIDLOCK: **OPEN_WEB_INTEL** (primary); **CORPORATE_REGISTRY** (secondary — ownership/registration). Observables: domain registration/WHOIS, hosting, publication cadence, syndication/duplication, ad-tech IDs, ownership disclosures. Benign/disconfirm/abstain: new/low-quality ≠ inauthentic; partisan ≠ imposter; **abstain** without ownership or duplication evidence. Collectors: a3 (public pages), a7 (records/registration). **Capability gap (important): WHOIS/domain-ownership and ad-tech collectors may not be connected — this is a prime "capability gap, not failed attempt" case.** Report: Entity Authenticity & Content Reliability; IDA Information Integrity. Confidence: **High** (well-defined public observables). `TGM-D1.6.1-T0098`.

6. **T0100 · Co-Opt Trusted Sources · TA16 (Prepare).** Source: "infiltrating or repurposing a source to reach a target audience through existing, previously reliable networks" (news outlets, academic publications, blogs). Relation: DISARM-primary. Capability: INFORMATION_ENVIRONMENT. GRIDLOCK: OPEN_WEB_INTEL (primary); INFORMATION_INTEGRITY, PEOPLE_SOURCING (secondary). Observables: editorial/ownership change, sudden narrative shift, author/outlet relationship changes. Benign/disconfirm/abstain: editorial evolution and ordinary acquisitions are benign; **abstain** absent evidence of covert direction. Collectors: a3, a7. Report: Entity Authenticity & Content Reliability; IDA Information Integrity. Confidence: **Medium** (co-option is hard to evidence publicly). `TGM-D1.6.1-T0100`.

### Group 2 — Manipulated & synthetic content (content reliability)

7. **T0086.002 · Develop AI-Generated Images (Deepfakes) · TA06 Develop Content (Prepare).** Source: "AI-generated falsified photos, videos, or soundbites… synthetically recreating an individual's face, body, voice." Relation: DISARM-primary. Capability: DOCUMENT_AND_MEDIA_EXPLOITATION. GRIDLOCK: **MEDIA_EXTRACTION** (primary); INFORMATION_INTEGRITY (secondary). Observables: provenance/C2PA, detector scores, inconsistencies, first-seen vs claimed-event time. Benign/disconfirm/abstain: labelled satire/art/VFX is benign; detectors are probabilistic — **abstain** on detector score alone. Collectors: a3 (fetch), a8 extraction (artifact handling). Capability gap: no deepfake detector as a connected collector. Report: IDA Information Integrity; Entity Authenticity & Content Reliability. Confidence: **Medium-High**. `TGM-D1.6.1-T0086.002`.

8. **T0088.001 · Develop AI-Generated Audio (Deepfakes) · TA06 (Prepare).** As above for audio (voice clones). Relation: DISARM-primary. GRIDLOCK: MEDIA_EXTRACTION (primary); INFORMATION_INTEGRITY. Observables/benign/abstain/collectors: mirror T0086.002 for audio. Report: IDA Information Integrity. Confidence: **Medium**. `TGM-D1.6.1-T0088.001`.

9. **T0086.003 · Deceptively Edit Images (Cheap Fakes) · TA06 (Prepare).** Source: "less sophisticated… slowing, speeding, or cutting footage to create a false context." Relation: DISARM-primary. GRIDLOCK: MEDIA_EXTRACTION (primary); INFORMATION_INTEGRITY. Observables: reverse-image/earliest-instance, original vs edited comparison, context mismatch. Benign/disconfirm/abstain: legitimate editorial cropping; **abstain** without the original for comparison. Collectors: a3. Report: IDA Information Integrity. Confidence: **Medium** (needs the original). `TGM-D1.6.1-T0086.003`.

10. **T0084.003 · Deceptively Labelled or Translated · TA06 (Prepare).** Source: "take authentic content… add deceptive labels or deceptively translate… into other languages." Relation: DISARM-primary. GRIDLOCK: INFORMATION_INTEGRITY (primary); MEDIA_EXTRACTION, OPEN_WEB_INTEL. Observables: source-vs-republished comparison, translation fidelity, caption/label vs content. Benign/disconfirm/abstain: honest translation/summary is benign; **abstain** without the authentic source. Collectors: a3, a7. Report: IDA Information Integrity. Confidence: **Medium**. `TGM-D1.6.1-T0084.003`.

11. **T0085.003 · Develop Inauthentic News Articles · TA06 (Prepare).** Source: "false or misleading news articles aligned to their campaign goals or narratives." Relation: DISARM-primary; relates to T0098 (where they're hosted). GRIDLOCK: INFORMATION_INTEGRITY (primary); OPEN_WEB_INTEL. Observables: factual checks vs record, byline/outlet authenticity, syndication pattern. Benign/disconfirm/abstain: error/opinion ≠ inauthentic; **abstain** absent falsity + coordination evidence. Collectors: a3, a7. Report: IDA Information Integrity; IDA Narratives. Confidence: **Medium**. `TGM-D1.6.1-T0085.003`.

### Group 3 — Narratives (IDA core)

12. **T0022 · Leverage Conspiracy Theory Narratives · TA14 Develop Narratives (Prepare).** Source: conspiracy narratives "appeal to the human desire for explanatory order… especially appealing when an audience is low-information, marginalised… an important component of the 'firehose of falsehoods' model." Relation: DISARM-primary. Capability: INFORMATION_ENVIRONMENT. GRIDLOCK: **INFORMATION_INTEGRITY** (primary); POLICY_RESEARCH, OPEN_WEB_INTEL (secondary). Observables: narrative recurrence across sources, known conspiracy motifs, framing. Benign/disconfirm/abstain: genuine dissent/skepticism is not a conspiracy op; **abstain** from attributing intent — name the narrative, not the actor. Collectors: a3, a4. Report: **IDA Narratives**; IDA Information Integrity. Defensive (Blue, source-linked): C00096 Strengthen always-truth-teller institutions; C00119 Engage payload and debunk; C00156 Better tell your story; C00161 Coalition building; C00164 compatriot policy. Confidence: **High** (observable in content). `TGM-D1.6.1-T0022`.

13. **T0003 · Leverage Existing Narratives · TA14 (Prepare).** Source: "Use or adapt existing narrative themes… Effective campaigns will frame their misinformation in the context of these narratives." Relation: DISARM-primary. GRIDLOCK: INFORMATION_INTEGRITY (primary); POLICY_RESEARCH. Observables: alignment to pre-existing audience narratives/archetypes. Benign/disconfirm/abstain: using common frames is near-universal in communication; **abstain** — very low specificity; only meaningful alongside other techniques. Collectors: a3, a4. Report: IDA Narratives. Defensive: C00080 Create competing narrative; C00081 Highlight flooding and explain motivations. Confidence: **Low-Medium** (high base rate; weak on its own). `TGM-D1.6.1-T0003`.

14. **T0068 · Respond to Breaking News Event or Active Crisis · TA14 (Prepare).** Source: "Media attention… heightened during a breaking news event, where unclear facts and incomplete information increase speculation… vulnerable to manipulation." Relation: DISARM-primary. Capability: INDICATIONS_AND_WARNING. GRIDLOCK: **REALTIME_MONITORING** (primary); INFORMATION_INTEGRITY. Observables: rapid narrative seeding timed to events, pre-staged content surfacing. Benign/disconfirm/abstain: legitimate fast journalism also spikes; **abstain** without inauthenticity/coordination. Collectors: a4 (primary), a3. Report: IDA Information Integrity; IDA Narratives. Confidence: **Medium** (timing is the signal). `TGM-D1.6.1-T0068`.

### Group 4 — Amplification & coordination

15. **T0049.003 · Bots Amplify via Automated Forwarding and Reposting · TA17 Maximise Exposure (Execute).** Source: "proliferation of operation content using automated means… bots… operate as a network… coordinated/orchestrated." Relation: DISARM-primary. Capability: PATTERN_OF_LIFE. GRIDLOCK: **REALTIME_MONITORING** (primary); OPEN_WEB_INTEL. Observables: synchronized timing, duplicate reposts, account-cluster graph, cadence. Benign/disconfirm/abstain: organic virality and legitimate scheduling resemble this; **abstain** without network-level coordination evidence; a trend ≠ a bot net. Collectors: a4 (primary). Capability gap: coordination requires graph/timeline tools — verify connected. Report: IDA Information Integrity; IDA Audience Lines. Confidence: **Medium-High** (needs network data). `TGM-D1.6.1-T0049.003`.

16. **T0049.002 · Flood Existing Hashtag · TA17 (Execute).** Source: "flood an existing hashtag… posting content unrelated to the hashtag… or with campaign content, with the intent of maximising exposure." Relation: DISARM-primary. GRIDLOCK: REALTIME_MONITORING (primary); OPEN_WEB_INTEL. Observables: volume spike on a tag, low content-tag relevance, account clustering. Benign/disconfirm/abstain: popular events flood tags organically; **abstain** without coordination/irrelevance evidence. Collectors: a4. Report: IDA Information Integrity; IDA Audience Lines. Confidence: **Medium**. `TGM-D1.6.1-T0049.002`.

17. **T0119 · Cross-Posting · TA17 (Execute).** Source: "posting the same message to multiple internet discussions, social media platforms or accounts… to increase the chances of content exposure." Relation: DISARM-primary. GRIDLOCK: OPEN_WEB_INTEL (primary); REALTIME_MONITORING. Observables: identical content across platforms/accounts, timing. Benign/disconfirm/abstain: normal multi-platform marketing; **abstain** without inauthentic-account or coordination evidence. Collectors: a3, a4. Report: IDA Information Integrity. Confidence: **Medium**. `TGM-D1.6.1-T0119`.

18. **T0046 · Use Search Engine Optimisation · TA08 Conduct Pump Priming (Execute).** Source: "Manipulate content engagement metrics… to influence/impact news search results… aka 'Black-hat SEO'." Relation: DISARM-primary. GRIDLOCK: **OPEN_WEB_INTEL** (primary); MEDIA_EXTRACTION. Observables: SERP position vs source quality, keyword squatting, link schemes. Benign/disconfirm/abstain: legitimate SEO is ubiquitous; **abstain** — "black-hat" intent is hard to evidence publicly. Collectors: a3. Capability gap: SERP/ranking collectors may not be connected. Report: IDA Audience Lines; IDA Information Integrity. Defensive: C00117 Downgrade/de-amplify. Confidence: **Low-Medium**. `TGM-D1.6.1-T0046`.

19. **T0045 · Use Fake Experts · TA08 (Execute).** Source: "Pseudo-experts… disposable assets that often appear once and then disappear… Take advantage of credential bias." Relation: DISARM-primary; conditional on persona fabrication (T0143.002/T0097.108 Expert Persona). GRIDLOCK: PEOPLE_SOURCING (primary); INFORMATION_INTEGRITY. Observables: unverifiable credentials, thin/absent prior footprint, single-appearance pattern. Benign/disconfirm/abstain: real niche experts exist; **abstain** unless credentials are checkably false. Collectors: a5, a7. Report: Entity Authenticity & Content Reliability; IDA Information Integrity. Defensive: C00113 Debunk/defuse fake expert; C00184 Media exposure. Confidence: **Medium**. `TGM-D1.6.1-T0045`.

### Group 5 — Channels & exposure

20. **T0109 · Consumer Review Networks · TA07 Select Channels (Prepare).** Source: "Platforms for finding, reviewing, and sharing information about brands, products, services… (Yelp, TripAdvisor)." Relation: DISARM-primary (channel/affordance). GRIDLOCK: OPEN_WEB_INTEL (primary); MEDIA_EXTRACTION. Observables: review bursts, duplicate/templated reviews, reviewer-account authenticity. Benign/disconfirm/abstain: genuine review surges happen; **abstain** without inauthenticity. Collectors: a3, a4. Report: Entity Authenticity & Content Reliability; IDA Audience Lines. Confidence: **Medium** (strong for Entity Search on businesses). `TGM-D1.6.1-T0109`.

### Group 6 — Cyber-enabled (ATT&CK crosswalk justified; collection mostly indirect)

21. **T0089 · Obtain Private Documents · TA06 (Prepare) — hack-and-leak.** Source: "Procuring documents that are not publicly available… whether legal or illegal… can be 'leaked' during later stages." Relation: **DISARM-primary with a RELATED (not equivalent) ATT&CK crosswalk** — the IO technique frames the *acquisition*; the cyber TTPs, verified present in the staged ATT&CK Enterprise v20.0 rows, are **T1566 Phishing** (TA0001), **T1114 Email Collection** (TA0009), **T1213 Data from Information Repositories** (TA0009) and **T1567 Exfiltration Over Web Service** (TA0010; sub-techniques .002 Cloud Storage and .003 Text Storage Sites cover the eventual leak). One DISARM technique maps to several ATT&CK techniques — which the mapping table's single ATT&CK-link field cannot hold (see §5). GRIDLOCK: INFORMATION_INTEGRITY (primary). **Collection reality:** the intrusion itself is **not publicly observable** — only the downstream *dissemination* of leaked material is. This is the archetypal **"unavailable capability, not a finding"**: TraceGrid can observe the leak's spread (a3/a7), never the breach. Benign/disconfirm/abstain: legitimately obtained non-public documents exist; **abstain** on attribution of the acquisition entirely. Report: IDA Information Integrity. Confidence: **Low for collection, Medium for dissemination analysis.** `TGM-D1.6.1-T0089+A20.0-{T1566,T1114,T1213,T1567}`.

22. **T0123 · Control Information Environment through Offensive Cyberspace Operations · TA18 Drive Online Harms (Execute).** Source: "uses cyber tools and techniques to alter the trajectory of content… to prioritise operation messaging or block opposition messaging." Relation: **DISARM-primary with a RELATED (not equivalent) ATT&CK crosswalk** — cyber *effects* on the information environment, verified present in staged ATT&CK v20.0: **T1491 Defacement** (.001 Internal, .002 External; TA0040), **T1499 Endpoint Denial of Service** (TA0040), **T1565 Data Manipulation** (.001/.002/.003; TA0040) and **T1531 Account Access Removal** (TA0040). GRIDLOCK: INFORMATION_INTEGRITY. **Collection reality:** the offensive operation is out of scope for public collection; only its *effects* (defacement, takedown, access denial) are observable. Report: IDA Information Integrity. Confidence: **Low** for direct collection — mostly a **rejected-for-routing, keep-for-tagging** case. `TGM-D1.6.1-T0123+A20.0-{T1491,T1499,T1565,T1531}`.

**Count:** 22 Draft candidates. Groups 1–5 (20) are collection-and-enrichment hypotheses with genuine public observables; group 6 (2) are deliberately included as **low-collection / high-caveat** cases that teach the capability-gap and abstention distinctions. I stopped at 22 rather than pad to 25 — the remaining strongly-observable techniques (e.g. T0097.2xx institutional personas, other T0049.00x flood variants, T0084.002 plagiarism, T0122 alt-platform steering) are close variants that would duplicate the mapping logic of rows already here; they belong in a second curation pass, not a padded first set.

### Rejected mappings (should stay unmapped, with reasons)

- **T0074 Determine Strategic Ends / T0073 Determine Target Audiences / T0002 Facilitate State Propaganda planning (TA01/TA02, Plan).** Operator-internal strategy; **no public observable** exists to collect. No defensible mapping to a collector.
- **T0080 Map Target Audience Information Environment / T0081 Identify Vulnerabilities (TA13, Plan).** The adversary's *own analysis* — unobservable; mapping these would invite inferring intent from absence of evidence.
- **T0132/T0133/T0134 Measure Performance/Effectiveness (TA12, Assess).** Operator-internal metrics; not collectable; **a term match here would be pure speculation.**
- **T0128/T0129/T0130 Conceal Assets/Activity/Infrastructure (TA11, Execute).** Anti-observable by definition; mapping them risks treating *absence of evidence* as evidence.
- **A genuine cyber ATT&CK technique with no IO link** (e.g., ransomware "Data Encrypted for Impact"). Belongs to ATT&CK only; **no DISARM/TraceGrid mapping** — the brief's "genuine cyber activity without an information-operation link" test. Keep one-sided on the ATT&CK side, unmapped to TraceGrid collection.
- **Standalone T0097.102 Journalist Persona or T0003 Leverage Existing Narratives as *positive* indicators.** Kept in the matrix only as **conditional/low-confidence**; they must never fire alone — included above precisely to document the abstention condition.

---

## 5. Schema limitations & the smallest necessary change (propose only)

The current TraceGrid Technique Mapping schema **cannot represent** several distinctions the matrix relies on. **Do not change it yet** — this is the proposal:

Cannot represent today → smallest addition:
- **Relation type** (equivalence vs related vs one-sided vs conditional vs "no defensible mapping") — the brief insists links be labelled. → add single-select **Relation Type**.
- **Mapping purpose** (report-enrichment vs collection-hypothesis — the Layer E / Layer H wall) → add single-select **Mapping Purpose**.
- **Confidence + basis** → add single-select **Mapping Confidence** + keep basis in Notes.
- **Primary vs secondary GRIDLOCK category** — the multi-select is flat; routing needs to know which is primary. → add single link/select **Primary Category** (keep the existing multi for secondaries).
- **Observables / evidence requirements / benign explanations / abstention conditions** — core to relations B and E; today only free-text Notes. → either structured long-text fields or a **Notes template** (cheapest).
- **Many-to-many and conditional combinations.** DISARM Technique and ATT&CK Technique are each a **single link**; and the brief warns that multiple collectors/categories/sections in one row must not imply every combination is valid. → the clean fix is a **child "Mapping Detail" table** (one row per {technique, category(primary/secondary), collector, section, condition}); the cheap interim is a **one-primary-technique-per-row rule + explicit condition text**, accepting that complex conditionals wait for the child table.
- **Version on the mapping row.** Identity should be framework+version+ID; today the row inherits version only via the linked technique. → add read-only **Framework Version** echoes, or enforce the Mapping Key convention (`…-D1.6.1-…`).

Minimum to start Layer E safely: **Relation Type, Mapping Purpose, Mapping Confidence, Primary Category**, plus a Notes template for observables/abstention. The child table is only needed when conditional many-to-many curation begins.

---

## 6. How "optimal" is measured (evaluation plan)

**Compare against two baselines:** (1) unchanged GRIDLOCK (no mapping), and (2) the existing lexical 24/36 reference selector. **Offline/shadow only**, reproducible, with **separate development and held-out** mission sets. **Synthetic tests are labelled synthetic; no simulated number is reported as production; no tuning on the held-out set; no invented improvements.**

Build vs held-out: curate two disjoint mission corpora (dev for iterating the mapping/thresholds, held-out touched once for the final read). Include the brief's hard cases in **both**: benign activity resembling manipulation, organic virality, syndication, satire, advertising changes without deception, ambiguous identities, **genuine cyber with no IO link**, unavailable tools, unresolved Blue "All"/absent-Red references, a framework version change, and missions outside either framework.

Metrics (each defined against a human-adjudicated gold on the dev set only):
- **Routing precision/recall** — did the right GRIDLOCK categories/collectors get proposed, vs baseline. Watch **unsupported category additions** (a mapping adding a category with no evidence need) as a first-class error.
- **Evidence-requirement coverage by *eligible* tools** — of the observables a technique needs, how many a *connected, eligible* collector could gather (relation D). Separately count **capability gaps** (needed, nothing eligible) vs **failed attempts** (ran, found nothing) — never conflate them.
- **Correct abstention & useful gap reporting** — on benign/ambiguous cases, did the system abstain and report a gap rather than assert a technique. This is the most important metric given false-positive risk.
- **Duplicate collection / unnecessary calls** — did mapping-driven hypotheses cause redundant tool calls.
- **Evidence-supported report classifications** — of techniques tagged in reports, the share backed by cited evidence (target: 100%; any un-cited tag is a defect).
- **Latency, cost, provenance completeness** — per run vs baseline.
- **Governance preservation** — source-scope selections, exclusions, plan/exact-task approval, containment all intact; **zero** cases where a mapping expanded auto-authorized tool authority.

Acceptance thresholds (proposed, with basis — tune on dev, confirm once on held-out):
- **No regressions that matter:** routing recall ≥ baseline on in-framework missions **and** false-positive technique assertions = **0** on the benign/ambiguous set (basis: a false exclusion/false finding is the failure that matters most here, mirroring the GRIDLOCK "a false exclusion is the failure that matters" discipline).
- **Abstention correctness ≥ 0.95** on benign/ambiguous cases (basis: classification-on-evidence must fail safe).
- **Every report tag cited** (100%) — non-negotiable (basis: "amplification ≠ attribution"; a tag is a classification of cited behavior, never an inference).
- **Unsupported category additions = 0**, and **no** auto-authority expansion (basis: the §1 governance wall).
- Precision/recall uplift over the lexical selector is **reported, not required** for Layer E (enrichment is valuable even at parity); for Layer H, require a positive coverage uplift with the abstention and zero-false-finding gates held.

Do **not** change routing weights or the learning safeguards to make the mappings score better.

---

## 7. Staged rollout & rollback (exact integration points; propose only)

**Phase 0 — curation (no code).** Owner reviews §4; curators fill the mapping table as **Draft** using the §5 fields (add them first). Activation of the DISARM/ATT&CK baselines (`docs/reference/framework-catalogs.md` §Owner activation) is a **separate** owner step; curation can proceed against Staged data for drafting but mappings reference framework+version+ID.

**Phase 1 — Layer E, report-enrichment (safe now).**
- New server-only, governance-locked reader for the mapping table, modeled on `framework-catalog.ts` + the §5 readers in `framework-integration-proposal.md`: `lib/tracegrid/intelligence/framework-mapping.ts` (read-only, Active-Baseline/Reviewed-only, excluded from public projection, through `queryRuntimeRows` with Teable pacing).
- Consumed only where findings are already cited: **IDA** `lib/tracegrid/analyst/information-domain/service.ts` (Narratives, Information Integrity, Audience Lines, Cyber items) and **Entity Search** `lib/tracegrid/analyst/entity-search/service.ts` (Authenticity & Content Reliability, Influence Exposure). Tagging logic is **locked** (new `framework-tagging` lock, or fold into prompt-hardening — §owner decision).
- Output shows DISARM/ATT&CK **IDs + names + public summaries + confidence**; collectors/categories/routing stay server-side; passes the output-leak guard. Per-run tags journaled in **NoCodeBackend**, not Teable.
- **Rollback:** feature-flag the mapping reader; disabling it reverts to today's lexical context exactly (the reader is additive and side-effect-free).

**Phase 2 — Layer H, collection hypothesis (owner-gated; after the execution-rule change).**
- Integration point: the Conductor routing calls in `lib/tracegrid/conductor/interactive.ts` (the step catalog and plan discussion). A reviewed mapping, keyed by the **already-resolved** GRIDLOCK categories + mission features, contributes a **labelled candidate evidence requirement** onto the routing record (a new `framework-hypothesis` reason), **never** a `gridlock:true` grant and **never** a silent edit of `result.categories`.
- Hard precondition: the **"routed non-read tool still needs exact-task approval"** rule is on `main` (your decided reversal). Until then, Layer H may add only **read collectors** as candidates, or stay dark.
- `bindTools` and the Mission Tool Map remain the sole authority on tool eligibility; a mapping's suggested collectors are **verified at bind time**, and a mismatch is a reported capability gap.
- **Rollback:** feature-flag; disabling reverts routing to text-only resolution. Because hypotheses are a labelled, additive input (not a mutation of category resolution), removing them cannot leave residue.

Integration points to touch, named exactly: `framework-mapping.ts` (new), `information-domain/service.ts`, `entity-search/service.ts` (Phase 1); `conductor/interactive.ts`, the routing record type in `gridlock/planner.ts` (Phase 2). **No change to** `resolveIntake`, `bindTools`, the execution gate, or any lock without its own owner-approved ledger entry.

---

## 8. Decisions that need the owner

1. **Mapping model:** approve the **hybrid, Layer-E-first** recommendation (§1), or prefer report-enrichment only (stop at Phase 1)?
2. **Execution-rule precondition:** confirm Layer H waits until "routed non-read tool needs exact-task approval" is on `main` (it is your decided-but-unmerged rule). Do you want that merge sequenced *before* any mapping-driven routing?
3. **Schema:** approve the minimal field additions (§5: Relation Type, Mapping Purpose, Confidence, Primary Category + Notes template)? Child "Mapping Detail" table now or when conditionals arise?
4. **Lock:** new dedicated `framework-tagging` lock for the mapping reader + tagging logic, or fold into prompt-hardening?
5. **Catalog activation:** these are **Staged**; Layer E against **Reviewed** mappings still needs an **Active Baseline** per framework to read catalog context. Activate DISARM Red/Blue and ATT&CK now, or run enrichment against a curated subset first?
6. **ATT&CK scope for crosswalks:** Enterprise only (recommended), and confirm I should verify the two crosswalk IDs (rows 21–22) against the staged ATT&CK v20.0 rows before they leave Draft.
7. **Overlay authorship:** who curates the mapping table — you only, or admins (the native config gives it to admins/owners; the brief leaves it [OPEN])?
8. **Missing input:** do you want me to pull the full official descriptions from the staged Teable rows (or point me to `outputs/framework-catalogs-20261015` on your machine) so rows 7–22 can cite the *imported* text rather than the equivalent pinned-upstream text I used?

---

## 9. Unresolved questions / what I could not verify

- **Full official descriptions / row data** are not in the repo; I used the **pinned DISARM v1.6.1 upstream** (cloned, verbatim) for the DISARM rows. The owner then provided the full staged export (2026-10-16), reconciled in §10 — the 22 DISARM rows are confirmed and ATT&CK rows 21–22 grounded in real v20.0 techniques.
- **DISARM Blue "All" scope and the 105 Blue→absent-Red references** are preserved literally upstream; any defensive-reference curation must not invent individual links from them.
- **The native Teable authority matrix** (`autZu4R4mb2N5EbscB3`) is doc-described, not represented in repo code; app-level write guards are what the code actually enforces.
- Whether the report-section option set should gain a **Cyber** section (IDA has a cyber item; the mapping table's Report Sections do not) — a small schema question surfaced by rows 21–22.

**Prioritized recommendation:** approve §1 (hybrid, Layer-E-first) and the §5 minimal schema fields; build **Phase 1 only** now behind a flag; hold **Phase 2** until the execution-rule reversal is on `main`. This is a proposal — no production change follows without your go-ahead.

## 10. Reconciliation against the staged Teable rows (2026-10-16)

The owner provided the full staged export (`cuppy-files-20261015`: all nine tables + field schemas), read from the export because managed egress blocks `app.teable.ai` from both work environments. Verified against it:

- **Staging & counts confirmed.** Reference Framework Versions: DISARM Red 1.6.1 (411 rows), DISARM Blue 1.6.1 (160), ATT&CK Enterprise v20.0 (765); every row `Import Verified = true` with **Approved By / Approval Date blank** → all three remain **Staged**, unapproved. Catalog + registry = 1,336 + 3; TraceGrid Technique Mapping = **0 rows**. The mapping schema matches §5 exactly (single DISARM/ATT&CK links; flat Collectors `a3/a4/a5/a7`, GRIDLOCK Categories ×12, Report Sections ×5 multiselects; Curation Status Draft/Reviewed/Approved) — none of the Relation Type / Mapping Purpose / Confidence / Primary-Category fields §5 proposes exist yet.
- **All 22 DISARM matrix rows exist** with the exact IDs and names used in §4, all Staged, Analyst Summary populated. The **"Observables / Indicators" field is empty on every technique** — confirming observables are left for curation, so the observables in §4 are *proposed curation*, not source text (as intended). The staged Blue→Red countermeasure links are richer than the per-technique upstream lists (e.g. T0022 links 42 counters, T0045 30, T0003 31, T0046 7); final defensive-reference curation should draw from the staged links.
- **The two ATT&CK crosswalks are now grounded** in real v20.0 rows (rows 21–22 updated): T0089 → T1566 / T1114 / T1213 / T1567; T0123 → T1491 / T1499 / T1565 / T1531. Both are **related (cyber-enabled), not equivalence**, and each is one-DISARM-to-several-ATT&CK — which the single-link mapping field can't represent, reinforcing the §5 child-table recommendation.
- **Identity:** every technique row carries an `Import Key` plus a `Framework Version` link, so mappings can and should key on framework+version+official ID (not a bare ID), as the brief requires.

## 11. Decisions recorded (2026-10-16)

- **Mapping model: APPROVED** — the hybrid, Layer-E (report-enrichment)-first design (§1). Phase 2 (collection-hypothesis routing) stays gated on the "a routed non-read tool still needs exact-task approval" rule reaching `main`.
- **`teable.md` lock reference: owner chose to leave `teable.md` as-is** (not restored). Consequence: the intake-ingestion lock test (`tests/tracegrid-intake-ingestion-lock.test.ts`) stays red on `main` until the `docs/governance/intake-ingestion-lock.md` reference is restored to `teable.md` — an accepted owner decision, not an open action for me.
- **Still open (unchanged):** the §5 schema additions; a dedicated `framework-tagging` lock vs folding into prompt-hardening; catalog activation timing; overlay authorship; whether Report Sections gains a Cyber option. None blocks a flagged Phase-1 build once the schema fields and lock choice are settled.
