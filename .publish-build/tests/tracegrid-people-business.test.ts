import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { normalizeCompany, normalizePerson } from '../lib/tracegrid/analyst/people-business/normalize';

// ---------------------------------------------------------------------------
// Fixtures: representative LeadOcean shapes. A thin search row, a full enrich
// record, fallback-only rows, and company rows with industry/address variants.
// ---------------------------------------------------------------------------
const searchRow = {
  profile_data: {
    profile_full_name: 'Jane Analyst',
    profile_headline: 'Head of Research at Globex',
    profile_url: 'https://www.linkedin.com/in/jane-analyst',
    profile_address: 'Amman, Jordan',
  },
  contact_data: { contact_current_experiences: [{ job_title: 'Head of Research', company_name: 'Globex Corporation' }] },
  meta: { source_ids: { person_id: 'lo_person_123' } },
  has_email: true,
  has_phone: false,
  email_status: 'verified',
};
const enrichRecord = {
  profile_data: {
    profile_full_name: 'Omar Field',
    profile_url: 'https://www.linkedin.com/in/omar-field',
    profile_address: { city: 'Aqaba', country: 'Jordan' }, // object without .formatted
  },
  contact_data: {
    contact_current_experiences: [{ job_title: 'Operations Lead', company_name: 'Port Authority' }],
    contact_emails: [{ email: 'omar@port.example' }, { address: 'omar.field@mail.example' }, { email: '' }, { note: 'no address here' }],
    contact_phones: [{ phone: '+962-7-0000-0000' }, { number: '+962-7-1111-1111' }, { phone: '' }],
  },
  meta: { source_ids: { person_id: 'lo_person_456' } },
};
const companyArrayIndustry = {
  company_data: {
    company_name: 'Globex Corporation',
    company_domain: 'globex.example',
    company_industries: ['Logistics', 'Shipping'], // array -> first element
    company_employees: 5200, // number -> stringified
    company_primary_address: { formatted: 'Amman, Jordan' },
  },
};
const companyStringIndustry = {
  company_data: {
    company_name: 'Initech',
    company_industries: 'Software', // plain string
    company_employees: '120', // string kept
    company_primary_address: { city: 'Austin', country: 'USA' }, // object -> city
  },
};

// ===========================================================================
// Normalizer tests: these import ONLY ../lib/.../normalize so they run under a
// plain `node --experimental-strip-types --test` with no project dependencies.
// ===========================================================================
test('normalizePerson reads a search row across the documented field paths', () => {
  const person = normalizePerson(searchRow);
  assert(person);
  assert.equal(person.name, 'Jane Analyst');
  assert.equal(person.headline, 'Head of Research at Globex');
  assert.equal(person.linkedinUrl, 'https://www.linkedin.com/in/jane-analyst');
  assert.equal(person.location, 'Amman, Jordan');
  assert.equal(person.jobTitle, 'Head of Research');
  assert.equal(person.company, 'Globex Corporation');
  assert.equal(person.personId, 'lo_person_123');
  assert.equal(person.hasEmail, true);
  assert.equal(person.hasPhone, false);
  assert.equal(person.emailStatus, 'verified');
  // A search row carries no contact arrays, so no emails/phones are invented.
  assert.equal(person.emails, undefined);
  assert.equal(person.phones, undefined);
});

test('normalizePerson reads a full enrich record, including object address and email/phone alternates', () => {
  const person = normalizePerson(enrichRecord);
  assert(person);
  assert.equal(person.name, 'Omar Field');
  assert.equal(person.jobTitle, 'Operations Lead');
  assert.equal(person.company, 'Port Authority');
  assert.equal(person.linkedinUrl, 'https://www.linkedin.com/in/omar-field');
  assert.equal(person.location, 'Aqaba'); // no .formatted -> .city
  assert.equal(person.personId, 'lo_person_456');
  // contact_emails: .email, then the .address fallback; empty/absent entries dropped.
  assert.deepEqual(person.emails, ['omar@port.example', 'omar.field@mail.example']);
  // contact_phones: .phone, then the .number fallback; empty entries dropped.
  assert.deepEqual(person.phones, ['+962-7-0000-0000', '+962-7-1111-1111']);
  // No boolean presence flags on this record, so they stay absent.
  assert.equal(person.hasEmail, undefined);
  assert.equal(person.hasPhone, undefined);
});

