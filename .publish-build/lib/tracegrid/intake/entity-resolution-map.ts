/**
 * Confirm-entity resolution: the plan step. Maps an intake's entity fields (an Entity Search
 * run, a Mission Intake primary entity, or an Information Domain subject) onto the cheapest
 * LeadOcean path that can resolve it, so the system can surface candidates for the user to
 * confirm before any billed call. PURE and import-free (no project, runtime or library
 * imports) so it runs under `node --experimental-strip-types` and the mapping is unit-tested
 * on its own. The encoded people/business API is the base; everything this hands back carries
 * a reason so the agents own what LeadOcean cannot.
 *
 * Two facts from the LeadOcean contract shape the mapping:
 *   - People search has NO free-text name filter (it is driven by company/title/country), so a
 *     bare person name cannot be resolved by search. A person resolves only from a LinkedIn
 *     profile URL; without one the person is the agents' to resolve.
 *   - Company search DOES filter by name and domain, so an organization resolves by name,
 *     domain, or a LinkedIn company URL.
 */

/** The intake fields the plan reads. Tolerant: `entityType` is compared case-insensitively and
 *  anything outside person/organization hands the entity to the agents. */
export type EntityIntakeFields = {
  entityType: string;
  subject: string;
  disambiguators?: string;
  /** Free text or a list of seeds (handles, domains, aliases): both are split into tokens. */
  knownIdentifiers?: string | string[];
  locationContext?: string;
};

/** A precise identifier the billed enrich will use at start-of-execution (never called at intake). */
export type ResolveReference = { linkedinUrl?: string; domain?: string };

/**
 * How to resolve this entity cheaply at intake:
 *   - `none`      LeadOcean does not apply; the agents resolve it. `reason` says why.
 *   - `reference` a precise identifier was given (a LinkedIn URL); one candidate, no search call.
 *   - `company-search` a cheap company search by name or domain surfaces candidates to confirm.
 */
export type EntityResolvePlan =
  | { mode: 'none'; reason: string }
  | { mode: 'reference'; kind: 'person' | 'company'; label: string; reference: ResolveReference }
  | { mode: 'company-search'; query: { name?: string; domain?: string } };

const clean = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** knownIdentifiers is free text or a list: split each on commas, semicolons and whitespace into non-empty tokens. */
const tokensOf = (value: string | string[] | undefined): string[] =>
  (Array.isArray(value) ? value : [clean(value)])
    .flatMap((part) => clean(part).split(/[\s,;]+/))
    .map((token) => token.trim())
    .filter(Boolean);

/** A value as a parseable URL: a bare domain or url gets an https scheme; a name with spaces stays unparseable. */
const asUrl = (value: string): URL | undefined => {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return undefined;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return undefined;
  }
};

const host = (url: URL | undefined): string => (url ? url.hostname.replace(/^www\./, '').toLowerCase() : '');
const isLinkedIn = (h: string): boolean => h === 'linkedin.com' || h.endsWith('.linkedin.com');
const isLinkedInPerson = (url: URL | undefined): boolean => Boolean(url && isLinkedIn(host(url)) && /^\/in\//i.test(url.pathname));
const isLinkedInCompany = (url: URL | undefined): boolean => Boolean(url && isLinkedIn(host(url)) && /^\/(?:company|school)\//i.test(url.pathname));

/** The first value that is a real company domain: a dotted host that is not LinkedIn (LinkedIn is not a company's own domain). */
const firstCompanyDomain = (values: string[]): string | undefined => {
  for (const value of values) {
    const h = host(asUrl(value));
    if (h && h.includes('.') && !isLinkedIn(h)) return h;
  }
  return undefined;
};

/** The first value that is a LinkedIn URL of the given kind, returned in canonical href form. */
const firstLinkedIn = (values: string[], kind: 'person' | 'company'): string | undefined => {
  for (const value of values) {
    const url = asUrl(value);
    if (kind === 'person' ? isLinkedInPerson(url) : isLinkedInCompany(url)) return url!.href;
  }
  return undefined;
};

/**
 * Map intake fields onto the cheapest LeadOcean resolution path. Never calls anything — it only
 * decides what the orchestration should do, so it is safe to run on the form as the user types.
 */
export function entityResolvePlan(intake: EntityIntakeFields): EntityResolvePlan {
  const type = clean(intake.entityType).toLowerCase();
  const subject = clean(intake.subject);
  const candidates = [subject, ...tokensOf(intake.knownIdentifiers)];

  if (type === 'person') {
    const linkedinUrl = firstLinkedIn(candidates, 'person');
    if (linkedinUrl) return { mode: 'reference', kind: 'person', label: subject || linkedinUrl, reference: { linkedinUrl } };
    return { mode: 'none', reason: 'LeadOcean resolves a person only from a LinkedIn profile URL; the agents will resolve this person from other mediums.' };
  }

  if (type === 'organization') {
    const domain = firstCompanyDomain(candidates);
    if (domain) return { mode: 'company-search', query: { domain } };
    const linkedinUrl = firstLinkedIn(candidates, 'company');
    if (linkedinUrl) return { mode: 'reference', kind: 'company', label: subject || linkedinUrl, reference: { linkedinUrl } };
    if (subject) return { mode: 'company-search', query: { name: subject } };
    return { mode: 'none', reason: 'No company name, domain or LinkedIn URL to resolve; the agents will resolve this organization from other mediums.' };
  }

  return { mode: 'none', reason: `LeadOcean covers people and companies; a ${type || 'subject'} is the agents' to resolve from other mediums.` };
}
