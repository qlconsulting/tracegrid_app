import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readApiJson, ApiResponseError, SESSION_REQUIRED_MESSAGE } from '../lib/tracegrid/api-response';
import { missionCommand, checkMissionSubmission, submissionWasRejected } from '../components/tracegrid/mission-command';

const html = '<!DOCTYPE html><html><body>Private upstream error details</body></html>';
function redirected(response: Response, url: string) {
  Object.defineProperties(response, { redirected: { value: true }, url: { value: url } });
  return response;
}

test('missing or expired sessions are reported as sign-in errors even if a server follows login to HTML', async () => {
  for (const response of [Response.json({ error: { code: 'authentication_required' } }, { status: 401 }), redirected(new Response(html, { headers: { 'Content-Type': 'text/html' } }), 'https://tracegrid.ai/login?from=%2Fapi%2Fmissions')]) {
    await assert.rejects(() => readApiJson(response), error => {
      assert(error instanceof ApiResponseError);
      assert.equal(error.code, 'authentication_required'); assert.equal(error.status, 401);
      assert.equal(error.message, SESSION_REQUIRED_MESSAGE);
      return true;
    });
  }
});

test('hosting HTML, malformed JSON and unexpected redirects never surface parser errors or HTML bodies', async () => {
  for (const response of [
    new Response(html, { status: 502, headers: { 'Content-Type': 'text/html' } }),
    new Response(html, { headers: { 'Content-Type': 'application/json' } }),
    new Response('{"unfinished":', { headers: { 'Content-Type': 'application/json' } }),
    redirected(Response.json({ run: { id: 'not-a-real-success' } }), 'https://other.example.test/'),
    Response.json(null),
  ]) {
    await assert.rejects(() => readApiJson(response, 'Mission submission could not be confirmed.'), error => {
      assert(error instanceof ApiResponseError);
      assert.match(error.message, /Mission submission could not be confirmed/);
      assert.match(error.message, /Check the saved status/);
      assert.doesNotMatch(error.message, /Unexpected token|DOCTYPE|Private upstream/);
      return true;
    });
  }
});

test('payload, rate and timeout errors have specific messages without claiming the operation failed safely', async () => {
  for (const [status, message] of [[413, /too large/], [429, /too many requests/], [504, /time limit/]] as const) {
    await assert.rejects(() => readApiJson(new Response(html, { status })), message);
  }
});

test('structured validation errors and source recovery details are preserved', async () => {
  const recovery = { status: 'indeterminate', attempts: [] };
  await assert.rejects(() => readApiJson(Response.json({ error: 'Source retrieval is indeterminate.', recovery }, { status: 422 })), error => {
    assert(error instanceof ApiResponseError); assert.deepEqual(error.recovery, recovery); assert.equal(error.message, 'Source retrieval is indeterminate.'); return true;
  });
  await assert.rejects(() => readApiJson(Response.json({ error: { code: 'invalid_arguments', message: 'Confirm a clear objective.' } }, { status: 400 })), { code: 'invalid_arguments', message: 'Confirm a clear objective.' });
  await assert.rejects(() => readApiJson(Response.json({ error: html }, { status: 503 }), 'Review unavailable.'), { message: 'Review unavailable.' });
  await assert.rejects(() => readApiJson(Response.json({ error: { code: 'authentication_required', message: 'The provider connection requires authorization.' } }, { status: 503 })), { message: 'The provider connection requires authorization.', status: 503 });
});

test('valid JSON and application problem JSON remain readable', async () => {
  const data = { status: 'completed', qualification: { ready: true, count: 5 } };
  assert.deepEqual(await readApiJson(Response.json(data)), data);
  await assert.rejects(() => readApiJson(new Response(JSON.stringify({ error: 'Service unavailable.' }), { status: 503, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } })), { message: 'Service unavailable.' });
});

test('a success response must contain a saved mission before the pending request can be cleared',async()=>{
 const original=globalThis.fetch;
 try{for(const body of [{},{run:null},{run:{id:''}},{run:{id:123}}]){
  globalThis.fetch=async()=>Response.json(body);
  await assert.rejects(()=>missionCommand({action:'start'}),{code:'invalid_mission_response'});
 }}finally{globalThis.fetch=original;}
});
test('checking an original submission performs only GET and verifies its response ID',async()=>{
 const original=globalThis.fetch,requestId='1d97112a-593c-42e8-831f-6f76912f80b5',calls:{url:string;method:string}[]=[];
 let body:unknown={submission:{status:'found',requestId},mission:{run:{id:'saved-run'}}};
 globalThis.fetch=async(input,init)=>{calls.push({url:String(input),method:init?.method??'GET'});return Response.json(body);};
 try{
  assert.equal((await checkMissionSubmission(requestId))?.run.id,'saved-run');
  body={submission:{status:'not-found',requestId}};assert.equal(await checkMissionSubmission(requestId),null);
  for(const invalid of [{},{submission:{status:'not-found',requestId:'another-request'}},{submission:{status:'found',requestId},mission:{}}]){
   body=invalid;await assert.rejects(()=>checkMissionSubmission(requestId));
  }
  assert(calls.every(call=>call.method==='GET'&&call.url===`/api/missions?requestId=${requestId}`));
 }finally{globalThis.fetch=original;}
});
test('only a server-confirmed rejection for this request permits editing the submitted command',()=>{
 const requestId='1d97112a-593c-42e8-831f-6f76912f80b5',recovery={submission:{status:'not-started',requestId}};
 assert.equal(submissionWasRejected(new ApiResponseError('Rejected',409,{recovery}),requestId),true);
 assert.equal(submissionWasRejected(new ApiResponseError('Unknown',503,{recovery}),requestId),false);
 assert.equal(submissionWasRejected(new ApiResponseError('Conflict',409),requestId),false);
 assert.equal(submissionWasRejected(new ApiResponseError('Foreign rejection',409,{recovery}),'another-request'),false);
});

test('a mission command with an unconfirmed HTML response never retries or changes its idempotency key', async () => {
  const original = globalThis.fetch; const bodies: string[] = [];
  const command = { action: 'start', requestId: '1d97112a-593c-42e8-831f-6f76912f80b5', mission: { name: 'Unconfirmed request' } };
  globalThis.fetch = async (_input, init) => { bodies.push(String(init?.body)); return new Response(html, { status: 504 }); };
  try {
    await assert.rejects(() => missionCommand(command), /time limit/);
    assert.equal(bodies.length, 1);
    assert.deepEqual(JSON.parse(bodies[0]), command);
  } finally { globalThis.fetch = original; }
});
