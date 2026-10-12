import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const policy='docs/governance/mission-specification-lock.md';
const source=(path:string)=>readFileSync(path,'utf8');
const paths=[...source(policy).matchAll(/^- `([^`]+)`/gm)].map(match=>match[1]);
const approvalFingerprint='3b156d412f6b24dd84dfab45224f48147937cd6bf6a532a8013b44d8d8389d50';
test('the owner-approved per-mission specification boundary retains its exact implementation fingerprint',()=>{
 const hash=createHash('sha256');for(const path of [...paths,policy])hash.update(path+'\0').update(readFileSync(path)).update('\0');
 assert.equal(hash.digest('hex'),approvalFingerprint,'Changes require the repository owner’s explicit amendment and matching governance record.');assert.equal(paths.length,39);
});
test('owner review and CI cover the new configuration gate and inheritance boundary',()=>{
 const owners=source('.github/CODEOWNERS'),workflow=source('.github/workflows/governance-locks.yml');for(const path of paths)assert(owners.includes(`/${path} @qlconsulting`),path);
 assert(workflow.includes('tests/tracegrid-agent-mission-details.test.ts'));assert(workflow.includes('pnpm test:mission-continuity'));assert(workflow.includes('pnpm build:mission-worker'));assert(JSON.parse(source('package.json')).scripts['build:next'].includes('scripts/build-mission-worker.mjs'));
 assert(workflow.includes('pnpm test:manual-conductor'));assert(source('package.json').includes('tests/tracegrid-manual-conductor.test.ts'));assert(source(policy).includes('Primary Objective'));assert(source(policy).includes('Start over'));
 const worker=source('wrangler.worker.toml');assert.match(worker,/^main = "workers\/cloudflare-worker\.ts"$/m);assert.match(worker,/^\[triggers\]\ncrons = \["\* \* \* \* \*"\]$/m);
});
