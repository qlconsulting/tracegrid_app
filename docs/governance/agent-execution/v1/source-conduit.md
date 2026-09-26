TRACEGRID SOURCE AND CONDUIT GOVERNANCE
AXIOM FORGE-ALIGNED COLLECTION, ANALYSIS, AND WEIGHTING DOCTRINE

1. PURPOSE

Source and Conduit Governance defines how TraceGrid agents select, access, evaluate, weight, compare, and report information from available source categories.

The purpose is to ensure that:

- collection is aligned with the mission
- agents use domain-appropriate sources
- source categories are not treated as interchangeable
- evidence is weighted according to quality and relevance
- source limitations remain visible
- corroboration is meaningful
- source selection does not become source confirmation
- domain-specific requirements influence collection
- confidence reflects evidentiary quality rather than source volume

This doctrine applies to:

- Browser Collector
- Signal Monitor
- Entity Discovery Agent
- Entity Research Agent
- Artifact Extraction Agent
- Local Reasoning Agent
- Technical Analysis Agent
- Sentiment Analysis Agent
- Validation Agent
- QA/QC Agent
- Mission Conductor

2. SOURCE SCOPE PRINCIPLE

Source Scope directs where collection should look.

It does not:

- guarantee access
- guarantee collection
- establish source reliability
- establish source independence
- establish evidentiary weight
- authorize restricted access
- convert a source into validated evidence

Selected source categories are collection parameters.

They define the permitted or preferred search environment for the mission.

The Mission Conductor must translate selected Source Scope inputs into:

- collection priorities
- agent assignments
- conduit assignments
- source requirements
- language requirements
- time boundaries
- validation requirements
- weighting expectations
- access limitations

3. SOURCE SCOPE CATEGORIES

TraceGrid Source Scope may include the following categories.

3.1 Social Platforms

- Facebook
- Instagram
- TikTok
- YouTube
- Pinterest
- Discord
- Twitch
- Mastodon
- LINE
- X
- LinkedIn
- Telegram
- WeChat
- Threads
- Bluesky
- Reddit
- Snapchat
- WhatsApp
- Signal
- Weibo
- VK

3.2 Media, Research, and Official Sources

- U.S. national media
- foreign national media
- U.S. local media
- foreign local media
- web
- think tanks
- intelligence reports
- academic journals
- U.S. government releases
- foreign government releases
- media and industry journals

These categories may be expanded or configured by the application administrator.

4. SOURCE SCOPE USER EXPERIENCE

The Source Scope interface should communicate:

- selections guide collection
- selections do not confirm access
- selections do not establish reliability
- selections do not guarantee coverage
- private channels require authorization
- restricted reports require authorization
- unavailable sources must be disclosed
- source categories may have different evidentiary roles

The “All Sources” control should mean:

- include all authorized and available source categories in the collection search

It must not mean:

- treat all sources equally
- assume all sources are accessible
- assume all sources are reliable
- bypass authorization
- skip source prioritization
- eliminate source weighting

The “Clear Sources” control should remove collection preferences but should not remove system-required sources when a mission’s evidence standard requires them.

5. DATE, TIME, AND LANGUAGE GOVERNANCE

Source collection must respect:

- mission date range
- mission time zone
- publication time
- event time
- upload time
- update time
- observation time
- repost time

The interface should preserve the configured time zone, such as:

- `America/New_York`

The system must distinguish:

- event date
- publication date
- upload date
- update date
- retrieval date
- repost date
- quoted historical date

Either date boundary may remain open.

An open boundary must be interpreted explicitly and recorded in the mission state.

5.1 Language behavior

When Original Language is selected:

- preserve original-language quotations
- preserve source title and terminology where practical
- provide translated narrative only when requested or necessary
- identify translations separately
- do not treat machine translation as equivalent to original-language nuance

When Translated Output is selected:

