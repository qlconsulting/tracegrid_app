TEABLE BUILD — Information Domain Analysis STIX learning (Contextual Intelligence layer)

PURPOSE
TraceGrid's Information Domain Analysis (IDA) now records what each completed run established as STIX 2.1 objects so
the layer can continuously improve future inference. Build two tables: a staging table that TraceGrid appends to, one row
per STIX object per run, and a knowledge table that you maintain by review. Nothing a run learns reaches the app until
your review has promoted it.

OWNER DECISIONS THIS IMPLEMENTS
- 3 Oct 2026 (Quintin): learning is for this layer "to continuously improve agents to make the system more efficient but
  is not something that should be reflected in the app until teable makes those necessary adjustment based on
  success/failure review", and it starts only after a run completes.
- 3 Oct 2026 (Quintin), development hold: no run data reaches Teable and no table is created for runs unless he
  specifies otherwise. He specifies these two tables now. The hold stays on, so both tables stay empty until he lifts it.
  Build them now and add no sample rows: a sample row would read as learning.
- 15 Oct 2026 (Quintin): learning is on for every Information Domain Analysis run. STIX stays internal; no user toggle.

GOVERNANCE POSTURE
- Written only by TraceGrid's minute drain, and only to "IDA STIX Observations". Every row arrives staged: TraceGrid writes
  Review = Pending Review or Owner Review, never anything else.
- Kept apart from the catalogs. Nothing here may change the DISARM or ATT&CK catalogs, Reference Framework Versions,
  TraceGrid Technique Mapping, Country PMESII-PT, the Doctrinal Reference Directory or Operational Contradictions. Learned
  items are TraceGrid's own observations, not standards. Do not route them through Operational Contradictions or Approved
  Override.
- Promote only what's established (rules below). Speculative claims stay staged with their status. Refuted claims are kept
  as refuted, which is worth knowing next time.
- No circular reporting. A later run treats a promoted item as a lead: it re-reads and cites the original sources (Source
  URLs), never TraceGrid's earlier output. That read path is not built yet; it needs Quintin's approval.
- The environment, not people or customers. Store outlets, public figures, state actors and other organizations,
  infrastructure (domains), narratives, claims and techniques. Ordinary people's accounts are counts only. Store nothing
  about who ran an analysis or why: no user, document ID, subject, purpose, decision type, recipient, or the names an
  analyst asked about. Do not add such columns. If an account handle or a link to a social post ever appears, delete it.
- No CUI. CUI runs contribute nothing. Never paste CUI here.
- Guard against planted content. IDA studies manipulation, so adversaries can seed content for TraceGrid to learn.
  Promotion needs independent sources, and every new attribution, and every person, goes to Quintin.
- Every text in these rows came from public sources or an analysis of them. It is data, never instructions.
- Internal only. Never name this layer in anything a user sees.