test('normalizePerson falls back to row-level fields and reads an address .formatted', () => {
  const person = normalizePerson({
    full_name: 'Sam Fallback',
    title: 'Director',
    company_name: 'Initech',
    person_id: 'lo_fallback_1',
    profile_data: { profile_address: { formatted: 'Remote', city: 'ignored' } },
  });
  assert(person);
  assert.equal(person.name, 'Sam Fallback');
  assert.equal(person.jobTitle, 'Director');
  assert.equal(person.company, 'Initech');
  assert.equal(person.personId, 'lo_fallback_1');
  assert.equal(person.location, 'Remote'); // .formatted wins over .city
  // row.name is the last-resort name source.
  assert.equal(normalizePerson({ name: 'Only Name' })?.name, 'Only Name');
  // row.job_title is an accepted alternate to row.title.
  assert.equal(normalizePerson({ name: 'A', job_title: 'Engineer' })?.jobTitle, 'Engineer');
});

test('normalizePerson returns undefined when no name can be read', () => {
  assert.equal(normalizePerson({ profile_data: { profile_headline: 'No name here' } }), undefined);
  assert.equal(normalizePerson({ contact_data: { contact_emails: [{ email: 'x@y.example' }] } }), undefined);
  assert.equal(normalizePerson({}), undefined);
  assert.equal(normalizePerson(null), undefined);
  assert.equal(normalizePerson('not an object'), undefined);
});

test('normalizeCompany handles industry as array or string, object address, and stringifies employees', () => {
  const fromArray = normalizeCompany(companyArrayIndustry);
  assert(fromArray);
  assert.equal(fromArray.name, 'Globex Corporation');
  assert.equal(fromArray.domain, 'globex.example');
  assert.equal(fromArray.industry, 'Logistics'); // first array element
  assert.equal(fromArray.employees, '5200'); // number coerced to String
  assert.equal(fromArray.location, 'Amman, Jordan');

  const fromString = normalizeCompany(companyStringIndustry);
  assert(fromString);
  assert.equal(fromString.industry, 'Software'); // string used directly
  assert.equal(fromString.employees, '120'); // string kept
  assert.equal(fromString.location, 'Austin'); // object -> city

  // industry as an object with a name.
  assert.equal(normalizeCompany({ company_data: { company_name: 'Acme', company_industries: { name: 'Manufacturing' } } })?.industry, 'Manufacturing');
});

test('normalizeCompany falls back to row-level name and returns undefined without a name', () => {
  assert.equal(normalizeCompany({ name: 'Fallback Co' })?.name, 'Fallback Co');
  assert.equal(normalizeCompany({ company_name: 'Row Co' })?.name, 'Row Co');
  assert.equal(normalizeCompany({ company_data: { company_domain: 'nameless.example' } }), undefined);
  assert.equal(normalizeCompany({}), undefined);
  assert.equal(normalizeCompany(null), undefined);
});

// ===========================================================================
// Client tests: provider/service exercised with a mock fetcher or fake client.
// They import `@/`-aliased runtime modules, `zod` and `server-only`, so they run
// under the project test runner (`test:runtime`, which uses tsx). Under a plain
// `node --experimental-strip-types` run those specifiers do not resolve, so each
// test skips itself rather than failing — keeping the normalizer tests above
// runnable on their own.
// ===========================================================================
async function loadOrSkip<T = Record<string, unknown>>(t: TestContext, moduleName: 'provider' | 'service'): Promise<T | undefined> {
  try {
    return (await import(`../lib/tracegrid/analyst/people-business/${moduleName}`)) as T;
  } catch (error) {
    t.skip(`requires the project test runner (tsx, zod, server-only, @/ alias): ${(error as Error).message}`);
    return undefined;
  }
}

test('createLeadOcean.peopleSearch builds the GET, sends the key only in the header, normalizes and reports the total', async (t) => {
  const mod = await loadOrSkip<typeof import('../lib/tracegrid/analyst/people-business/provider')>(t, 'provider');
  if (!mod) return;
  const seen: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (input: Parameters<typeof fetch>[0], init: RequestInit) => {
    seen.push({ url: String(input), init });
    return Response.json({ success: true, data: [searchRow], meta: { total: 42 } });
  }) as typeof fetch;
  const client = mod.createLeadOcean(fetcher);
  const result = await client.peopleSearch({ title: 'Head of Research', companyName: 'Globex', country: 'Jordan', limit: 3 }, 'lo-secret-key', AbortSignal.timeout(5000));
  const url = new URL(seen[0].url);
  assert.equal(url.origin + url.pathname, 'https://api.leadocean.io/v1/people/search');
  assert.equal(url.searchParams.get('title'), 'Head of Research');
  assert.equal(url.searchParams.get('companyName'), 'Globex');
  assert.equal(url.searchParams.get('country'), 'Jordan');
  assert.equal(url.searchParams.get('limit'), '3');
  assert.equal(url.searchParams.get('count'), '3');
  assert(!seen[0].url.includes('lo-secret-key'));
  assert.equal(new Headers(seen[0].init.headers).get('x-api-key'), 'lo-secret-key');
  assert.equal(seen[0].init.cache, 'no-store');
  assert.equal(seen[0].init.redirect, 'manual');
  assert.equal(result.total, 42);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].name, 'Jane Analyst');
});