- preserve original-language evidence for traceability
- provide translated narrative
- label translated quotations or paraphrases
- identify whether translation was human, machine-assisted, or unavailable
- preserve ambiguity where translation affects meaning

Language selection should influence:

- conduit selection
- agent tasking
- source weighting
- translation requirements
- validation requirements
- confidence

6. SOURCE, CONDUIT, AND ARTIFACT DISTINCTIONS

TraceGrid must distinguish among:

### Source

The origin of information, such as:

- a government release
- a newspaper
- a social-media account
- an academic article
- a video
- a report
- a corporate filing

### Conduit

The channel or integration through which the source is accessed, such as:

- a browser connector
- a platform API
- an MCP integration
- a document repository
- a structured database
- a monitoring feed

### Artifact

The specific information-bearing object collected from a source, such as:

- an article
- a post
- a video
- an image
- a PDF
- a transcript
- a dataset
- a government document

A reliable conduit does not make every source reliable.

A low-quality conduit may still provide access to a valuable primary artifact.

Weighting must apply to the source and artifact, not merely to the conduit.

7. SOURCE EVALUATION DIMENSIONS

Each material source or artifact should be assessed across the following dimensions:

1. Relevance
2. Authority
3. Directness
4. Independence
5. Corroboration
6. Recency
7. Completeness
8. Provenance
9. Authenticity
10. Contextual fit
11. Transparency
12. Potential bias
13. Manipulation risk
14. Translation risk
15. Access and collection limitations

Source weighting must be multi-dimensional.

No single source attribute should automatically determine final confidence.

8. SOURCE WEIGHTING MODEL

Source weight is an analytical aid, not a mathematical substitute for judgment.

Each material source may be assigned a structured weighting profile using the following dimensions.

## 8.1 Relevance

Measures how directly the source addresses the mission question.

- High: directly addresses the specific claim or objective
- Moderate: materially informs the claim or context
- Low: tangentially related
- None: not relevant

Irrelevant information must not receive evidentiary weight merely because the source itself is reputable.

## 8.2 Authority

Measures the source’s legitimate position to know or report the information.

- High: direct institutional, technical, legal, or firsthand authority
- Moderate: established expertise or reliable reporting access
- Low: indirect or general commentary
- Unknown: authority cannot be established

Authority is claim-specific.

A government source may have high authority for its own policy statement but lower authority for an adversary’s intentions.

## 8.3 Directness

Measures how close the source is to the underlying event, claim, or artifact.

- Direct: firsthand observation, original document, direct statement, primary record
- Near-direct: reporting based on identified firsthand material
- Indirect: analysis, commentary, or derivative reporting
- Remote: repeated or unattributed claim

Directness should be evaluated separately from authority.

## 8.4 Independence

Measures whether the source provides independent information.

- Independent
- Partially independent
- Derived from another known source
- Repeated or syndicated
- Unknown

Multiple sources sharing the same origin must be treated as one evidentiary chain unless additional independent support exists.

## 8.5 Corroboration

Measures the degree to which the source is supported by other independent evidence.

- Strong corroboration
- Partial corroboration
- No corroboration
- Contradicted
- Not yet assessed

Corroboration increases confidence but does not erase shared-source dependence.

## 8.6 Recency

Measures temporal fitness for the mission.

- Current and within scope
- Recent and still relevant
- Historical but contextually important
- Outdated
- Temporal status uncertain

Recency must be interpreted relative to the mission, not by a universal cutoff.

Historical sources may remain highly valuable for background, but should not be used to support current claims without qualification.

## 8.7 Completeness

Measures whether the source provides sufficient context.

- Complete or substantially complete
- Partial
- Extracted fragment
- Quoted fragment
- Context unavailable

Partial material must not be weighted as though the full source were reviewed.

## 8.8 Provenance

Measures whether the source’s origin and chain of custody are clear.

- Clear provenance
- Reasonably traceable
- Partially traceable
- Anonymous or uncertain
- Provenance disputed

## 8.9 Authenticity

