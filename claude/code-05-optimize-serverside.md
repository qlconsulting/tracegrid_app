# Code 05 — Axiom Forge optimize moves server-side (Wave 1.1, data part 2 of 2) — LOCKED CHANGE

Owner approval, 14 Oct 2026 (Quintin, in session): move the optimize computation server-side so the
formula, the agent contracts, and the provider/credential catalog stop shipping to the browser. This
edits the **Axiom Forge optimize–locked** `mission-optimize.ts` and the **intake-ingestion–locked**
`MissionIntake.jsx`; update both locks' hashes/fingerprints + ledgers in the same commit, citing this approval.

Why it works without content loss: `mission-optimize.ts` already stores the result in
`mission.intake.optimization` (`{formula, endstate, brief}`), and `MissionIntake.jsx` was *re-running*
`buildOptimization()` live only to preview it — that live client call is what drags in the formula +
`liveCatalog` (`agentContracts`, `PROVIDERS`). The client can instead render the stored brief; the server
owns the (re)build with the same code. The optimize **FORMULA, FIXTURES, and OPTIMIZATION_FINGERPRINT are
unchanged** — only `import 'server-only'` is added and execution moves — so output is identical and the
fingerprint/mission-optimize tests still pass.

## 1) `lib/tracegrid/intake/mission-optimize.ts` — make it server-only (formula + catalog off the client)
Add as the first line:
```ts
import 'server-only';
```
Nothing else in this file changes. Its SHA changes (new import) → update the frozen hash in
`tests/tracegrid-axiom-optimize-lock.test.ts` and add a ledger entry in `docs/governance/axiom-forge-optimize-lock.md`.
`OPTIMIZATION_FINGERPRINT` stays the same value (the formula is untouched); `tracegrid-mission-optimize*.test.ts`
and `optimizationFingerprint()` continue to pass — that is the proof no content was lost.

## 2) New client-safe helper — `lib/tracegrid/intake/optimization-client.ts` (NO `server-only`)
Port the pure, IP-free state helper so the UI's "Remove optimization" stays instant and the client never
imports the locked module:
```ts
import type { Mission } from '../intelligence-types';

/** Pure state: drop intake.optimization. Identical to the server clearOptimization, no formula/catalog. */
export function removeOptimization(mission: Mission): Mission {
  if (!mission.intake?.optimization) return mission;
  const { optimization: _removed, ...intake } = mission.intake;
  return { ...mission, intake };
}
```
(If `rg` finds any other client-side caller of `connectedMcpProviders`, port that function here too — it's
pure. MissionIntake no longer needs it; the server derives connected MCP providers when it builds.)

## 3) `components/tracegrid/pages/MissionIntake.jsx` — render the stored brief; server owns the build
- Remove the import at line 28 (`buildOptimization, clearOptimization, connectedMcpProviders, optimizeMission, verifyOptimizationFormula` from `mission-optimize`). Keep the `optimizationPreview` import (line 29 — it parses the stored brief, client-safe). Add `import { removeOptimization } from '@/lib/tracegrid/intake/optimization-client';`
- Delete the `connectedMcp` computation (old line 62) — not needed client-side.
- Replace the live rebuild (old line 63) with the stored optimization:
```js
 const optimizationView = mission.intake?.optimization ? { current: mission.intake.optimization } : null;
```
- Line 65 `optimizationPreview(optimizationView.current)` is unchanged (operates on the stored brief).
- "Remove optimization" button (old line 118): `onClick={()=>{updateDraft(current=>removeOptimization(current),'system');toast.success('Axiom Forge optimization removed.');}}`
- Accept flow (old line 73): the client must NOT call `optimizeMission`. The server applies it. Change the accept so the optimized mission comes back from the server (see step 4): `const next = receipt.optimizedMission ?? proposal.mission; updateDraft(next,'system');` (keep the rest of the accept/guard logic).

## 4) Server applies + stores the optimization (intake-ingestion lock)
The optimize/accept path must now be the only place the optimization is built and written, using the
existing server helpers (`optimizeMission` / `refreshOptimization`, which already say "a client-supplied
brief is never trusted"):
- In `store.intakeAcceptRefinement` (the `accept-refinement` op), after recording the receipt, apply
  `optimizeMission(acceptedMission, { connectedMcp })` server-side — deriving `connectedMcp` from the
  stored registry connections via `connectedMcpProviders(...)` on the server — and return the optimized
  mission on the receipt (e.g. `receipt.optimizedMission`).
- Confirm the existing `operation:'optimize'` path (handler.ts:22, service.ts grounded optimize) writes
  `intake.optimization` server-side via the same helper; if it currently relies on the client to persist
  it, make it persist server-side.
These touch intake-ingestion–locked files — update that lock's fingerprint (`node scripts/fingerprint-locks.mjs`)
+ ledger in the same commit.

## 5) Lock + bundle check
- New `optimization-client.ts` → prompt-hardening lock (SHA-pin; wiring assertion: it imports nothing from `mission-optimize`).
- Extend the bundle-sentinel check to fail if any of these appear under `.open-next/assets/_next/static` / `.next/static`:
  `axiom-forge-optimize/`, `missionConstraints.intake.optimization is the owner-locked`, the fingerprint
  `c61db2c7174f874d9fd12dfbd0eee3102a9153d634cd1358486175c08b1a388a`, any provider endpoint host (e.g. `mcp.brightdata.com`),
  any `*_API_KEY` credential variable name, and the agent-contract phrase `final decision maker for the agentic force`.
  (This single check now proves Code 03/04/05 all kept their IP off the client.)

## Verify before push
- `node --conditions=react-server --import tsx --test tests/tracegrid-mission-optimize.test.ts tests/tracegrid-axiom-optimize-lock.test.ts` pass (fingerprint identical → no content lost).
- `pnpm build:next`; the bundle-sentinel check finds NONE of the step-5 strings in client chunks.
- `pnpm test:tracegrid` green (watch intake suites + the optimize lock tests with updated file hash).
- Manual: open `/mission`, press "Axiom Forge optimize" → proposal + accept → the brief renders (now from the stored, server-built optimization); "Remove optimization" works; the brief text is identical to a pre-change capture for the same inputs.
