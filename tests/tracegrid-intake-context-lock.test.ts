import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const hashes={
 'lib/tracegrid/governance/intake-context.ts':'412f969be5a95a29050b1179db397936fe79b16b2c119c05cefb7f344e2c5e1d',
 'lib/tracegrid/intake/empty-mission.ts':'26a56da0c53f14824425742dba66df01ccb4e859ce43c07293560579bab4f420',
 'lib/tracegrid/chat/credit-response.ts':'b13e71c0cf1ae74691e689556b84e0359719a87bc9c237b9b546cbdf10112105',
 'lib/tracegrid/intake/accounting-guide.ts':'2c4889c7094416b32ba551479483bfc7c0b37539e297006a66dc97ccbe501cc0',
 'lib/tracegrid/chat/context-tools.ts':'99ef66568c90e393ad843fb3e0bff51e0125406e87912db40202d37cd34938c5',
 'docs/governance/intake-context-lock.md':'5c38b669828e7e71ec096242d5d07c1ecede8d57c6c4737fe4ea8de398548b19',
};
const source=(path:string)=>readFileSync(path,'utf8');
test('complete intake, inactive defaults and bounded chat tools remain owner-hash-locked',()=>{
 for(const [path,hash] of Object.entries(hashes))assert.equal(createHash('sha256').update(source(path)).digest('hex'),hash,`${path} requires Quintin's explicit approval and a matching ledger/hash update.`);
 const doc=source('docs/governance/intake-context-lock.md');assert.match(doc,/Explicit written approval/);assert.match(doc,/2026-09-28/);for(const path of Object.keys(hashes).filter(path=>path.startsWith('lib/')))assert(doc.includes(path));
});
test('every generation boundary and both chats keep complete context accounting and credit model selection',()=>{
 const ai=source('lib/tracegrid/ai.ts'),clients=source('lib/tracegrid/conductor/clients.ts');
 assert.match(ai,/models\.filter\(model => model\.isInstance\)/);assert.match(ai,/await getCreditModel\(context\.preview \? 'sm' : undefined\)/);assert.match(ai,/qolabaIntakeResponse/);assert.match(ai,/qolabaReading=intakeChannel==='review'/);assert.doesNotMatch(ai,/intakeSourcePage/);assert.match(ai,/scope:'intake'/);assert.match(source('lib/tracegrid/intake/service.ts'),/preview:phase==='cues'/);assert.match(ai,/creditResponse\([\s\S]*context:reviewContext/);assert.match(ai,/COMPLETE PROVIDED INTAKE[\s\S]*contextJson\(mission\)/);assert.match(ai,/context\.chat\?contextToolkit/);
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