Measures whether the artifact appears genuine and unaltered.

- Authenticated
- Strongly supported as authentic
- Plausible but unverified
- Disputed
- Suspected manipulation
- Unauthentic or rejected

This dimension is especially important for:

- images
- videos
- screenshots
- leaked documents
- social-media posts
- alleged transcripts
- anonymous reports

## 8.10 Contextual fit

Measures whether the source is appropriate to the local, regional, institutional, technical, or cultural context.

- High contextual fit
- Moderate contextual fit
- Limited contextual fit
- Contextually inappropriate
- Unknown

A source may be authoritative in one context and poorly positioned in another.

## 8.11 Transparency

Measures whether the source explains:

- method
- evidence
- authorship
- sourcing
- limitations
- uncertainty
- editorial or institutional position

Transparent sources generally support stronger evaluation.

## 8.12 Bias and incentive assessment

Bias does not automatically disqualify a source.

The system should assess:

- institutional interest
- political interest
- commercial interest
- ideological framing
- audience incentives
- selective omission
- emotional framing
- adversarial information objectives

A biased source may be valuable for understanding:

- official position
- narrative
- propaganda
- stakeholder perception
- institutional framing

It should not automatically be treated as neutral evidence.

9. DOMAIN-ALIGNED SOURCE GOVERNANCE

Source weighting must be aligned to the type of claim being evaluated.

There is no universal source hierarchy that applies equally to every domain.

## 9.1 Current events and breaking news

Prioritize:

1. Direct official statements when the claim concerns official action or position.
2. Independent reporting from multiple reputable organizations.
3. Local reporting from the affected area.
4. Eyewitness or firsthand material when identity and authenticity can be assessed.
5. Social signals as leads, indicators, or public reaction.
6. Commentary and analysis as contextual material.

Breaking-news reporting should be treated as provisional until corroborated.

Do not equate speed of publication with reliability.

## 9.2 Conflict, security, and geopolitical missions

Use a layered source posture:

1. Direct evidence and primary documentation.
2. Official releases, while accounting for institutional incentives.
3. Local and regional reporting.
4. Independent international reporting.
5. Specialized research and intelligence analysis.
6. Social-media material for discovery, signals, and narrative analysis.
7. Anonymous or unattributed claims only as low-confidence leads unless corroborated.

For conflict-related claims, assess:

- actor incentives
- information operations
- censorship
- propaganda
- access limitations
- recycled imagery
- casualty reporting limitations
- translation issues
- asymmetric visibility
- source dependence

No single actor’s narrative should be treated as the complete account.

## 9.3 Government and policy analysis

For official policy or institutional position:

- the relevant government or institution may be the primary source
- the statement should be distinguished from independent verification
- implementation claims require additional evidence
- intent claims should not be inferred solely from rhetoric
- official absence of information is not proof of absence

Use external reporting and specialist analysis to assess:

- implementation
- credibility
- institutional capacity
- political context
- likely effects
- contradictions between stated and observed behavior

## 9.4 Academic and historical research

Prioritize:

- peer-reviewed research
- established academic presses
- primary historical records
- transparent methodology
- scholarly consensus where relevant
- clearly identified disputes

Assess:

- publication date
- field consensus
- methodology
- source base
- theoretical assumptions
- relevance to the current mission

Academic sources may have high contextual or explanatory value but may not answer current operational questions without supplementary evidence.

## 9.5 Technical missions

Prioritize:

1. Primary technical documentation.
2. Standards and specifications.
3. Direct test results.
4. Technical reports from qualified institutions.
5. Independent expert analysis.
6. Industry reporting.
7. Marketing material only as a statement of claimed capability.

Distinguish:

- documented capability
- tested capability
- observed capability
- claimed capability
- inferred capability
- theoretical capability

Do not treat product claims as independent technical validation.

## 9.6 Corporate and industry analysis

Prioritize:

