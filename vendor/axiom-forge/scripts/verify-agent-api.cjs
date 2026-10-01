// Offline checks: real handlers and crypto, fixture credentials, mocked AI, no network.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const ts = require('typescript');
const { NextResponse } = require('next/server');
const root = path.resolve(__dirname, '..');
const creditModel = 'fixture-teable-credit';
const upstreamKey = 'fixture-upstream-key';
const callerKey = 'fixture-machine-key';
const verifier = crypto.createHash('sha256').update(callerKey).digest('hex');
const agentData = { system: 'System fixture', doctrine: 'Doctrine fixture', spec: 'Specification fixture' };
const promptData = { master: 'Master fixture', task: 'Task fixture', rubric: 'Rubric fixture' };
const payload = { action: 'final', mode: 'agent', state: { identity: { role: 'Contract fixture' } } };
const catalog = {
  defaults: { lg: 'fixture-byok' },
  models: [{ model: 'fixture-byok', isInstance: false }, { model: creditModel, isInstance: true }],
};

function harness(overrides = {}, options = {}) {
  const env = {
    TEABLE_AI_API_BASE_URL: 'https://fixture.invalid',
    TEABLE_AI_API_KEY: upstreamKey,
    AXIOMFORGE_TRACEGRID_KEY_SHA256: verifier,
    ...overrides,
  };
  const calls = [];
  const logs = [];
  let comparisons = 0;
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const loadedModule = { exports: {} };
    cache.set(file, loadedModule);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, {
      module: loadedModule, exports: loadedModule.exports, Error, Request, Response, AbortSignal,
      Buffer, TextDecoder,
      console: { error: (...args) => logs.push(args), log: (...args) => logs.push(args) },
      process: { env },
      require(name) {
        if (name === 'server-only') return {};
        if (name === 'next/server') return { NextResponse };
        if (name === 'node:crypto') return {
          createHash: crypto.createHash,
          timingSafeEqual(actual, expected) {
            comparisons++;
            assert.equal(actual.length, 32);
            assert.equal(expected.length, 32);
            return crypto.timingSafeEqual(actual, expected);
          },
        };
        if (name.startsWith('.')) return load(path.resolve(path.dirname(file), name + '.ts'));
        throw new Error(`Unexpected import: ${name}`);
      },
      async fetch(url, init) {
        calls.push(url);
        assert.equal(init.headers.Authorization, `Bearer ${upstreamKey}`);
        assert(!JSON.stringify(init).includes(callerKey), 'Caller key must not reach gateway');
        assert(!JSON.stringify(init).includes(verifier), 'Verifier must not reach gateway');
        if (url === 'https://fixture.invalid/models') return Response.json(options.catalog ?? catalog);
        assert.equal(url, 'https://fixture.invalid/v1/messages');
        assert.equal(init.headers['x-api-key'], upstreamKey);
        const request = JSON.parse(init.body);
        assert.equal(request.model, creditModel);
        assert(request.messages[0].content.includes('Contract fixture'));
        options.inspectRequest?.(request);
        if (options.throwUpstream) throw new Error(`${callerKey} ${verifier} ${upstreamKey}`);
        if (options.failUpstream) return new Response(`${callerKey} ${verifier} ${upstreamKey}`, { status: 500 });
        const data = options.mode === 'prompt' ? promptData : agentData;
        return Response.json({ content: [{ type: 'text', text: JSON.stringify(data) }] });
      },
    }, { filename: file });
    return loadedModule.exports;
  }
  return {
    machine: load(path.join(root, 'app/api/agents/specifications/route.ts')),
    browser: load(path.join(root, 'app/api/ai/route.ts')),
    calls, logs, env,
    get comparisons() { return comparisons; },
  };
}

function request({ method = 'POST', auth = `Bearer ${callerKey}`, body = JSON.stringify(payload), headers = {} } = {}) {
  return new Request('https://fixture.invalid/api/agents/specifications', {
    method,
    headers: { ...(auth === null ? {} : { Authorization: auth }), 'Content-Type': 'application/json', ...headers },
    ...(method === 'GET' ? {} : { body }),
  });
}

