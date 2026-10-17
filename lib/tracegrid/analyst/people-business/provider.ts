import 'server-only';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { normalizeCompany, normalizePerson, type CompanyRecord, type PersonCandidate } from './normalize';

/** LeadOcean people/business data API. Authenticated with an `x-api-key` header, never a query string. */
const BASE_URL = 'https://api.leadocean.io';
/** Bounded response read: people/company records are small, so a larger body is a misbehaving provider. */
const MAX_BYTES = 4_000_000;

type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => (value && typeof value === 'object' && !Array.isArray(value) ? (value as ObjectValue) : {});
const nonNegativeNumber = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined);
const asArray = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : value ? [value] : []);
/** LeadOcean caps a page at 25 records; the search methods never ask for more. */
const boundLimit = (value: number | undefined): number => Math.min(25, Math.max(1, Math.trunc(value ?? 5)));

export type PeopleSearchParams = { title?: string; companyName?: string; domain?: string; country?: string; limit?: number };
export type CompanySearchParams = { name?: string | string[]; domain?: string | string[]; hqCountry?: string; limit?: number };
export type PersonReference = { linkedinUrl?: string; email?: string; personId?: string };
export type CompanyReference = { domain?: string; linkedinUrl?: string };

export function createLeadOcean(fetcher: typeof fetch = fetch) {
  /**
   * One LeadOcean request: records it through NoCodeBackend, sends the key only in the header,
   * reads a bounded body, and returns the `{ success, data, meta }` envelope. Every failure is
   * mapped to a RuntimeFailure that never echoes the key or the raw provider body.
   */
  async function call(label: string, url: URL, key: string, signal: AbortSignal, body?: unknown): Promise<{ data: unknown; meta: ObjectValue }> {
    try {
      const response = await withApiCoordination('leadocean', label, () =>
        fetcher(url, {
          method: body === undefined ? 'GET' : 'POST',
          headers: { 'x-api-key': key, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal,
          cache: 'no-store',
          redirect: 'manual',
        }),
      );
      if (response.status === 429) throw new RuntimeFailure('task_busy', 'The people and business data service is busy. Try again shortly.', 429);
      if (response.status === 401 || response.status === 403)
        throw new RuntimeFailure('provider_error', 'The people and business data service rejected TraceGrid’s access. An administrator must check LEADOCEAN_API_KEY and credits.', 502);
      if (!response.ok) throw new RuntimeFailure('provider_error', 'The people and business data service could not complete this request.', 502);
      const reader = response.body?.getReader();
      if (!reader) throw new Error('Missing body');
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          size += next.value.byteLength;
          if (size > MAX_BYTES) throw new Error('Oversize body');
          chunks.push(next.value);
        }
      } finally {
        await reader.cancel().catch(() => undefined);
      }
      const envelope = object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (envelope.success === false) throw new Error('Unsuccessful response');
      return { data: envelope.data, meta: object(envelope.meta) };
    } catch (error) {
      if (error instanceof RuntimeFailure) throw error;
      if (signal.aborted) throw new RuntimeFailure('timeout', 'The people and business data service did not answer in time. Try again.', 504);
      throw new RuntimeFailure('provider_error', 'The people and business data service returned no usable response.', 502);
    }
  }

  return {
    /** GET /v1/people/search. LeadOcean has no free-text name filter, so only the documented filters are sent. */
    async peopleSearch(params: PeopleSearchParams, key: string, signal: AbortSignal): Promise<{ candidates: PersonCandidate[]; total?: number }> {
      const url = new URL('/v1/people/search', BASE_URL);
      if (params.title) url.searchParams.set('title', params.title);
      if (params.companyName) url.searchParams.set('companyName', params.companyName);
      if (params.domain) url.searchParams.set('domain', params.domain);
      if (params.country) url.searchParams.set('country', params.country);
      const limit = boundLimit(params.limit);
      url.searchParams.set('limit', String(limit)); // candidate rows + meta.total; `count=true` is a separate free rows-less total probe, never a page size
      const { data, meta } = await call('people.search', url, key, signal);
      const candidates = (Array.isArray(data) ? data : []).map((row) => normalizePerson(row)).filter((record): record is NonNullable<typeof record> => Boolean(record));
      return { candidates, total: nonNegativeNumber(meta.total) };
    },

    /** POST /v1/people/enrich with exactly one identifier and an optional reveal flag. Billed on the account. */
    async personEnrich(reference: PersonReference, key: string, signal: AbortSignal, revealEmail?: boolean) {
      const body: ObjectValue = {};
      if (reference.linkedinUrl) body.linkedin_url = reference.linkedinUrl;
      else if (reference.email) body.email = reference.email;
      else if (reference.personId) body.person_id = reference.personId;
      else throw new RuntimeFailure('invalid_arguments', 'A LinkedIn URL, email or person id is required to enrich a person.', 400);
      if (revealEmail !== undefined) body.reveal_email = revealEmail;
      const { data } = await call('people.enrich', new URL('/v1/people/enrich', BASE_URL), key, signal, body);
      return normalizePerson(data);
    },

    /** GET /v1/companies/search. Name and domain are repeatable array filters. */
    async companySearch(params: CompanySearchParams, key: string, signal: AbortSignal): Promise<{ candidates: CompanyRecord[]; total?: number }> {
      const url = new URL('/v1/companies/search', BASE_URL);
      for (const name of asArray(params.name)) url.searchParams.append('name[]', name);
      for (const domain of asArray(params.domain)) url.searchParams.append('domain[]', domain);
      if (params.hqCountry) url.searchParams.set('hqCountry', params.hqCountry);
      const limit = boundLimit(params.limit);
      url.searchParams.set('limit', String(limit)); // candidate rows + meta.total; `count=true` is a separate free rows-less total probe, never a page size
      const { data, meta } = await call('companies.search', url, key, signal);
      const candidates = (Array.isArray(data) ? data : []).map((row) => normalizeCompany(row)).filter((record): record is NonNullable<typeof record> => Boolean(record));
      return { candidates, total: nonNegativeNumber(meta.total) };
    },

    /** POST /v1/companies/enrich with a domain or a company LinkedIn URL. Billed on the account. */
    async companyEnrich(reference: CompanyReference, key: string, signal: AbortSignal) {
      const body: ObjectValue = {};
      if (reference.domain) body.domain = reference.domain;
      else if (reference.linkedinUrl) body.linkedin_url = reference.linkedinUrl;
      else throw new RuntimeFailure('invalid_arguments', 'A company domain or LinkedIn URL is required to enrich a company.', 400);
      const { data } = await call('companies.enrich', new URL('/v1/companies/enrich', BASE_URL), key, signal, body);
      return normalizeCompany(data);
    },
  };
}

export type LeadOceanClient = ReturnType<typeof createLeadOcean>;