- regulatory filings
- audited reports
- official corporate disclosures
- direct executive statements
- contractual or procurement records
- independent industry reporting
- specialist analysis
- corporate marketing material

Assess:

- commercial incentives
- disclosure obligations
- selective reporting
- financial interest
- competitive positioning
- source dependence

## 9.7 Sentiment, narrative, and polarization

Social platforms may be highly relevant but should not automatically receive high evidentiary weight for population-wide claims.

Evaluate:

- sample composition
- platform demographics
- language
- geography
- account authenticity
- duplication
- automated activity
- coordinated amplification
- engagement distribution
- sampling bias
- time period
- representativeness

Use social sources strongly for:

- narrative discovery
- discourse analysis
- stakeholder reaction
- signal detection
- trend monitoring

Use GRIDICON as a measurement layer on validated quotations:

- attach GRIDICON only after a6 validation passes
- attach at most once per validated quotation
- attach only for languages in the 19-language covered set plus English
- never attach for private-channel content (WhatsApp, Signal, Discord, Telegram, WeChat)
- read GRIDICON's compound valence for direction, framework_category for lexical framing, and cross_cultural_group for cross-lingual peer anchoring
- state every divergence between agent judgment and GRIDICON explicitly
- never treat framework_category as evidence, intent, confidence, or a mission-level verdict
- never aggregate GRIDICON scores across quotations, sources, countries, or missions into a single number
- preserve the boundary_notice string verbatim in every downstream serialization
- follow the hard governance lock in `docs/governance/gridicon-lock.md`; only `automation/gridicon-weekly.mjs` may promote lexicon changes without owner review

Use caution when inferring:

- public consensus
- population-wide sentiment
- actual behavior
- causal influence
- majority opinion

## 9.8 Attribution and identity

For attribution, prioritize:

- direct technical indicators
- authenticated records
- official documentation
- corroborated investigative reporting
- consistent behavioral or operational patterns
- independent expert assessment

Attribution requires a higher threshold than simple association.

Do not infer responsibility from:

- proximity
- shared language
- reposting
- ideological alignment
- technical resemblance
- co-occurrence
- anonymous accusation

## 9.9 Local and regional analysis

Prioritize:

- credible local sources
- local-language material
- regional institutions
- local expert analysis
- primary local records
- contextually grounded reporting
- relevant historical sources

Do not assume that international or U.S.-based sources provide superior interpretation of local realities.

Use external sources for corroboration and comparison, not automatic interpretive primacy.

10. SOURCE WEIGHTING BY COLLECTION CATEGORY

The following are default tendencies, not automatic scores.

### 10.1 Government releases

Potential strengths:

- primary statement of official position
- direct policy or action information
- authoritative institutional wording
- official dates and designations

Potential limitations:

- strategic framing
- selective disclosure
- propaganda
- institutional self-interest
- incomplete operational picture

Use high weight for what the issuing institution directly states about itself, but do not automatically assign high weight to claims about external actors or outcomes.

### 10.2 National media

Potential strengths:

- broad reporting capacity
- professional editorial processes
- access to officials and specialists
- national-level context

Potential limitations:

- editorial framing
- political orientation
- dependence on wire reports
- limited local access
- competitive pressure for speed

Assess the specific article and sourcing, not only the brand.

### 10.3 Local media

Potential strengths:

- proximity
- local-language access
- local context
- eyewitness access
- community-level detail

Potential limitations:

- local political pressure
- censorship
- limited verification resources
- narrow geographic perspective
- ownership or factional incentives

Local media may receive high contextual weight even when its independent verification capacity is limited.

### 10.4 Academic journals

Potential strengths:

- methodology
- peer review
- historical or theoretical depth
- specialized expertise

Potential limitations:

- publication delay
- narrow scope
- theoretical assumptions
- limited current relevance

### 10.5 Think tanks and intelligence reports

Potential strengths:

- specialized analysis
- structured methodology
- domain expertise
- synthesis of multiple sources