async function result(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  if (status === 401) assert.equal(response.headers.get('www-authenticate'), 'Bearer realm="AxiomForge"');
  const text = await response.text();
  for (const secret of [callerKey, upstreamKey, verifier]) assert(!text.includes(secret));
  return JSON.parse(text);
}

(async () => {
  for (const method of ['GET', 'POST']) {
    for (const auth of [null, `Bearer incorrect-key`, 'Basic fixture', 'Bearer', `Bearer ${callerKey} extra`]) {
      const h = harness();
      const req = request({ method, auth, body: '{', headers: { 'Content-Length': '999999' } });
      Object.defineProperty(req, 'body', { get() { throw new Error('Unauthorized body was accessed'); } });
      assert.deepEqual(await result(await h.machine[method](req), 401), { error: 'Unauthorized' });
      assert.equal(h.calls.length, 0);
      assert.equal(h.logs.length, 0);
      if (auth === 'Bearer incorrect-key') assert.equal(h.comparisons, 1);
    }
  }
  for (const method of ['GET', 'POST']) {
    const h = harness();
    await result(await h.machine[method](request({ method, auth: null, headers: { 'x-api-key': callerKey } })), 401);
    assert.equal(h.calls.length, 0);
  }
  console.log('PASS: missing, incorrect, and malformed credentials rejected before body access or AI');

  for (const value of [undefined, '', 'bad-verifier', 'z'.repeat(64), 'a'.repeat(63)]) {
    const h = harness({ AXIOMFORGE_TRACEGRID_KEY_SHA256: value });
    for (const method of ['GET', 'POST']) {
      await result(await h.machine[method](request({ method })), 503);
    }
    assert.equal(h.calls.length, 0);
    assert.equal(h.logs.length, 0);
  }
  console.log('PASS: missing or malformed verifier fails closed');

  const ready = harness();
  assert.deepEqual(await result(await ready.machine.GET(request({ method: 'GET' })), 200), { ready: true });
  assert.equal(ready.comparisons, 1);
  assert.equal(ready.calls.length, 0);
  for (const name of ['TEABLE_AI_API_KEY', 'TEABLE_AI_API_BASE_URL']) {
    for (const value of [undefined, '', '   ']) {
      const h = harness({ [name]: value });
      assert.deepEqual(await result(await h.machine.GET(request({ method: 'GET' })), 503), { ready: false });
      await result(await h.machine.POST(request()), 503);
      assert.equal(h.calls.length, 0);
    }
  }
  ready.env.TEABLE_AI_API_KEY = undefined;
  assert.deepEqual(await result(await ready.machine.GET(request({ method: 'GET' })), 503), { ready: false });
  console.log('PASS: keyed readiness reflects current AI environment without any gateway calls');

  for (const [body, headers, status] of [
    ['{', {}, 400], ['', {}, 400], ['null', {}, 400], ['[]', {}, 400],
    [JSON.stringify({ ...payload, mode: 'prompt' }), {}, 400],
    [JSON.stringify({ ...payload, action: 'section' }), {}, 400],
    [JSON.stringify({ ...payload, action: 'analysis' }), {}, 400],
    [JSON.stringify({ ...payload, action: 'reverse' }), {}, 400],
    [JSON.stringify({ ...payload, state: null }), {}, 400],
    [JSON.stringify({ ...payload, state: [] }), {}, 400],
    [JSON.stringify({ ...payload, state: 'text' }), {}, 400],
    [JSON.stringify({ action: 'final', mode: 'agent' }), {}, 400],
    [JSON.stringify({ ...payload, settings: {} }), {}, 400],
    [JSON.stringify(payload), { 'Content-Type': 'text/plain' }, 415],
    [JSON.stringify(payload), { 'Content-Length': '65537' }, 413],
    [JSON.stringify(payload), { 'Content-Length': 'invalid' }, 400],
    [' '.repeat(65537), {}, 413],
    [' '.repeat(65537), { 'Content-Length': '1' }, 413],
    [JSON.stringify({ ...payload, state: { text: 'é'.repeat(33000) } }), {}, 413],
    [new Uint8Array([0xff]), {}, 400],
  ]) {
    const h = harness();
    await result(await h.machine.POST(request({ body, headers })), status);
    assert.equal(h.calls.length, 0);
    assert.equal(h.logs.length, 0);
  }
  // Streaming limit works when the sender omits Content-Length.
  const streamed = harness();
  let canceled = false;
  const streamRequest = new Request('https://fixture.invalid/api/agents/specifications', {
    method: 'POST', duplex: 'half',
    headers: { Authorization: `Bearer ${callerKey}`, 'Content-Type': 'application/json' },
    body: new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(32769)); },
      cancel() { canceled = true; },
    }),
  });
  await result(await streamed.machine.POST(streamRequest), 413);
  assert(canceled);
  assert.equal(streamed.calls.length, 0);
  console.log('PASS: only agent final requests accepted; JSON, media type, and streamed byte bounds enforced');

  for (const body of [JSON.stringify(payload), JSON.stringify(payload).padEnd(65536, ' ')]) {
    const h = harness({ AXIOMFORGE_TRACEGRID_KEY_SHA256: verifier.toUpperCase() });
    const response = await h.machine.POST(request({ body, auth: `bearer ${callerKey}` }));
    assert.deepEqual(await result(response, 200), { data: agentData, model: creditModel });
    assert.equal(h.comparisons, 1);
    assert.equal(h.calls.length, 2);
    assert.equal(h.logs.length, 0);
  }
  console.log('PASS: valid keyed requests reuse agent generation and return the exact response contract');

  for (const options of [{ failUpstream: true }, { throwUpstream: true }]) {
    const h = harness({}, options);
    assert.deepEqual(await result(await h.machine.POST(request()), 502), { error: 'Agent specification generation failed' });
    assert.equal(h.logs.length, 0);
  }
  const byok = harness({}, { catalog: { models: [{ model: 'fixture-byok', isInstance: false }] } });
  await result(await byok.machine.POST(request()), 502);
  assert.deepEqual(byok.calls, ['https://fixture.invalid/models']);
  console.log('PASS: gateway errors are sanitized; caller credentials never reach AI; BYOK-only catalogs rejected');

  for (const geography of [
    { region: 'Global/Multi-Regional', country: '' },
    { region: 'Global/Multi-Regional', country: 'Global' },
    { region: 'Europe' },
    { region: 'Europe', country: '' },
    { region: 'Europe', country: 'Germany' },
  ]) {
    const state = { identity: { role: 'Contract fixture', ...geography } };
    for (const action of ['final', 'section']) {
      let inspected = false;
      const h = harness({}, { inspectRequest(upstream) {
        inspected = true;
        assert(upstream.messages[0].content.includes(JSON.stringify(state, null, 2)), 'Preserve selected geography in AI inputs');
        assert(upstream.system.includes('Country is optional.'));
        assert(upstream.system.includes('entire selected region'));
        assert(upstream.system.includes('worldwide expertise'));
        assert(upstream.system.includes('only when identity.country explicitly names one'));
        assert(upstream.system.includes('Do not select a default country'));
      } });
      const response = await (action === 'final' ? h.machine : h.browser).POST(request({
        body: JSON.stringify({ action, mode: 'agent', state, ...(action === 'section' ? { section: 'mission' } : {}) }),
      }));
      assert.equal(response.status, 200);
      assert(inspected);
    }
  }
  console.log('PASS: global, region-only, and country-specific scope preserved in mocked agent generation');

  for (const mode of ['agent', 'prompt']) {
    const h = harness({}, { mode, inspectRequest(upstream) {
      assert.equal(upstream.system.includes('Country is optional.'), mode === 'agent');
    } });
    const response = await h.browser.POST(request({ auth: null, body: JSON.stringify({ ...payload, mode }) }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: mode === 'agent' ? agentData : promptData, model: creditModel });
  }
  console.log('PASS: existing browser agent and prompt workflows preserved');
  console.log('All checks passed using fixture keys and mocked AI; no real credentials or network access.');
})().catch(error => { console.error(error); process.exitCode = 1; });