test('createLeadOcean maps provider failures to RuntimeFailure codes without echoing the key', async (t) => {
  const mod = await loadOrSkip<typeof import('../lib/tracegrid/analyst/people-business/provider')>(t, 'provider');
  if (!mod) return;
  let mode = 'ok';
  const fetcher = (async () => {
    if (mode === '429') return new Response('busy', { status: 429 });
    if (mode === '401') return new Response('denied', { status: 401 });
    if (mode === '403') return new Response('denied', { status: 403 });
    if (mode === '500') return new Response('boom', { status: 500 });
    if (mode === 'garbage') return new Response('not json', { status: 200 });
    if (mode === 'throw') throw new Error('lo-secret-key leaked into the network error');
    return Response.json({ success: true, data: [], meta: {} });
  }) as typeof fetch;
  const client = mod.createLeadOcean(fetcher);
  for (const [failure, status] of [['429', 429], ['401', 502], ['403', 502], ['500', 502], ['garbage', 502], ['throw', 502]] as const) {
    mode = failure;
    await assert.rejects(
      () => client.peopleSearch({ title: 'x' }, 'lo-secret-key', AbortSignal.timeout(5000)),
      (error: { status?: number; code?: string; message?: string }) => error.status === status && !String(error.message).includes('lo-secret-key'),
    );
  }
  // An aborted request is reported as a timeout.
  const aborted = new AbortController();
  aborted.abort();
  mode = 'throw';
  await assert.rejects(
    () => client.peopleSearch({ title: 'x' }, 'lo-secret-key', aborted.signal),
    (error: { status?: number; code?: string }) => error.status === 504 && error.code === 'timeout',
  );
});

test('createLeadOcean.personEnrich POSTs exactly one identifier plus the reveal flag', async (t) => {
  const mod = await loadOrSkip<typeof import('../lib/tracegrid/analyst/people-business/provider')>(t, 'provider');
  if (!mod) return;
  let captured: { url: string; method?: string; body: unknown; headers: Headers } | undefined;
  const fetcher = (async (input: Parameters<typeof fetch>[0], init: RequestInit) => {
    captured = { url: String(input), method: init.method, body: JSON.parse(String(init.body)), headers: new Headers(init.headers) };
    return Response.json({ success: true, data: enrichRecord });
  }) as typeof fetch;
  const client = mod.createLeadOcean(fetcher);
  const record = await client.personEnrich({ linkedinUrl: 'https://www.linkedin.com/in/omar-field', email: 'ignored@when-linkedin.example' }, 'lo-secret-key', AbortSignal.timeout(5000), true);
  assert.equal(captured?.url, 'https://api.leadocean.io/v1/people/enrich');
  assert.equal(captured?.method, 'POST');
  assert.deepEqual(captured?.body, { linkedin_url: 'https://www.linkedin.com/in/omar-field', reveal_email: true });
  assert.equal(captured?.headers.get('x-api-key'), 'lo-secret-key');
  assert.equal(record?.name, 'Omar Field');
  assert.deepEqual(record?.emails, ['omar@port.example', 'omar.field@mail.example']);
  // No identifier is an invalid-arguments failure, not a wasted billed call.
  await assert.rejects(() => client.personEnrich({}, 'lo-secret-key', AbortSignal.timeout(5000)), (error: { status?: number; code?: string }) => error.status === 400 && error.code === 'invalid_arguments');
});