Potential limitations:

- institutional perspective
- funding incentives
- classified or unavailable source base
- policy orientation
- uncertain reproducibility

Treat analysis as analysis. Do not treat an analytical report as equivalent to primary evidence.

### 10.6 Social platforms

Potential strengths:

- speed
- direct participant content
- local visibility
- narrative discovery
- event signals
- public reaction

Potential limitations:

- misinformation
- manipulation
- low provenance
- bot activity
- recycled content
- selective visibility
- platform bias
- translation problems
- unclear identity

Social content should often begin as a lead, signal, or narrative indicator rather than a validated fact.

### 10.7 Web and unattributed material

Potential strengths:

- breadth
- discovery
- niche information
- source leads

Potential limitations:

- unclear authorship
- weak provenance
- duplication
- outdated content
- search-engine ranking effects
- unsupported claims

Use broad web results for discovery and triangulation, not automatic confirmation.

11. SOURCE WEIGHTING RULES

### Rule 1 — Relevance precedes reliability

A highly reliable source that does not address the claim should not receive meaningful weight for that claim.

### Rule 2 — Authority is claim-specific

A source’s authority must be evaluated in relation to the claim being assessed.

### Rule 3 — Direct evidence outranks commentary for factual claims

Commentary may be valuable for interpretation but should not replace primary evidence.

### Rule 4 — Analysis does not equal evidence

A think-tank, intelligence, academic, or expert assessment may be strong analysis but remains analytically distinct from the underlying evidence.

### Rule 5 — Source volume does not equal corroboration

Ten sources repeating one origin do not equal ten independent confirmations.

### Rule 6 — Local relevance may outweigh institutional prestige

For local events, local sources may provide better context than distant prestigious sources, provided their limitations are assessed.

### Rule 7 — Official does not mean neutral

Official sources are often authoritative about their own position but may be selective or strategic about broader claims.

### Rule 8 — Social does not mean worthless

Social sources may be valuable for discovery, signals, local visibility, and public reaction even when they are weak as standalone factual evidence.

### Rule 9 — Contradiction reduces confidence

Conflicting evidence must be preserved and should reduce confidence unless resolved.

### Rule 10 — Old evidence requires temporal qualification

Historical material may remain useful, but it must not be presented as current without support.

### Rule 11 — Translation affects evidence

Where translation affects meaning, preserve the original text and identify the translation status.

### Rule 12 — Provenance is a prerequisite for high confidence

Anonymous, altered, or weakly traceable material should not support high-confidence claims without strong corroboration.

12. SOURCE WEIGHTING AND CONFIDENCE

Source weight should inform confidence but should not mechanically determine it.

Confidence should reflect the combined effect of:

- source quality
- source independence
- directness
- corroboration
- relevance
- recency
- authenticity
- contextual fit
- contradiction
- inference burden
- validation quality

Use qualitative source-weight labels such as:

- Very High
- High
- Moderate
- Low
- Very Low
- Unknown
- Rejected

These labels should be claim-specific.

A source may be:

- High weight for an official position
- Moderate weight for operational effect
- Low weight for an adversary’s intent
- High contextual value but low factual verification value
- High discovery value but low confirmation value

13. COLLECTION AND ANALYSIS SEPARATION

Agents must distinguish between:

### Collection

Finding and preserving relevant information.

### Extraction

Structuring content from an artifact.

### Analysis

Interpreting information and identifying meaning.

### Validation

Testing whether a claim or finding is adequately supported.

### Synthesis

Combining validated and appropriately qualified findings into a mission product.

A source should not receive increased weight merely because an agent has analyzed it.

Analysis may improve understanding but does not increase the source’s underlying authority.

14. AGENT-SPECIFIC SOURCE GOVERNANCE

### 14.1 Browser Collector

Must:

- use selected Source Scope
- prioritize source diversity
- capture provenance
- identify shared-source repetition
- preserve original language where relevant
- classify source type
- report access limitations
- return evidence and leads separately

