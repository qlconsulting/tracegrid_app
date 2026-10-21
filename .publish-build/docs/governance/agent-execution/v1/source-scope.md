# Teable Implementation Prompt
## Source Scope UI and Auditable Source Governance

```text
TRACEGRID SOURCE SCOPE AND SOURCE GOVERNANCE IMPLEMENTATION

Implement Source Scope and source-governance functionality for TraceGrid as a mission-aware, auditable, and domain-aligned system.

The attached interface is a conceptual reference only. Do not assume it represents the current TraceGrid UI, component structure, navigation, styling, or implementation.

Use the current TraceGrid application architecture and design system. Preserve existing layout, navigation, visual language, accessibility patterns, and responsive behavior unless a change is required to implement the requirements below.

1. PURPOSE

Source Scope directs where mission collection should look.

It must not be treated as a source-reliability selector or an evidentiary-weight selector.

Source Scope selections should guide:

- collection location
- source-channel prioritization
- conduit selection
- agent tasking
- language handling
- time-bounded retrieval
- source diversity
- domain-specific research

Source Scope selections must not automatically establish:

- source access
- source reliability
- source independence
- source authenticity
- evidentiary value
- corroboration
- validation
- confidence

Source value must be evaluated after collection according to the mission, claim, domain, context, provenance, authority, directness, corroboration, recency, authenticity, and other applicable factors.

2. SOURCE SCOPE UI REQUIREMENTS

Provide a Source Scope control within the appropriate mission-intake or mission-configuration experience.

The implementation should support grouped source categories, including as applicable:

2.1 Social platforms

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

2.2 Media, research, and official sources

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

The source taxonomy may be extended by authorized administrators without requiring a redesign of the underlying governance model.

3. REQUIRED SOURCE SCOPE EXPLANATION

Place the following explanatory text beneath or adjacent to the Source Scope controls:

“Selections guide collection. They do not establish access, reliability, independence, or evidentiary weight. Source value is assessed by claim, context, provenance, authority, directness, corroboration, recency, and authenticity.”

This language should remain visible wherever users select or modify Source Scope.

Do not imply that selecting a source category guarantees:

- access
- successful collection
- coverage
- reliability
- corroboration
- validation

4. ALL SOURCES AND CLEAR SOURCES

If the interface supports an “All Sources” action:

- include all authorized and available source categories in the collection scope
- retain source-category distinctions internally
- continue to evaluate sources individually
- do not treat all sources as equivalent
- do not bypass authorization controls
- do not bypass source weighting
- do not bypass validation requirements

If the interface supports a “Clear Sources” action:

- clear user-selected collection preferences
- do not remove system-required source categories when a mission’s evidence standard requires them
- do not remove required validation sources
- preserve the distinction between no user preference and no authorized source scope
- clearly indicate whether the resulting state is user-defined, default, or system-required

5. DATE, TIME, AND LANGUAGE CONTROLS

Where Source Scope includes date, time, or language controls, preserve and apply:

- mission Time Window
- mission Time Zone
- publication date
- event date
- upload date
- update date
- observation date
- retrieval date
- repost date
- source language
- translation status

The system must distinguish event date from publication or upload date.

Either date boundary may be left open when the mission permits it. Open boundaries must be represented explicitly in the mission state and tasking.

If translated output is selected:

- preserve original-language quotations where available
- identify translated narrative separately
- identify whether translation is machine-assisted, human-produced, or unavailable
- preserve material ambiguity caused by translation
- do not treat translated material as independent corroboration of the original source

6. SOURCE SCOPE DATA MODEL

Represent Source Scope as structured mission data.

Each Source Scope selection should include, as appropriate:

- mission identifier
- source category
- source subtype or platform
- selection state
- authorization state
- availability state
- collection priority
- language relevance
- geographic relevance
- temporal relevance
- assigned agent
- assigned conduit
- collection status
- access limitation
- failure status
- inclusion rationale
- exclusion rationale

Source Scope is a collection directive. It is not the final evidence assessment.

7. SEPARATE INTERNAL SOURCE-GOVERNANCE FIELDS

Create separate internal fields for each material source or evidence item.

These fields should be visible in the Evidence and Validation areas and available to authorized administrative or analytical views.

They do not need to appear in the initial mission-intake interface unless the current product design determines that an advanced mode is appropriate.

Required fields:

- Source Weight
- Weighting Rationale
- Evidence Status
- Independence Status
- Validation Status
- Confidence Contribution

Recommended additional fields:

- Source Identifier
- Mission Identifier
- Claim Identifier
- Entity Identifier
- Source Category
- Platform or Conduit
- Artifact Type
- Publisher or Author
- Publication Date
- Event Date
- Retrieval Date
- Language
- Translation Status
- Provenance
- Authority Assessment
- Directness Assessment
- Corroboration Status
- Recency Assessment
- Authenticity Assessment
- Contextual Fit
- Source Limitations
- Bias or Incentive Notes
- Contradiction Status
- Related Agent
- Related Task
- Last Reviewed
- Reviewed By
- Audit History

8. SOURCE WEIGHT

Source Weight is a claim-specific analytical assessment.

Do not assign a universal permanent weight to an entire platform, publisher, source category, or conduit.

A source may have different value for different claims.

For example:

- a government release may receive high weight for the issuing institution’s stated position
- the same release may receive lower weight for claims about an opposing actor’s intent
- local media may receive high contextual value for local events
- social content may receive high discovery value but low standalone confirmation value
- an academic article may receive high explanatory value but limited value for current events
- technical documentation may receive high specification value but limited value for demonstrated real-world performance

Permitted Source Weight values should be configurable, but should support at least:

- Very High
- High
- Moderate
- Low
- Very Low
- Unknown
- Rejected

Source Weight must not be assigned solely according to:

- platform reputation
- source category
- number of citations
- publication speed
- popularity
- engagement
- user selection
- agent preference

9. WEIGHTING RATIONALE

Every material Source Weight must have a rationale.

The rationale should address the factors relevant to the claim, including:

- relevance
- authority
- directness
- independence
- corroboration
- recency
- completeness
- provenance
- authenticity
- contextual fit
- transparency
- bias or institutional incentives
- manipulation risk
- translation risk

The rationale should explain why the source was assigned its weight.

Avoid generic rationales such as:

- “reliable source”
- “high-quality information”
- “trusted platform”
- “official source”

Use claim-specific reasoning instead.

10. EVIDENCE STATUS

Evidence Status must distinguish the condition of information as it moves through the system.

Support at least:

- Received
- Extracted
- Preliminary
- Supported
- Validated
- Partially Validated
- Contradicted
- Unresolved
- Rejected
- Superseded
- Unavailable

Evidence Status must be separate from Source Weight.

A high-weight source may still provide an unvalidated claim.

A low-weight source may provide a useful lead or corroborating signal.

11. INDEPENDENCE STATUS

Independence Status should record whether a source provides independent information.

Support at least:

- Independent
- Partially Independent
- Shared Origin
- Derivative
- Repeated/Syndicated
- Unknown
- Contradictory

The system must not count multiple sources as independent corroboration when they reproduce the same originating claim.

Where possible, record the shared origin or source chain.

12. VALIDATION STATUS

Validation Status must indicate whether the evidence or claim has been reviewed against the mission’s requirements.

Support at least:

- Not Reviewed
- Pending Validation
- In Validation
- Validated
- Conditionally Validated
- Not Validated
- Contradicted
- Unable to Verify
- Rejected

Validation Status must be claim-specific and mission-specific.

13. CONFIDENCE CONTRIBUTION

Confidence Contribution should capture how the source or evidence item affects the confidence of a specific claim or finding.

Support at least:

- Strongly Increases
- Moderately Increases
- Slightly Increases
- Neutral
- Slightly Decreases
- Moderately Decreases
- Strongly Decreases
- Indeterminate

Confidence Contribution must not be calculated solely from Source Weight.

It should account for:

- source independence
- corroboration
- contradiction
- directness
- evidence completeness
- entity resolution
- temporal relevance
- authenticity
- inference burden
- validation status

14. DOMAIN-ALIGNED SOURCE GOVERNANCE

Source evaluation must be aligned with the type of claim and mission domain.

14.1 Current events and breaking news

Prioritize:

- direct official statements for official positions
- independent reporting
- local reporting
- firsthand material when authenticated
- social signals for discovery and reaction
- analysis for context

Treat breaking information as provisional until corroborated.

14.2 Conflict, security, and geopolitical missions

Use layered collection involving:

- primary documentation
- official releases
- local and regional reporting
- independent international reporting
- specialized research
- social-media signals
- authenticated visual or firsthand material

Assess:

- information operations
- propaganda
- censorship
- access limitations
- recycled imagery
- casualty-reporting limitations
- translation issues
- asymmetric visibility
- shared-source dependence

Do not treat any single actor’s narrative as the complete account.

14.3 Government and policy

Use official releases as primary evidence of stated position.

Do not treat them as automatic proof of:

- implementation
- intent
- effectiveness
- external events
- adversary behavior

Use independent evidence to assess implementation and consequences.

14.4 Academic and historical research

Prioritize:

- peer-reviewed research
- transparent methods
- primary historical records
- established scholarship
- clearly identified disputes

Assess publication date, methodology, source base, field consensus, and current relevance.

14.5 Technical missions

Prioritize:

- primary documentation
- standards
- specifications
- direct testing
- qualified technical reporting
- independent expert analysis

Distinguish:

- claimed capability
- documented capability
- tested capability
- observed capability
- inferred capability
- theoretical capability

14.6 Corporate and industry research

Prioritize:

- regulatory filings
- audited reports
- official disclosures
- direct statements
- procurement or contract records
- independent industry reporting
- technical or market analysis

Account for commercial incentives and selective disclosure.

14.7 Sentiment, narrative, and polarization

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
- representativeness
- time period

Use social sources strongly for discovery, narrative, signals, and reaction analysis.

Do not treat social content alone as proof of population-wide opinion, public consensus, or factual validity.

14.8 Attribution and identity

Require stronger evidence for attribution than for simple association.

Do not infer responsibility from:

- proximity
- shared language
- reposting
- ideological alignment
- technical resemblance
- co-occurrence
- anonymous accusation

14.9 Local and regional analysis

Prioritize:

- credible local sources
- local-language material
- regional institutions
- local experts
- primary local records
- contextually grounded reporting

Do not assume that distant or internationally prestigious sources provide superior local interpretation.

15. SOURCE AND CONDUIT DISTINCTION

The data model must distinguish:

Source:
The origin of information.

Conduit:
The channel or integration through which the information was accessed.

Artifact:
The specific information-bearing object collected.

A reliable conduit does not make every source reliable.

A low-quality conduit may still provide access to a valuable primary artifact.

Source Weight must be applied to the source and artifact based on the claim, not solely to the conduit.

16. SOURCE COLLECTION AND ANALYSIS SEPARATION

The application and agent workflows must distinguish:

Collection:
Finding and preserving material.

Extraction:
Structuring content from an artifact.

Analysis:
Interpreting material and identifying meaning.

Validation:
Testing whether a claim or finding is sufficiently supported.

Synthesis:
Combining validated and appropriately qualified findings.

Agents must not increase a source’s weight merely because they have analyzed it.

17. SOURCE EXPANSION

Agents must remain within selected Source Scope unless:

- the Mission Conductor authorizes expansion
- responsible execution requires expansion
- the workspace permits expansion
- the expansion is disclosed
- confidence and limitations are updated

Record:

- original source limitation
- reason for expansion
- new source category
- expected benefit
- additional reliability or bias concern
- effect on confidence

18. SOURCE OR CONDUIT FAILURE

When a source or conduit fails:

1. Record the failure.
2. Determine whether mission coverage is affected.
3. Review alternate authorized conduits.
4. Review alternate sources within Source Scope.
5. Consider additional source categories if authorized or mission-essential.
6. Determine whether replacement evidence is equivalent, weaker, or different.
7. Adjust confidence when the replacement is incomplete.
8. Notify the Mission Conductor when the gap is material.

Do not assume that an inaccessible source invalidates the mission.

Do not assume that an alternative source is equivalent to the unavailable source.

19. AUDITABILITY

Source-governance decisions must be auditable.

Preserve:

- original Source Scope selections
- changes to Source Scope
- source inclusion and exclusion decisions
- source weight
- weighting rationale
- evidence status changes
- independence assessments
- validation events
- confidence contributions
- agent and task responsible
- timestamps
- reviewer identity
- prior values
- updated values
- reason for change

Do not overwrite source assessments without preserving history.

20. USER EXPERIENCE REQUIREMENTS

Keep the primary mission-intake experience clean and understandable.

Do not expose every weighting dimension in the default intake interface.

The user should primarily select:

- source categories
- specific platforms or conduits, where applicable
- date and time range
- language preference
- translation preference

The Evidence and Validation areas should expose the deeper governance fields:

- Source Weight
- Weighting Rationale
- Evidence Status
- Independence Status
- Validation Status
- Confidence Contribution

Advanced users or authorized administrators may receive additional source-governance detail.

21. ADMINISTRATIVE CONTROLS

Only authorized administrators may modify:

- source-category definitions
- source taxonomy
- default source-weight labels
- weighting rules
- domain mappings
- validation states
- source-governance fields
- audit requirements
- authorization requirements
- private-channel handling

All administrative changes must be:

- authenticated
- authorized
- versioned
- timestamped
- attributable
- auditable
- reversible where feasible

22. SECURITY AND ACCESS

Apply Cloudfilt.com to all TraceGrid software, web applications, and pages according to project requirements.

Private channels and restricted reports require authorization.

Source Scope selection must never grant access by itself.

The system must distinguish:

- selected
- authorized
- available
- accessed
- collected
- reviewed
- validated

Do not represent a source as collected or reviewed when access was unavailable.

23. REQUIRED IMPLEMENTATION OUTCOME

Implement Source Scope as a collection-direction system and implement Source Governance as a separate evidentiary-assessment system.

The final behavior must ensure:

- source selections guide collection
- source selections do not establish reliability
- source selections do not establish access
- sources are weighted by claim and domain
- source categories are not treated as interchangeable
- conduits and sources remain distinct
- evidence status is tracked separately
- source independence is tracked separately
- validation status is tracked separately
- confidence contribution is tracked separately
- weighting rationale is preserved
- domain-specific source behavior is supported
- language and translation status are preserved
- time and date boundaries are respected
- private and restricted sources remain authorization-controlled
- failed sources and conduits are documented
- alternate collection paths can be evaluated
- source-governance decisions are auditable
- the default intake experience remains clean
- deeper governance is visible in Evidence and Validation areas

The governing principle is:

Source Scope determines where the system looks. Domain-aligned governance determines how information is evaluated. Source weighting informs confidence but never replaces validation, corroboration, or judgment.
```