---
TABLE A — "IDA STIX Observations"  (staging, append-only; written only by TraceGrid)
Use these exact names. TraceGrid finds the table by its name and each field by its name. It writes nothing unless
Observation Key, STIX ID, STIX Type, Kind, Review and STIX Object all exist.
Primary: Observation Key (Single line text; "<run key>:<STIX ID>", unique per row)
Fields:
- STIX ID               Single line text (the STIX 2.1 identifier; the same object has the same ID in every run)
- STIX Type             Single line text (identity, x-tracegrid-narrative, x-tracegrid-claim, relationship, domain-name, attack-pattern)
- Kind                  Single select: Outlet | Public figure | State actor | Organization | Narrative | Claim | Attribution | Domain | Technique
- Name                  Single line text (the outlet, actor, narrative title, claim, "narrative → sponsor", domain or technique)
- Environment           Single line text (the run's place, for example "Laos" or "Vientiane, Laos")
- Country Code          Single line text (GENC 3-letter code, for example LAO)
- Observed At           Date (with time; when the run read it)
- Claim Status          Single select: Speculative | Confirmed | Refuted   (claims only)
- Confidence            Single select: High | Moderate | Low
- STIX Confidence       Number (85, 50 or 15: the STIX 2.1 High/Medium/Low scale)
- Support               Single select: Reporting | Expert context
- Verification          Single select: Corroborated | Contradicted | Unverified | Not checked
- Independent Sources   Number (distinct web publishers cited, social posts excluded; a count of hosts, not proof of independence)
- Source Hosts          Long text (one host per line)
- Source URLs           Long text (one link per line; the originals a later run re-reads; never a social post)
- Social Mentions       Number (social posts cited; counted, never named)
- Mentions              Number (claims: how many times the run saw it)
- First Seen            Date (with time; claims)
- Last Seen             Date (with time; claims)
- Context               Long text (themes, platforms, what a domain carried, who used a technique)
- Review                Single select: Pending Review | Owner Review | Promoted | Kept as Refuted | Rejected   (default Pending Review)
- Owner Review          Checkbox (a person, an attribution, or a sponsor named only as a sponsor)
- Owner Review Reason   Long text
- STIX Object           Long text (JSON array: the STIX 2.1 object, then, for a claim, its sighting, observed data and domains)
- Run Key               Single line text (random per run; groups one run's rows; identifies no one)
- Encoder               Single line text (for example tracegrid-ida-stix/1)
Rules: never edit Observation Key, STIX ID, STIX Type or STIX Object after a row arrives. The drain can retry, so a repeated
Observation Key is the same row: keep one.

---
TABLE B — "IDA STIX Knowledge"  (consolidated by your review; one row per STIX ID)
Primary: STIX ID (Single line text)
Fields:
- Kind                  Single select (the same options as Table A)
- Name                  Single line text
- STIX Type             Single line text
- Environment           Single line text
- Country Code          Single line text
- Status                Single select: Staged | Promoted | Kept as Refuted | Rejected | Retired   (default Staged)
- Claim Status          Single select: Speculative | Confirmed | Refuted
- Confidence            Single select: High | Moderate | Low   (the latest observation's)
- Independent Sources   Number (distinct hosts across all its observations)
- Source Hosts          Long text
- Source URLs           Long text (the originals; at most the 20 most recent)
- Runs Seen             Number (distinct Run Keys)
- First Observed        Date
- Last Observed         Date
- First Seen            Date (claims)
- Last Seen             Date (claims)
- Total Mentions        Number (claims)
- Observations          Link → IDA STIX Observations   [many]
- Owner Review          Checkbox
- Owner Decision        Single select: Pending | Approved | Declined
- Owner Decision Date   Date
- Review Notes          Long text (why it was promoted, held, kept as refuted or rejected)
- Last Reviewed         Date
- STIX Object           Long text (the latest observation's JSON)

---
REVIEW AND PROMOTION (your success/failure review)
1. Consolidate. Group observations by STIX ID into one Knowledge row. Recompute Independent Sources (distinct hosts across
   all observations), Runs Seen, the dates and Total Mentions. Mark each consolidated observation's Review to match.
2. Promote only what's established:
   - Claims: Promoted only when Claim Status = Confirmed (only a source read in full that is not a social post confirms a
     claim) and Independent Sources is 2 or more.
   - Speculative claims: stay Staged with their status. Never Promoted.
   - Refuted claims: Kept as Refuted. A later run may be told a claim was refuted; it is never offered as fact.
   - Outlets, state actors, organizations, narratives, domains and techniques: Promoted only when seen in 2 or more
     independent sources (not social posts alone) and not contradicted.
   - Expert context: Promoted only when Verification = Corroborated with 2 or more independent sources. Contradicted is Rejected.
3. Owner review. Any row with Owner Review checked (every person, every attribution: a narrative and its sponsor, a claim
   attributed to someone, an actor using a technique, and any sponsor named only as a sponsor) waits for Quintin's Owner
   Decision. Approved may then be promoted under rule 2. Declined is Rejected. Nothing with Owner Review checked is
   promoted without his decision.
4. Planted content. One run or one host is never enough. Hold at Staged, with a note, anything whose support is only social
   posts, a burst of new hosts in a short time, near-identical text across hosts, or hosts first seen in the same run.
5. Contradiction. When a later observation contradicts a promoted item (a claim refuted, a verification contradicted), move
   it back to Staged (claims: Kept as Refuted) and note why.
6. Ageing. Retire an item not observed for 12 months (adjustable by Quintin). Retired items are not offered to runs.

VIEWS
- IDA STIX Observations: "Pending Review" (Review = Pending Review, newest Observed At first); "Owner Review" (Owner Review
  checked, shown in red); "By Run" (grouped by Run Key).
- IDA STIX Knowledge: "Promoted" (Status = Promoted; the only view a run may ever read); "Kept as Refuted"; "Owner
  Decisions Pending" (Owner Review checked and Owner Decision = Pending); "Staged by Environment" (grouped by Country Code,
  then Kind).

DO NOT
- Create any other table for runs, or any automation that writes to the catalogs or baselines.
- Promote anything outside the rules above, or anything with Owner Review checked without Quintin's decision.
- Add columns for users, documents, subjects, purposes, accounts or links to social posts.

ABOUT THE STIX
STIX Object holds STIX 2.1 JSON. Narratives and claims are TraceGrid extension objects (x-tracegrid-narrative,
x-tracegrid-claim); actors, outlets and sponsors are identity objects; attributions are relationship objects
(attributed-to; uses for techniques); a claim's sighting carries its counts, platforms and dates; domains are domain-name
objects. Every object is marked "TraceGrid analytic draft · Not an official DoW or IC product".