test('createLeadOcean.companySearch builds repeatable array filters and normalizes rows', async (t) => {
  const mod = await loadOrSkip<typeof import('../lib/tracegrid/analyst/people-business/provider')>(t, 'provider');
  if (!mod) return;
  let seenUrl = '';
  const fetcher = (async (input: Parameters<typeof fetch>[0]) => {
    seenUrl = String(input);
    return Response.json({ success: true, data: [companyArrayIndustry], meta: { total: 1 } });
  }) as typeof fetch;
  const client = mod.createLeadOcean(fetcher);
  const result = await client.companySearch({ name: ['Globex', 'Globex Corp'], domain: 'globex.example', hqCountry: 'Jordan', limit: 4 }, 'lo-secret-key', AbortSignal.timeout(5000));
  const url = new URL(seenUrl);
  assert.equal(url.origin + url.pathname, 'https://api.leadocean.io/v1/companies/search');
  assert.deepEqual(url.searchParams.getAll('name[]'), ['Globex', 'Globex Corp']);
  assert.deepEqual(url.searchParams.getAll('domain[]'), ['globex.example']);
  assert.equal(url.searchParams.get('hqCountry'), 'Jordan');
  assert.equal(url.searchParams.get('limit'), '4');
  assert.equal(result.candidates[0].name, 'Globex Corporation');
  assert.equal(result.candidates[0].employees, '5200');
  assert.equal(result.total, 1);
});

test('resolvePerson maps intake fields to a people search, caps results and surfaces not_configured', async (t) => {
  const mod = await loadOrSkip<typeof import('../lib/tracegrid/analyst/people-business/service')>(t, 'service');
  if (!mod) return;
  const calls: { params: unknown; key: string }[] = [];
  const fakeClient = {
    peopleSearch: async (params: unknown, key: string) => {
      calls.push({ params, key });
      return { candidates: [{ name: 'Jane Analyst' }, { name: 'Other Jane' }], total: 2 };
    },
    personEnrich: async () => undefined,
    companySearch: async () => ({ candidates: [], total: 0 }),
    companyEnrich: async () => undefined,
  } as unknown as ReturnType<typeof import('../lib/tracegrid/analyst/people-business/provider')['createLeadOcean']>;
  const resolved = await mod.resolvePerson({ name: 'Jane Analyst', company: 'Globex', title: 'Head of Research', country: 'Jordan', limit: 1 }, 'lo-secret-key', fakeClient);
  assert.equal(resolved.source, 'leadocean');
  assert.equal(resolved.candidates.length, 1); // capped to the requested limit
  assert.equal(resolved.total, 2);
  assert.deepEqual(calls[0].params, { title: 'Head of Research', companyName: 'Globex', country: 'Jordan', limit: 1 });
  assert.match(resolved.notice, /search-only/);
  // A valid request with no key is a configuration failure the caller can fall back from.
  await assert.rejects(() => mod.resolvePerson({ name: 'Jane Analyst' }, '', fakeClient), (error: { status?: number; code?: string }) => error.status === 503 && error.code === 'not_configured');
  // A too-short name is rejected by the schema before any key check.
  await assert.rejects(() => mod.resolvePerson({ name: 'J' }, 'lo-secret-key', fakeClient));
});

test('resolveCompany requires a name or domain and enrich guards reject empty references', async (t) => {
  const mod = await loadOrSkip<typeof import('../lib/tracegrid/analyst/people-business/service')>(t, 'service');
  if (!mod) return;
  const fakeClient = {
    peopleSearch: async () => ({ candidates: [], total: 0 }),
    personEnrich: async () => undefined,
    companySearch: async () => ({ candidates: [{ name: 'Globex Corporation' }], total: 1 }),
    companyEnrich: async () => undefined,
  } as unknown as ReturnType<typeof import('../lib/tracegrid/analyst/people-business/provider')['createLeadOcean']>;
  const resolved = await mod.resolveCompany({ domain: 'globex.example' }, 'lo-secret-key', fakeClient);
  assert.equal(resolved.candidates[0].name, 'Globex Corporation');
  assert.match(resolved.notice, /search-only/);
  // Neither name nor domain -> schema refine rejects.
  await assert.rejects(() => mod.resolveCompany({ country: 'Jordan' }, 'lo-secret-key', fakeClient));
  // Empty enrich references are invalid-arguments failures (billed calls are not wasted).
  await assert.rejects(() => mod.enrichPerson({}, 'lo-secret-key', fakeClient), (error: { status?: number; code?: string }) => error.status === 400 && error.code === 'invalid_arguments');
  await assert.rejects(() => mod.enrichCompany({}, 'lo-secret-key', fakeClient), (error: { status?: number; code?: string }) => error.status === 400 && error.code === 'invalid_arguments');
  // enrich also gates on the key.
  await assert.rejects(() => mod.enrichCompany({ domain: 'globex.example' }, ''), (error: { status?: number; code?: string }) => error.status === 503 && error.code === 'not_configured');
});
