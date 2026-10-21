# Code 03 — Axiom Forge: Agent Specification generation moves server-side (Wave 1.1, studio part)

Owner decisions, 14 Oct 2026 (Quintin, in session):
- Keep the Axiom Forge studio for analysts (do NOT admin-gate it).
- Keep the **Prompt Generator** client-side (its output is meant to leave with the analyst).
- The **Agent Specification** is the primary IP: its generation logic must NOT ship to the browser.
- Trim the studio to the two generators; remove Prompt Analysis, Prompt Reverse Engineering, and the Framework Reference tab.
- Integrity condition: **no content may be lost — the agent-spec output must be byte-identical to today.** Guaranteed below by moving the three agent functions VERBATIM and proving equality with a golden-snapshot test.

`generatePrompts(state, mode)` dispatches to `generateAgentSystemPrompt/Doctrine/Spec` (agent) and
`generateMasterPrompt/TaskPrompt/Rubric` (prompt). `engine.js` has no DOM use (server-safe). `RightPanel`
already prefers a `generatedOutputs` prop over client compute, so the rewire is small.

## 1) Split the engine — move the agent generators to a server-only module (verbatim)
Create `vendor/axiom-forge/app/axiom/utils/engine-agent.server.js`:
```js
import 'server-only';
import { getDefault, agentGeographicScope } from './engine';
import { countriesByRegion } from '../store/agentState';

// MOVED VERBATIM from engine.js (unchanged logic => identical output):
//   generateAgentSystemPrompt, generateAgentDoctrine, generateAgentSpec
// Paste those three functions here exactly as they are in engine.js today.
// (If any of them reference a local helper other than getDefault/agentGeographicScope/countriesByRegion,
//  move or import that helper too — do not rewrite the bodies.)

export function generateAgentOutputs(state) {
  return {
    system: generateAgentSystemPrompt(state),
    doctrine: generateAgentDoctrine(state),
    spec: generateAgentSpec(state),
  };
}
```
Then in `vendor/axiom-forge/app/axiom/utils/engine.js`:
- `export const getDefault = ...` (promote the existing `const getDefault` to an export so the server module can import it).
- DELETE `generateAgentSystemPrompt`, `generateAgentDoctrine`, `generateAgentSpec`.
- Change `generatePrompts` to prompt-only and keep the agent branch OUT of the client:
```js
export const generatePrompts = (state) => {
  const master = generateMasterPrompt(state);
  const task = generateTaskPrompt(state);
  const rubric = generateRubric(state);
  return { master, task, rubric };
};
```
Keep `agentGeographicScope` exported in `engine.js` (client components may use it; the server module imports it from here). The client engine.js must NOT import the server module.

Integrity: the three functions are moved, not rewritten — same inputs, same output. Proven by the golden test in step 5.

## 2) Authenticated server route — `app/api/axiom-forge/agent-spec/route.ts`
```ts
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { withIdentityScope } from '@/lib/tracegrid/runtime/identity-scope';
import { assertSameOriginBrowserRequest } from '@/lib/tracegrid/runtime/request-policy';
import { generateAgentOutputs } from '@/vendor/axiom-forge/app/axiom/utils/engine-agent.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export const POST = withIdentityScope(async (request: Request) => {
  try {
    const actor = await verifiedIdentity();
    if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to generate an agent specification.', 401);
    requireAccount(actor);
    assertSameOriginBrowserRequest(request);
    const body = await request.text();
    if (body.length > 400_000) throw new RuntimeFailure('invalid_arguments', 'The agent inputs are too large.', 413);
    return Response.json(generateAgentOutputs(JSON.parse(body)), { headers });
  } catch (error) {
    if (error instanceof RuntimeFailure) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
    return Response.json({ error: { code: 'generation_failed', message: 'The agent specification could not be generated.' } }, { status: 500, headers });
  }
});
```
(Auth pattern matches the existing analyst routes. The route returns the spec to the signed-in analyst — that is the feature; the IP protection is that the *generation logic* no longer ships, not that the output is hidden. No leak-guard here.)