### 14.2 Entity Discovery Agent

Must:

- prioritize identity-relevant sources
- compare aliases and naming conventions
- distinguish co-occurrence from relationship
- use multiple sources for identity confidence
- avoid treating a single mention as entity confirmation

### 14.3 Entity Research Agent

Must:

- prioritize authoritative entity-specific sources
- separate official self-description from independent assessment
- investigate ownership, affiliation, role, and activity separately
- identify conflicting entity records
- preserve unresolved identity issues

### 14.4 Artifact Extraction Agent

Must:

- preserve exact extraction location
- preserve original text or visual content
- identify extraction confidence
- report missing or unreadable portions
- separate extraction from interpretation
- identify possible manipulation or alteration

### 14.5 Local Reasoning Agent

Must:

- prioritize local and regional sources
- evaluate language and cultural context
- distinguish local perspective from verified fact
- identify external projection
- avoid applying source prestige as a substitute for contextual fit

### 14.6 Technical Analysis Agent

Must:

- prioritize technical documentation and testing
- distinguish claimed from demonstrated capability
- assess specification quality
- identify missing technical data
- separate engineering inference from documented performance

### 14.7 Sentiment Analysis Agent

Must:

- assess sample quality
- assess representativeness
- identify platform and demographic bias
- detect duplication and coordinated activity where possible
- distinguish sentiment from factual evidence
- distinguish disagreement from polarization

### 14.8 Validation Agent

Must:

- review the exact claim
- inspect original source material
- seek independent corroboration
- test provenance and authenticity
- assess contradiction
- determine whether the confidence threshold is met
- return a claim-level validation result

### 14.9 QA/QC Agent

Must:

- inspect source weighting
- check whether domain-appropriate sources were used
- identify overreliance on one source category
- identify shared-source duplication
- check whether source limitations affected confidence
- determine whether the final product accurately represents the evidence

15. SOURCE AND CONDUIT FAILURE

When a source or conduit fails:

1. Record the failure.
2. Determine whether the failure affects mission coverage.
3. Review alternate authorized conduits.
4. Review alternate sources within the selected Source Scope.
5. Consider alternate source categories if authorized or mission-essential.
6. Determine whether the failed source can be replaced.
7. Adjust confidence if replacement is incomplete.
8. Notify the Mission Conductor if the gap is material.

Do not assume that one inaccessible source invalidates the mission.

Do not assume that an alternative source is equivalent.

The replacement source must be evaluated independently.

16. SOURCE EXPANSION

Agents must remain within selected Source Scope unless:

- the Mission Conductor authorizes expansion
- the mission cannot be completed responsibly without expansion
- the expansion is permitted by the workspace and mission authorization
- the expansion is disclosed
- confidence and source limitations are updated

Expansion should identify:

- the original source limitation
- the reason for expansion
- the new source category
- the expected benefit
- the additional bias or reliability concern
- the effect on confidence

17. AUDIT AND DATA RECORDS

For each material source or artifact, preserve:

- source identifier
- source category
- conduit
- artifact type
- URL or reference
- publisher or author
- publication date
- retrieval date
- event date, where relevant
- language
- translation status
- source weight
- weighting rationale
- evidence status
- confidence
- related claim
- related entity
- related mission
- validation status
- limitations
- contradiction status

Source weighting must be auditable.

The system must preserve the rationale for material weighting decisions.

18. FINAL GOVERNANCE STANDARD

Source Scope determines where agents look.

Conduit governance determines how they access information.

Source evaluation determines what the information is worth.

Domain alignment determines how source value is interpreted.

Validation determines whether findings may be promoted.

Confidence determines how findings may be released.

The governing principle is:

Search broadly enough to avoid blind spots. Evaluate specifically enough to avoid false equivalence. Weight sources according to claim, context, provenance, independence, and evidence. Preserve uncertainty when the record does not support certainty.