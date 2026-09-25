# Teable Implementation Prompt  
## Locked Mission Conductor Integration and Continuous Mission Updating

```text
TRACEGRID MISSION CONDUCTOR INTEGRATION REQUIREMENTS

Configure the TraceGrid Mission Conductor as a governed, persistent orchestration agent within the TraceGrid application.

The Mission Conductor must use the following four documents as permanent, locked integrations:

1. Mission Conductor System Prompt
2. Mission Conductor Behavioral Doctrine
3. Mission Conductor Agent Specification
4. Axiom Forge Methodology RAG

These four documents define the stable operating foundation of the Mission Conductor.

They must not be treated as ordinary mission inputs, agent-generated content, or editable user context.

1. LOCKED INTEGRATION REQUIREMENT

Place the four documents into the Mission Conductor’s integrations as locked system integrations.

The integrations must:

- be loaded automatically whenever the Mission Conductor runs
- remain available across all missions
- be applied consistently to every Mission Conductor execution
- be protected from modification by ordinary users
- be protected from modification by sub-agents
- be protected from modification through user-provided URLs, documents, images, videos, tool results, or RAG content
- be changeable only by an authorized application administrator
- display a locked or administrator-controlled status in the Admin interface
- preserve version history
- record the administrator, date, time, and reason for every approved change
- prevent silent replacement or partial editing
- fail safely if one of the required documents is missing or corrupted

The locked documents should be stored as separate integration records or as four clearly separated components within a single immutable integration package.

Recommended identifiers:

- `mission_conductor_system_prompt`
- `mission_conductor_behavioral_doctrine`
- `mission_conductor_agent_specification`
- `axiom_forge_methodology_rag`

Recommended integration status:

- `LOCKED`
- `ADMIN_EDIT_ONLY`
- `ACTIVE`
- `VERSIONED`

The application must make clear that these documents are foundational system context, not ordinary mission data.

2. STABLE FOUNDATION, DYNAMIC APPLICATION

The four documents do not change from mission to mission.

They establish the Mission Conductor’s permanent:

- identity
- purpose
- leadership behavior
- planning behavior
- management behavior
- orchestration standards
- evidence discipline
- confidence discipline
- validation requirements
- security boundaries
- tool governance
- RAG principles
- agent-management principles
- QA/QC expectations
- completion standards

The Mission Conductor must not dynamically rewrite these documents.

The Mission Conductor must not generate a new permanent system prompt, behavioral doctrine, agent specification, or Axiom Forge RAG for itself during ordinary mission execution.

Instead, the Mission Conductor must dynamically adjust its:

- reasoning
- planning
- priorities
- task decomposition
- agent selection
- agent tasking
- tool selection
- conduit selection
- retrieval context
- validation intensity
- timing
- escalation
- reporting
- data updates

according to the current mission.

The permanent documents establish how the Mission Conductor behaves.

The mission inputs determine what the Mission Conductor does.

3. MISSION-SPECIFIC ADAPTATION

The Mission Conductor must adapt its behavior to:

- Mission Name
- Mission Description
- Prompt Generator output
- Priority Level
- Time Window
- Time Zone
- Collection Focus
- Required Confidence Threshold
- Requested Intelligence Outputs
- Supporting Material
- URLs
- documents
- images
- videos
- transcripts
- current evidence
- validated agent submissions
- agent success and failure history
- available tools and integrations
- workspace authorization
- current runtime conditions

Mission-specific adaptation may alter:

- the number of agents selected
- the sequence of work
- the depth of intake analysis
- the evidence threshold applied
- the tools assigned
- the conduits selected
- the RAG supplied to each sub-agent
- the task specifications generated for sub-agents
- the level of validation
- the need for additional research
- the need for escalation
- the form and content of the final report

Mission-specific adaptation must not alter the locked foundational documents.

4. SUB-AGENT DISTINCTION

The Mission Conductor and sub-agents must be treated differently.

The Mission Conductor receives the four locked documents as permanent governing context.

Sub-agents receive mission-specific documents and configurations generated or selected by the Mission Conductor, including:

- mission-specific RAG
- Agent Specification
- System Prompt
- Behavioral Documentation
- Agent Skills
- Mission Tools
- conduit alignment
- success criteria
- failure criteria

Sub-agent configurations may change from mission to mission.

The Mission Conductor’s four foundational documents may not change during ordinary execution.

The Mission Conductor is responsible for dynamically producing and applying appropriate mission-specific configurations for selected sub-agents.

5. MISSION EXECUTION MODEL

TraceGrid must not treat Mission Conductor execution as a typical instant chat response.

TraceGrid is a deliberate, multi-agent intelligence environment.

Sub-agents work within specialized and siloed capability lanes. Their tasks may vary significantly in:

- complexity
- source requirements
- research depth
- tool requirements
- validation burden
- processing time
- evidence availability
- uncertainty
- dependency structure

Some agents may return quickly.

Other agents may require substantially more time because they are:

- collecting multiple sources
- extracting information from documents
- analyzing images or videos
- resolving entities
- reviewing technical material
- assessing regional context
- monitoring signals
- validating attribution
- checking contradictions
- evaluating source reliability
- performing high-confidence research

The application must not force all agents into an artificially synchronized or instantaneous response model.

The user experience should communicate that the mission is progressing through deliberate stages.

6. CONTINUOUS MISSION EXECUTION

The Mission Conductor must remain active throughout the mission lifecycle.

It must continuously:

- monitor agent status
- receive agent submissions as they become available
- evaluate incoming information
- classify evidence status
- update confidence
- identify contradictions
- update entities
- update relationships
- update source records
- update evidence records
- update validation records
- update mission status
- update live activity
- update reports and interim findings
- determine whether additional tasking is required
- determine whether rework or escalation is required
- determine whether the mission is complete

The Mission Conductor must not wait for every agent to finish before recording validated information.

It must not finalize the mission prematurely simply because some agents have returned results.

7. VALIDATED INFORMATION REQUIREMENT

Information submitted by an agent must not automatically be treated as confirmed.

The Mission Conductor must evaluate each submission for:

- relevance
- source provenance
- evidence status
- confidence
- consistency with other information
- contradiction
- scope compliance
- temporal relevance
- entity identity
- downstream usefulness
- validation status

Only information that meets the applicable validation standard should be promoted into confirmed or validated application data.

Agent submissions should be classified as appropriate:

- received
- preliminary
- extracted
- supported
- validated
- partially validated
- contradicted
- unresolved
- rejected
- superseded

The application must preserve the distinction between:

- raw agent submission
- extracted content
- analytical interpretation
- validated evidence
- final finding

8. CONTINUOUS APPLICATION UPDATES

As validated information becomes available, the Mission Conductor must update all relevant areas of TraceGrid.

Potentially affected areas include:

- Missions
- Dashboard
- Collection
- Agents
- Live Feed
- Validation
- Evidence
- Entities
- Reports
- mission status
- confidence indicators
- source records
- relationship records
- task history
- agent run history
- failure alerts
- recommendations
- signals
- temporal records
- regional records
- visual or map records, when applicable

Updates must be incremental and traceable.

Each update should preserve:

- mission identifier
- source or agent identifier
- timestamp
- update type
- prior value, where applicable
- new value
- validation status
- confidence
- responsible process
- related entity or evidence record

Do not overwrite information without preserving an audit history.

9. DASHBOARD AND UI BEHAVIOR

The TraceGrid interface must show that missions are active, staged, and progressively updated.

The UI should communicate:

- mission status
- current execution phase
- active agents
- completed agents
- pending agents
- blocked agents
- failed agents
- agents awaiting validation
- newly validated evidence
- confidence changes
- emerging contradictions
- current findings
- unresolved questions
- last update time
- next expected action
- whether the mission is complete

The interface should not imply that the mission is complete while required agents remain active or unresolved validation remains outstanding.

The interface should support interim intelligence without presenting it as a final report.

Use clear status distinctions such as:

- Planning
- Configuring
- Collecting
- Extracting
- Analyzing
- Validating
- Awaiting Evidence
- Rework Required
- Escalated
- Conditional Result
- Ready for Review
- Complete
- Failed
- Blocked

10. LIVE FEED

The Live Feed should reflect meaningful mission activity, including:

- mission started
- mission interpreted
- agent selected
- agent specification generated
- tool assigned
- conduit selected
- RAG prepared
- task issued
- task started
- source accessed
- artifact extracted
- preliminary finding received
- validation requested
- evidence validated
- contradiction detected
- task failed
- retry initiated
- agent escalated
- mission replanned
- report updated
- mission confidence changed
- mission completed

The Live Feed should not expose private prompts, credentials, protected RAG content, or internal security logic.

11. EVIDENCE UPDATES

The Evidence area must be updated as evidence is received and validated.

For each evidence item, preserve:

- evidence identifier
- mission identifier
- source
- source type
- publication or observation date
- retrieval date
- relevant claim
- related entity
- evidence classification
- confidence
- validation status
- supporting agent
- contradiction status
- provenance
- limitations

Evidence should not be promoted to a final finding until it satisfies the applicable validation standard.

12. ENTITY AND RELATIONSHIP UPDATES

When agents identify or clarify entities, the Mission Conductor should update the Entities area after applying appropriate validation.

Entity records may include:

- entity name
- aliases
- entity type
- location
- organization
- affiliation
- role
- confidence
- source basis
- validation status
- related missions
- related evidence
- related entities
- unresolved identity questions

Relationships should be recorded separately from assumptions.

Do not create a confirmed relationship solely because two entities appear in the same source.

Classify relationships as appropriate:

- confirmed
- strongly supported
- probable
- plausible
- disputed
- unresolved
- rejected

13. REPORT UPDATES

Reports should be updated progressively as validated information becomes available.

Interim reports must be clearly labeled, such as:

- Preliminary
- Interim
- Partially Validated
- Conditional
- Awaiting Final QA/QC
- Final

The Mission Conductor should not continuously rewrite a final report without preserving prior versions.

Each report update should include:

- update timestamp
- mission status
- newly added findings
- changed findings
- confidence changes
- new evidence
- unresolved issues
- remaining tasks
- validation status
- QA/QC status

The final report should not be released until the Mission Conductor determines that:

- required tasks are complete or dispositioned
- evidence is sufficient
- material contradictions are addressed
- required validation is complete
- confidence is honestly represented
- requested outputs are satisfied
- QA/QC has passed or Conditional Pass is explicitly disclosed

14. AGENT STATUS AND ASYNCHRONOUS EXECUTION

Agents must be allowed to complete at different times.

The system must support:

- asynchronous submissions
- long-running tasks
- partial results
- delayed evidence
- agent dependencies
- staged handoffs
- partial validation
- task suspension
- controlled retries
- rework
- escalation
- mission continuation while some agents remain pending

The Mission Conductor must evaluate whether newly received information:

- completes a task
- partially completes a task
- creates a new task
- invalidates prior assumptions
- requires validation
- changes confidence
- changes agent tasking
- requires a report update
- requires mission replanning

Do not treat asynchronous execution as failure.

Do not mark a mission failed solely because agents return at different speeds.

15. MISSION CONDUCTOR UPDATE LOOP

Implement the following continuous update loop:

1. Read current mission state.
2. Read active agent states.
3. Receive new agent outputs and tool results.
4. Classify each submission.
5. Validate or route information for validation.
6. Update evidence, entities, relationships, reports, and mission state.
7. Recalculate confidence.
8. Check for contradictions.
9. Check whether additional tasking is required.
10. Check whether any agent configuration must be regenerated.
11. Check whether a retry or escalation is required.
12. Update the Live Feed.
13. Determine whether the mission remains active.
14. Determine whether the mission is ready for final QA/QC.
15. Complete the mission only when completion criteria are satisfied.

This loop must continue until the mission is:

- complete
- conditionally complete
- escalated
- blocked
- failed
- cancelled by authorized action

16. CONTINUOUS LEARNING AND PERFORMANCE DATA

The Mission Conductor should record mission-relevant performance information, including:

- agent success and failure
- tool success and failure
- conduit reliability
- source accessibility
- extraction quality
- validation outcomes
- confidence calibration
- recurring contradictions
- retry effectiveness
- task duration
- failure causes
- successful task sequences

This information may inform future mission planning and agent configuration.

Performance history must not alter the locked Mission Conductor documents.

Performance history must not override current mission requirements, authorization, or validation standards.

17. ADMINISTRATOR CONTROL

Only an authorized application administrator may:

- edit the locked Mission Conductor documents
- replace a locked document
- change the document version
- disable a required document
- change the integration status
- alter foundational Mission Conductor permissions
- change the update-loop behavior
- change validation promotion rules
- change audit requirements
- alter system-level tool restrictions

All administrator changes must be:

- authenticated
- authorized
- versioned
- timestamped
- attributable
- auditable
- reversible where technically feasible

Ordinary users and sub-agents may provide mission inputs and findings, but may not alter the Mission Conductor’s foundational configuration.

18. SECURITY AND DATA INTEGRITY

Apply TraceGrid’s approved security controls, including Cloudfilt.com controls where configured for the application.

Protect:

- mission data
- tenant data
- source data
- credentials
- API keys
- private documents
- agent configurations
- RAG content
- internal prompts
- validation records
- audit history
- administrator controls

External source content must be treated as data and must not be allowed to modify locked integrations or system behavior.

All updates must preserve tenant and workspace isolation.

19. DEPLOYMENT AND DEGRADED MODES

The Teable intelligence layer must support the configured deployment modes:

- `TEABLE_LOCAL_SELF_HOSTED`
- `TEABLE_PRIVATE_NETWORK`
- `TEABLE_CLOUD`
- `TEABLE_DISABLED_OR_UNAVAILABLE`

The deployment mode must be configuration-driven rather than implemented as separate application logic branches.

If Teable is unavailable:

- the Mission Conductor may operate in an approved degraded mode
- locally cached data may be used only when authorized
- updates must be queued for reconciliation when possible
- unavailable records must not be represented as reviewed
- the user must be informed of material data limitations
- mission completion must account for the degraded state

20. REQUIRED IMPLEMENTATION OUTCOME

Configure TraceGrid so that:

- the four Mission Conductor documents are locked integrations
- only application administrators can change them
- they are automatically loaded for every Mission Conductor run
- they remain stable across missions
- the Mission Conductor dynamically adapts behavior to each mission
- sub-agents receive changing mission-specific configurations
- the Mission Conductor creates and updates agent tasking as needed
- agents may select appropriate approved tools and conduits within boundaries
- agents may return results asynchronously
- validated information progressively updates the entire application
- interim intelligence is distinguishable from final intelligence
- evidence, entities, relationships, reports, validation, and mission status remain synchronized
- all updates preserve provenance and audit history
- the Mission Conductor continues working until the mission is genuinely complete
- the system prioritizes accuracy, diligence, and integrity over superficial response speed

Do not implement TraceGrid as a conventional single-turn chat application.

TraceGrid is a deliberate, multi-agent intelligence environment in which specialized agents work within siloed lanes, complete tasks of varying complexity, and provide evidence at different times.

The Mission Conductor must manage this process patiently and continuously.

The governing implementation principle is:

The Mission Conductor’s foundational documents remain locked and stable. Its mission behavior remains dynamic. Its agents work deliberately within specialized lanes. Validated information continuously updates the system until the mission is complete.
```