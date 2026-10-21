import 'server-only';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import {
  companyResolveSchema,
  personResolveSchema,
  type CompanyResolution,
  type CompanyResolveInput,
  type CompanyRecord,
  type PersonResolution,
  type PersonResolveInput,
  type PersonRecord,
} from './contract';
import { createLeadOcean, type CompanyReference, type LeadOceanClient, type PersonReference } from './provider';

const MISSING_KEY = 'An administrator must add LEADOCEAN_API_KEY.';
const SEARCH_ONLY = 'Intake resolution is search-only; the billed enrich runs only after you commit.';
/** When LeadOcean finds or returns nothing, the people/company category is the agents' to cover. */
const HANDED_BACK = 'The people and company category is handed back to the agents.';

function requireKey(key: string | undefined): string {
  const trimmed = key?.trim();
  if (!trimmed) throw new RuntimeFailure('not_configured', MISSING_KEY, 503);
  return trimmed;
}

/**
 * The cheap, search-only person resolution run at intake. Parses the request, requires the
 * configured key, and returns the LeadOcean candidates with a plain-language notice. Any
 * provider failure surfaces as a RuntimeFailure so the caller can fall back to the agent path.
 */
export async function resolvePerson(input: PersonResolveInput, key = process.env.LEADOCEAN_API_KEY, client: LeadOceanClient = createLeadOcean()): Promise<PersonResolution> {
  const request = personResolveSchema.parse(input);
  const trimmedKey = requireKey(key);
  const { candidates, total } = await client.peopleSearch(
    { title: request.title, companyName: request.company, country: request.country, limit: request.limit },
    trimmedKey,
    AbortSignal.timeout(20_000),
  );
  const shown = candidates.slice(0, request.limit);
  const notice = shown.length
    ? `${shown.length} LeadOcean candidate${shown.length === 1 ? '' : 's'} for ${request.name}. ${SEARCH_ONLY}`
    : `No LeadOcean candidate for ${request.name}. ${HANDED_BACK}`;
  return { candidates: shown, total, source: 'leadocean', notice };
}

/** The billed person enrich, run after the user commits. Requires exactly one identifier. */
export async function enrichPerson(reference: PersonReference & { revealEmail?: boolean }, key = process.env.LEADOCEAN_API_KEY, client: LeadOceanClient = createLeadOcean()): Promise<PersonRecord> {
  const trimmedKey = requireKey(key);
  if (!reference.linkedinUrl?.trim() && !reference.email?.trim() && !reference.personId?.trim())
    throw new RuntimeFailure('invalid_arguments', 'Provide a LinkedIn URL, email or person id to enrich a person.', 400);
  const record = await client.personEnrich(
    { linkedinUrl: reference.linkedinUrl, email: reference.email, personId: reference.personId },
    trimmedKey,
    AbortSignal.timeout(30_000),
    reference.revealEmail,
  );
  if (!record) throw new RuntimeFailure('provider_error', `LeadOcean returned no usable person record. ${HANDED_BACK}`, 502);
  return record;
}

/** The cheap, search-only company resolution run at intake. */
export async function resolveCompany(input: CompanyResolveInput, key = process.env.LEADOCEAN_API_KEY, client: LeadOceanClient = createLeadOcean()): Promise<CompanyResolution> {
  const request = companyResolveSchema.parse(input);
  const trimmedKey = requireKey(key);
  const { candidates, total } = await client.companySearch(
    { name: request.name ? [request.name] : undefined, domain: request.domain ? [request.domain] : undefined, hqCountry: request.country, limit: request.limit },
    trimmedKey,
    AbortSignal.timeout(20_000),
  );
  const shown = candidates.slice(0, request.limit);
  const label = request.name || request.domain || 'the company';
  const notice = shown.length
    ? `${shown.length} LeadOcean candidate${shown.length === 1 ? '' : 's'} for ${label}. ${SEARCH_ONLY}`
    : `No LeadOcean candidate for ${label}. ${HANDED_BACK}`;
  return { candidates: shown, total, source: 'leadocean', notice };
}

/** The billed company enrich, run after the user commits. Requires a domain or a LinkedIn URL. */
export async function enrichCompany(reference: CompanyReference, key = process.env.LEADOCEAN_API_KEY, client: LeadOceanClient = createLeadOcean()): Promise<CompanyRecord> {
  const trimmedKey = requireKey(key);
  if (!reference.domain?.trim() && !reference.linkedinUrl?.trim())
    throw new RuntimeFailure('invalid_arguments', 'Provide a company domain or LinkedIn URL to enrich a company.', 400);
  const record = await client.companyEnrich({ domain: reference.domain, linkedinUrl: reference.linkedinUrl }, trimmedKey, AbortSignal.timeout(30_000));
  if (!record) throw new RuntimeFailure('provider_error', `LeadOcean returned no usable company record. ${HANDED_BACK}`, 502);
  return record;
}
