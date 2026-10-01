# Per-mission Axiom Forge agent specifications

## Owner-approved amendment — 2026-09-30

Quintin explicitly requested amending the mandated Mission Conductor rule while maintaining the current default: every mission must prompt for standard configuration or a manual Axiom Forge Agent Specification process. He specified that specialists inherit the human selections except **Primary Objective**, **Deliverable Specifics**, and all of **Capabilities**; generated outputs offer **Accept agent specifications** or **Start over**; acceptance returns to the next mission checkpoint; each agent's outputs are available in an Agents side panel.

This written request authorizes the scoped implementation, tests and corresponding governance/hash updates. It does not authorize changing permanent foundation documents, the Axiom Forge generation algorithm, optimizer formula, provider permissions, collection-plan acceptance, source validation or unrelated governance.

## Rules

1. Every newly created mission pauses before Conductor preparation. Standard is the selected UI default, but requires an explicit owner action. Reads, polling, generic advance, automatic page mounting and programmatic submission cannot choose on the owner's behalf. Existing missions already underway retain their saved behavior.
2. Standard applies the existing pinned Conductor foundation and existing specialist-generation path.
3. Manual begins with Agent Identity, followed by Mission, Capabilities, Reasoning, Collaboration, Doctrine, and input review. It uses the original Axiom Forge field choices, required fields and organic final-agent generator. Mission Purpose retains the accepted intake mission. All other selections are made/reviewed by the human.
4. Manual configuration is mission-specific. It does not modify the permanent foundation, global agent defaults, provider connections or credentials. The server continues to apply the verified methodology and execution safeguards.
5. Generation requires an owner-bound durable reservation, complete validated inputs, a matching input digest and a bounded execution lease. Manual generation, specialist tailoring and agent execution carry the deferred learning receipt and do not read Success or Failure tables. Learning for all agents runs only after the mission ends. Duplicate commands do not regenerate. Active or uncertain work cannot be restarted. Confirmed failures may return to the beginning; failure history is retained.
6. Generated outputs are immutable. Acceptance submits only the current output digest and explicit acceptance, never replacement artifact text. Acceptance applies the saved outputs to a1 and advances exactly to planning context. It does not accept the collection plan or begin collection.
7. Start over discards the candidate, retains the attempt history, restores step one and the accepted mission prefill. Old candidate digests cannot be accepted after restart. Applied specifications cannot be edited or restarted in place.
8. For each selected specialist, the Conductor generates a strict patch containing only `primaryObjective`, `deliverableSpecifics`, and `capabilities`. The server rebuilds its inputs from the accepted human template and that patch. Identity, all remaining Mission fields (including deliverable format), Reasoning, Collaboration, Doctrine and remaining state are copied exactly. The assigned runtime identity, responsibilities and permitted tool scope remain distinct from the inherited descriptive profile.
9. Every specialist retains its applied configuration and generated system prompt, doctrine and specification in the mission. Runtime application verifies inherited selections and parent digests. The accepted Conductor artifacts and already-applied agent outputs cannot be replaced through progress updates.
10. Mission owners can read their saved generated outputs in the Agents side panel, including non-administrator owners. This explicit display does not expose private foundation bodies, credentials, provider account information or general administrator diagnostics. Standard Conductor output remains a public receipt referring to its protected foundation.
11. Later owner-directed plan changes retain existing authority. Frozen human selections remain recorded as accepted; specialist task-specific fields can be prepared for the revised requirements through the existing planning workflow. No frozen output is silently edited.

## Approval ledger

**2026-09-30 — Quintin, learning moves after mission completion:** “Now, refine the code to make all learning take place post mission completion to further speed up the process and remove inhibitors to mission execution. Each mission run will end with learning for all agents.” and “Ensure any governing logic surrounding this is edited to reflect also”. Manual specification, specialist tailoring, assignment, tool execution and every later stage use the deferred receipt; no stage pauses for learning. After the mission ends, its pending outcomes are saved and learning runs for all agents. That learning is claimed before the reply and runs after the reply is sent, so it never delays the mission's last step or the Cancel button. The Mission Console keeps refreshing while it runs, says when it has finished, and offers Retry learning when it has not. This entry records the fingerprint of that combined wiring.

**2026-09-30 — Quintin, learning stays off until after agent execution:** manual specification, specialist tailoring, assignment and tool execution use the deferred receipt. After the assigned agents have executed, the mission saves pending outcomes and the full review includes them. This entry records the fingerprint of that combined wiring.

## Implementation

- `lib/tracegrid/conductor/specification-contract.ts`
- `lib/tracegrid/conductor/specification-policy.ts`
- `lib/tracegrid/conductor/specification-store.ts`
- `lib/tracegrid/conductor/specification-service.ts`
- `lib/tracegrid/conductor/contracts.ts`
- `lib/tracegrid/conductor/store.ts`
- `lib/tracegrid/conductor/interactive.ts`
- `lib/tracegrid/conductor/clients.ts`
- `lib/tracegrid/conductor/local-handler.ts`
- `lib/tracegrid/runtime/customer-view.ts`
- `components/tracegrid/ConductorConfiguration.tsx`
- `components/tracegrid/SpecificationOutputs.tsx`
- `components/tracegrid/AgentSpecificationPanel.tsx`
- `components/tracegrid/MissionConsole.tsx`
- `components/tracegrid/pages/AgentOpsCenter.jsx`

The owner fingerprint test and behavioral suite protect this amendment. The separate native-intake fingerprint records the shared Conductor wiring change. All prior locks remain active.
