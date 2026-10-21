# GRIDLOCK dynamic dispatch + Axiom Forge tailoring across features — plan (18 Oct 2026)

Consolidates the owner's direction from the 2026-10-18 working session. **This is a plan for sign-off and sequencing — NOT yet built.** It is stored in the repo because Cursor will act on it. It is PENDING Cursor's GRIDLOCK table-resolution rewrite (handoff task 3) and the open questions below.

## Target architecture (one model for every agentic feature)

For **every** feature that uses agents — Mission (intake→execution), Information Domain Analysis, Entity Research, Social Research, Writing Studio — the flow is the same, matching Mission Intake:

1. **Feature inputs** (each tab's own inputs) →
2. **GRIDLOCK identifies** inputs/mediums → capabilities → **the agents needed** and **their tools** (dynamic; the feature does NOT pre-designate agents) →
3. **Mission Conductor dispatches** those agents (and only those), with their tools →
4. Each dispatched agent is **Axiom Forge-tailored** from the inputs (per-run system/doctrine/spec) →
5. Each agent **reasons on its already-assigned LLM** (brains/feature models already encoded — unchanged).

**Guardrail:** GRIDLOCK is a router, **not an agent**, and is **never Axiom-Forge-tailored**. It resolves; the resolved agents are what get tailored and dispatched.

## What exists today (verified)

- **GRIDLOCK resolution surface exists:** `gridlock/gateway.ts` `resolveIntake`/`resolveIntakeWithHistory` → `GatewayResult` (capabilities, categories, collectionFocus, coverage); `gridlock/planner.ts` `routeMission` → `MissionRouting` (tool rows + routing). Agents match capabilities/sources via `agent-contracts.ts` `agentContract()` (used in `conductor/gap-refinements.ts`).
- **Mission execution** already follows the target model (GRIDLOCK → Conductor dispatch → Axiom Forge tailoring of a1–a12). ✅
- **Information Domain Analysis** & **Entity Research**: Axiom-Forge-tailored (one per-run expert via `expert.ts`→`runOrganicAxiom`), but the agent is **pre-designated** (the single expert), not GRIDLOCK-identified. Tailoring ✅, GRIDLOCK identification ❌.
- **Social Research**: agents **pre-designated** (a9/a10/a12, selected by a static Conductor step), **no** Axiom Forge tailoring. Both ❌.
- **Writing Studio**: single direct Claude call, **no** agent identification, **no** Axiom Forge tailoring. Both ❌.
- LLMs/brains already assigned for all (feature-model + `AGENT_ORCHESTRATION`). ✅ — not part of this work.

## The change

Replace per-feature pre-designation of agents with **GRIDLOCK identification + Conductor dispatch**, then tailor each dispatched agent via Axiom Forge from the tab inputs. Each feature: maps its tab inputs → a GRIDLOCK intake shape → `resolveIntake`/`routeMission` → the agents + tools it needs → Conductor-style dispatch → tailor each agent (`expertAgentState(inputs + resolution)` → `runOrganicAxiom('final','agent',…)`, deterministic local fallback) → run on the assigned LLM.

## Dependency & sequencing risk

The **GRIDLOCK router rewrite to resolve through the new GRIDLOCK tables** (Capabilities/Agents/Tools) is in Cursor's task list (handoff task 3) and is **not yet complete**. Dynamic agent identification for the features depends on that resolution being trustworthy end-to-end. Feature work should either (a) follow Cursor's GRIDLOCK-resolution completion, or (b) build against the existing `resolveIntake`/`routeMission` surface now and re-point to the new-tables resolution when Cursor lands it.

## Proposed build order (each phase committed + locked separately)

1. **Shared feature→GRIDLOCK→dispatch→tailoring harness.** One tested module: takes a feature's inputs, runs GRIDLOCK identification (`resolveIntake`/`routeMission`), returns the dispatched agents + tools, tailors each via `runOrganicAxiom`. GRIDLOCK stays a router (never tailored) — enforced by a test.
2. **Social Research** onto the harness (replace hard-coded a9/a10/a12 selection with GRIDLOCK identification; tailor each dispatched agent; keep the Grok feature model).
3. **Writing Studio** onto the harness (GRIDLOCK identifies the writing/analysis agents + tools; tailor; keep Claude).
4. **Information Domain Analysis** & **Entity Research**: add GRIDLOCK identification ahead of their existing tailoring.
5. Governance: respect/extend `agent-specialization-lock`, `analyst-specialization`, and the mission-spec/determinism fingerprints; add a test asserting GRIDLOCK is never tailored.

## Open questions for the owner (block the build until answered)

1. **Sequencing vs Cursor's GRIDLOCK rewrite:** build the feature harness now against the existing `resolveIntake`/`routeMission`, or wait until Cursor finishes resolving through the new GRIDLOCK tables? (Building now risks a re-point later.)
2. **Dispatch reuse:** reuse the actual Mission Conductor dispatch path (`conductor/interactive.ts`), or a lighter analyst-side dispatch that calls the same GRIDLOCK identification? (Full reuse is most "same as mission intake" but the heaviest change to governed code.)
3. **Agent set per feature:** eligible set unrestricted (any agent GRIDLOCK finds) or bounded to an analyst-appropriate subset (e.g. Social Research ≈ a9/a10/a12)?
4. **Writing Studio agents:** which agents should GRIDLOCK identify for a writing task — there is no writing agent in `AGENT_ORCHESTRATION` today; does one need to be added?

## Ownership
- GRIDLOCK table-resolution rewrite: **Cursor** (handoff task 3).
- Feature harness + wiring Social Research / Writing Studio / IDA / Entity Research onto it + Axiom Forge tailoring: **Claude**, once sequencing (Q1) and Q2–Q4 are settled.

## Progress
- **Phase 1 — Axiom Forge tailoring — DONE.** All four features are now Axiom-Forge-tailored:
  - Information Domain Analysis & Entity Research — already tailored (`analyst/*/expert.ts`).
  - Social Research — `lib/tracegrid/analyst/social-research/expert.ts` tailors each activated analytic agent (a9/a10/a12) per run via `runOrganicAxiom` with a deterministic local fallback; wired in `analysts.ts`. Keeps the Grok feature model. Commit `1df720e`.
  - Writing Studio — `vendor/writing-studio/lib/expert.ts` tailors the writing agent per request; wired in `managed-ai.ts` (frames the governing instruction). Keeps the Claude routing. Commit `870b3b4`.
  - Tests added for both; no lock fingerprint touched (verified against specialization/report-standard locks).
- **Phase 2 — GRIDLOCK dynamic identification — PENDING** Cursor's GRIDLOCK table-resolution (handoff task 3) and the open questions above. Here GRIDLOCK identifies WHICH agents/tools each feature needs (replacing pre-designation) and the Conductor dispatches them; the Phase 1 tailoring then applies to the GRIDLOCK-identified agents instead of the current fixed sets. GRIDLOCK stays a router, never tailored.