## 3) Rewire `RightPanel.jsx` — agent mode uses only server output; prompt mode stays client
- Change the import to the prompt-only engine use (keep `generatePrompts` for prompt mode; it no longer takes a mode arg).
- In the agent branch (around line 155), REMOVE the client compute + fallback:
```jsx
  if (isAgentMode) {
    const agentOutputs = generatedOutputs && generatedOutputs.system
      ? generatedOutputs
      : { system: '', doctrine: '', spec: '' };
    outputs = {
      system: agentOutputs.system || 'Generating agent system prompt…',
      doctrine: agentOutputs.doctrine || 'Generating behavioral doctrine…',
      spec: agentOutputs.spec || 'Generating agent specification…'
    };
    tabs = [ /* unchanged: system / doctrine / spec */ ];
  } else {
    const promptOutputs = generatePrompts(state);   // prompt mode stays client-side
    ...
  }
```
There must be NO `generatePrompts(state, 'agent')` call anywhere in the client after this.

## 4) Parent wiring — fetch the route on agent generate (App.jsx or the component that owns `generatedOutputs`)
Where the studio currently triggers agent generation / passes `generatedOutputs` into `RightPanel`, call the route and store its result:
```js
const res = await fetch('/api/axiom-forge/agent-spec', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(agentState), credentials: 'same-origin',
});
const agentOutputs = await res.json();            // { system, doctrine, spec }
setGeneratedOutputs(agentOutputs);                 // feeds RightPanel
```
Show the existing ForgeLoader while the request is in flight. The accept-specifications flow
(`missionCommand configure-conductor`) is unchanged; it already persists server-side.

## 5) Studio trim — `App.jsx`
- Remove imports: `PromptAnalysis` (line 33), `PromptReverseEngineering` (line 34), `FrameworkReference` (line 35).
- Remove the nav buttons and `activeMode` branches for `'analysis'`, `'reverse'`, `'framework'` (incl. the `getTitle()` cases at ~340–342). `activeMode` is now only `'generator'`.
- Delete the now-unused component files `components/PromptAnalysis.jsx`, `components/PromptReverseEngineering.jsx`, `components/FrameworkReference.jsx`, and `utils/analyzer.js` + `utils/reverseEngine.js` once nothing imports them (confirm with `rg`). Removing the Framework Reference tab drops the most direct framework exposure; removing analyzer/reverseEngine drops the scoring + reverse heuristics from the bundle.

## 6) Integrity golden test — `tests/tracegrid-axiom-agent-engine.test.ts` (prove no content lost)
BEFORE deleting the agent functions from engine.js, capture goldens from the CURRENT client output, then assert the server module reproduces them exactly:
```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateAgentOutputs } from '../vendor/axiom-forge/app/axiom/utils/engine-agent.server';
import { AGENT_STATES } from './fixtures/axiom-agent-states';   // representative states incl. a locked-mission state
import goldens from './fixtures/axiom-agent-goldens.json';       // captured from pre-refactor generatePrompts(state,'agent')

for (const [name, state] of Object.entries(AGENT_STATES)) {
  test(`agent spec output unchanged: ${name}`, () => {
    assert.deepEqual(generateAgentOutputs(state), goldens[name]);
  });
}
```
Capture `axiom-agent-goldens.json` by running the pre-refactor `generatePrompts(state,'agent')` for each fixture state once; commit it. This is the guarantee that the move changed nothing in the output.

## 7) Locks & bundle check
- New files `engine-agent.server.js`, the route, and the golden test are governed by the **prompt-hardening lock** (SHA-pin + wiring: the agent generators are imported only by the server module/route, never by a client module).
- Extend the lock's bundle-sentinel check to fail if any of these appear under `.open-next/assets/_next/static` / `.next/static`: `[AGENT SYSTEM ARCHITECTURE]`, `[AGENT BEHAVIORAL DOCTRINE]`, `[EXECUTION DOCTRINE]`, `[LAYER 10: BEHAVIORAL SIGNATURE]`, `[SECTION 1: IDENTITY ANCHORING]`.
- `App.jsx`, `RightPanel.jsx`, `engine.js` are vendored studio files; if a lock governs them (mission-specification ledger covered the studio flow), update that lock's hash + ledger citing the 14 Oct 2026 decisions.

## Verify before push
- Capture goldens, then `node --conditions=react-server --import tsx --test tests/tracegrid-axiom-agent-engine.test.ts` (must pass — proves identical output).
- `pnpm build:next`; the bundle-sentinel check finds NONE of the agent markers in client chunks (prompt markers like `[SYSTEM MANDATE]` may remain — prompt generator stays client-side, as intended).
- Manual: open `/axiom-forge`, run the Agent Generator → spec renders (now fetched); run the Prompt Generator → unchanged; Analysis/Reverse/Framework tabs are gone.
- Confirm the agent spec text is identical to a pre-change capture for the same inputs.
