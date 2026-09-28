import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const hashes={
 'lib/tracegrid/governance/intake-context.ts':'eb59572829c9b51bf1b7fb2119c26b3992312fe173487813bddf89bb97c69af7',
 'lib/tracegrid/intake/empty-mission.ts':'26a56da0c53f14824425742dba66df01ccb4e859ce43c07293560579bab4f420',
 'lib/tracegrid/chat/credit-response.ts':'3c14186acab202405a874211ae71321dda4947f6235f5bbc722eb38e53383811',
 'lib/tracegrid/chat/context-tools.ts':'6b4ec20b6d4f4cf8c1340d6735e6d67dfbddcfa7e0380fae0f7d507cb254fd51',
 'docs/governance/intake-context-lock.md':'4f6bfa416c0bb3770368e7e3eef7db9fd5f7b44bd891dad3adb2eaa45761071b',
};
const source=(path:string)=>readFileSync(path,'utf8');
test('complete intake, inactive defaults and bounded chat tools remain owner-hash-locked',()=>{
 for(const [path,hash] of Object.entries(hashes))assert.equal(createHash('sha256').update(source(path)).digest('hex'),hash,`${path} requires Quintin's explicit approval and a matching ledger/hash update.`);
 const doc=source('docs/governance/intake-context-lock.md');assert.match(doc,/Explicit written approval/);assert.match(doc,/2026-09-28/);for(const path of Object.keys(hashes).filter(path=>path.startsWith('lib/')))assert(doc.includes(path));
});
test('every generation boundary and both chats keep complete context accounting and credit model selection',()=>{
 const ai=source('lib/tracegrid/ai.ts'),clients=source('lib/tracegrid/conductor/clients.ts');
 assert.match(ai,/models\.filter\(model => model\.isInstance\)/);assert.match(ai,/await getCreditModel\(\)/);assert.match(ai,/creditResponse\([\s\S]*context:reviewContext/);assert.match(ai,/COMPLETE PROVIDED INTAKE[\s\S]*contextJson\(mission\)/);assert.match(ai,/context\.chat\?contextToolkit/);
 assert.match(clients,/await getCreditModel\(\)/);assert.match(clients,/intakeContext:intakeContextIndex\(intakeContext\(context\.mission/);assert.match(clients,/creditResponse\([\s\S]*context:accounting/);assert.match(clients,/contextJson\(\{agent:context\.agent[\s\S]*missionConstraints:context\.mission/);assert.match(clients,/phase==='plan-review'/);assert.match(clients,/contextToolkit/);
 assert.match(source('lib/tracegrid/intelligence-types.ts'),/emptyMission:Mission = emptyIntake\(\)/);
 assert.match(source('lib/tracegrid/intake/service.ts'),/chat:operation==='review'&&phase==='review'/);
 assert.match(source('lib/tracegrid/intake/qualification.ts'),/answer:parsed\.answer\.trim\(\)/);
 assert.match(source('components/tracegrid/GroundedRequest.tsx'),/ConductorChat/);assert.match(source('components/tracegrid/CollectionPlanReview.tsx'),/ConductorChat/);
});
test('owner rules and CI retain all seven governance locks and exercise context behavior',()=>{
 const workflow=source('.github/workflows/governance-locks.yml'),owners=source('.github/CODEOWNERS');
 for(const name of ['axiom-optimize','command-tool-authority','intake-gates','gridicon','mission-tool-containment','split-ops','intake-context'])assert(workflow.includes(`tests/tracegrid-${name}-lock.test.ts`),name);
 assert(workflow.includes('tests/tracegrid-intake-context.test.ts'));
 for(const path of Object.keys(hashes).filter(path=>path.startsWith('lib/')))assert(owners.includes(`/${path} @qlconsulting`));
 for(const path of ['.cursor/rules/owner-governance-locks.mdc','teable.md','axiom-forge/teable.md'])assert(source(path).includes('docs/governance/intake-context-lock.md'),path);
});
