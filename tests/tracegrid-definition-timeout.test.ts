import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { organicGenerationDeadline } from '../axiom-forge/app/api/ai/generation';
import { DEFINITION_TIMEOUT_MS } from '../lib/tracegrid/conductor/definition-method';

const read=(path:string)=>readFileSync(path,'utf8');

test('an agent definition gets 100 seconds instead of 50, unclamped by the organic generator',()=>{
 assert.equal(DEFINITION_TIMEOUT_MS,100_000);
 assert.equal(organicGenerationDeadline(DEFINITION_TIMEOUT_MS),100_000);
});

test('both definition paths stay 10 seconds inside their unchanged 110-second command deadlines',()=>{
 assert.match(read('lib/tracegrid/conductor/specification-service.ts'),/signal:AbortSignal\.timeout\(Math\.max\(1,Math\.min\(100000,Date\.parse\(record\.deadline\)-Date\.now\(\)-8000\)\)\)/);
 assert.match(read('lib/tracegrid/conductor/interactive.ts'),/return AbortSignal\.timeout\(Math\.min\(100000,remaining\(\)-8000\)\);/);
 for(const path of ['lib/tracegrid/conductor/store.ts','lib/tracegrid/conductor/specification-store.ts'])assert.match(read(path),/record\.deadline=new Date\(Date\.now\(\)\+110000\)/,path);
 assert.match(read('lib/tracegrid/conductor/definition-method.ts'),/with a 100-second total deadline and 3200 output tokens/);
});
