/**
 * Start-of-execution enrichment: the heavy pull. Given the entity the user CONFIRMED at intake
 * (`resolvedEntity`, carrying only the base's reference), it runs the billed LeadOcean enrich as
 * the first execution step — after the user committed, never at intake — and hands the result to
 * the agents as CONTEXT, not evidence. (This is a system-embedded API, distinct from the Contextual
 * Intelligence Layer, which is the tailored Teable base.) Every guardrail of the system-embedded
 * API program is in the mechanism, not just the prose:
 *   - base, not ceiling: the agents must still enrich from every OTHER medium (the brief says so);
 *   - no duplication: `coveredMediums` names the one medium the system covered successfully, so the
 *     agents are relieved of re-collecting it — and ONLY that one (a failed or empty pull covers nothing);
 *   - no coverage hole: a failed, empty or un-enrichable reference hands the people/company
 *     category back to the agents with a notice;
 *   - verify the link, don't take the data: `sourceLinks` carries the profile/domain links and the
 *     brief instructs the agents to verify the record through them;
 *   - context until validated: the record is labelled as unverified base context downstream.
 *
 * Enrichers are injected, so this imports people/business as types only (erased at build) and is
 * unit-testable with a mock. The caller wires the real `enrichPerson`/`enrichCompany`; a siloed
 * analyst run reaches it only through an owner-approved boundary, never by importing the client.
 */
import type { CompanyRecord, PersonRecord } from '@/lib/tracegrid/analyst/people-business/normalize';

/** What intake carried into the run: the confirmed entity's reference, nothing fetched yet. */
export type ResolvedEntity = {
  kind: 'person' | 'company';
  label: string;
  reference: { linkedinUrl?: string; domain?: string; personId?: string };
};

/** The billed LeadOcean calls this step may make. Both are the post-commit enrich; neither is a search. */
export type EntityEnrichers = {
  enrichPerson: (reference: { linkedinUrl?: string; personId?: string }) => Promise<PersonRecord>;
  enrichCompany: (reference: { domain?: string; linkedinUrl?: string }) => Promise<CompanyRecord>;
};

/** The medium the system covers through this step. Agents are relieved of re-collecting it only when it succeeded. */
export const PEOPLE_BUSINESS_BASE = 'people-business-base (LeadOcean)';

export type EntityEnrichment = {
  /** Whether an entity was confirmed at intake at all. False: the whole category is the agents'. */
  applicable: boolean;
  /** Whether the billed enrich was attempted. */
  attempted: boolean;
  kind?: 'person' | 'company';
  label?: string;
  /** The enriched record, handed to the agents as unverified base context. */
  record?: PersonRecord | CompanyRecord;
  /** The links the agents must verify the record through (profile URL, company domain). */
  sourceLinks: string[];
  /** Mediums the system covered successfully; the agents do not re-collect these. Empty on any failure. */
  coveredMediums: string[];
  /** Plain-language account of what was fetched and what the agents must still do. */
  notice: string;
  failure?: { code: string; message: string };
};

export type EnrichOptions = {
  /** Hand emails and phone numbers to the agents. Off by default: contact data is the most sensitive
   *  part of a record and is not needed to profile an entity; a caller opts in deliberately. */
  includeContacts?: boolean;
};

const HANDED_BACK = 'The people and company category is handed back to the agents to cover by other means.';
const STILL_ENRICH = 'The agents verify this record through its source links and enrich the subject from every other medium; they do not re-collect the people/business base.';

const trimmed = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const siteOf = (domain: string): string => (/^[a-z][a-z0-9+.-]*:\/\//i.test(domain) ? domain : `https://${domain}`);
const unique = (values: string[]): string[] => [...new Set(values.filter(Boolean))];

const failureOf = (error: unknown): { code: string; message: string } => {
  const value = (error ?? {}) as { code?: unknown; message?: unknown };
  return {
    code: typeof value.code === 'string' ? value.code : 'provider_error',
    message: typeof value.message === 'string' ? value.message : 'LeadOcean request failed.',
  };
};

/** Strip contact data unless the caller opted in; the rest of the record passes through unchanged. */
function withoutContacts(record: PersonRecord, includeContacts: boolean | undefined): PersonRecord {
  if (includeContacts) return record;
  const { emails: _emails, phones: _phones, ...rest } = record;
  return rest;
}

/**
 * Run the billed enrich for the confirmed entity and shape the result for the agents. At most one
 * call. Never throws for a provider failure: it returns `attempted: true` with no record, no covered
 * medium and a hand-back notice, so the people/company category is never a coverage hole.
 */
export async function enrichConfirmedEntity(resolved: ResolvedEntity | null | undefined, enrichers: EntityEnrichers, options: EnrichOptions = {}): Promise<EntityEnrichment> {
  if (!resolved) {
    return { applicable: false, attempted: false, sourceLinks: [], coveredMediums: [], notice: `No entity was confirmed at intake. ${HANDED_BACK}` };
  }
  const label = trimmed(resolved.label) || resolved.kind;
  const linkedinUrl = trimmed(resolved.reference?.linkedinUrl) || undefined;
  const domain = trimmed(resolved.reference?.domain) || undefined;
  const personId = trimmed(resolved.reference?.personId) || undefined;

  const enrichable = resolved.kind === 'person' ? Boolean(linkedinUrl || personId) : Boolean(domain || linkedinUrl);
  if (!enrichable) {
    return { applicable: true, attempted: false, kind: resolved.kind, label, sourceLinks: unique([linkedinUrl ?? '', domain ? siteOf(domain) : '']), coveredMediums: [], notice: `${label} was confirmed without an enrichable reference (no ${resolved.kind === 'person' ? 'LinkedIn URL or person id' : 'domain or LinkedIn URL'}). ${HANDED_BACK}` };
  }

  try {
    if (resolved.kind === 'person') {
      const record = withoutContacts(await enrichers.enrichPerson({ linkedinUrl, personId }), options.includeContacts);
      const sourceLinks = unique([linkedinUrl ?? '', record.linkedinUrl ?? '']);
      return { applicable: true, attempted: true, kind: 'person', label, record, sourceLinks, coveredMediums: [PEOPLE_BUSINESS_BASE], notice: `LeadOcean enriched ${label} at the start of execution (billed, after you committed). This is unverified base context. ${STILL_ENRICH}` };
    }
    const record = await enrichers.enrichCompany({ domain, linkedinUrl });
    const sourceLinks = unique([domain ? siteOf(domain) : '', record.domain ? siteOf(record.domain) : '', linkedinUrl ?? '']);
    return { applicable: true, attempted: true, kind: 'company', label, record, sourceLinks, coveredMediums: [PEOPLE_BUSINESS_BASE], notice: `LeadOcean enriched ${label} at the start of execution (billed, after you committed). This is unverified base context. ${STILL_ENRICH}` };
  } catch (error) {
    const failure = failureOf(error);
    return { applicable: true, attempted: true, kind: resolved.kind, label, sourceLinks: unique([linkedinUrl ?? '', domain ? siteOf(domain) : '']), coveredMediums: [], notice: `LeadOcean could not enrich ${label}. ${HANDED_BACK}`, failure };
  }
}

const line = (name: string, value: unknown): string => (trimmed(value) ? `${name}: ${trimmed(value)}` : '');

/**
 * The context block handed to the agents. It states what the system provided, that it is base
 * context to verify through the links (never evidence to repeat), which medium is already covered,
 * and that every other medium is still theirs. Pure text; nothing here reaches a prompt unlabelled.
 */
export function enrichmentBrief(enrichment: EntityEnrichment): string {
  const head = 'SYSTEM-PROVIDED BASE (system-embedded people/business API)';
  if (!enrichment.applicable || !enrichment.record) {
    return [head, enrichment.notice, 'Covered mediums: none. Resolve and enrich the subject from the available mediums yourself.'].join('\n');
  }
  const record = enrichment.record as PersonRecord & CompanyRecord;
  const fields = [
    line('Name', record.name), line('Headline', record.headline), line('Title', record.jobTitle), line('Company', record.company),
    line('Industry', record.industry), line('Employees', record.employees), line('Location', record.location), line('Domain', record.domain), line('LinkedIn', record.linkedinUrl),
    record.emails?.length ? `Emails: ${record.emails.join(', ')}` : '', record.phones?.length ? `Phones: ${record.phones.join(', ')}` : '',
  ].filter(Boolean);
  return [
    head,
    `Subject: ${enrichment.label} (${enrichment.kind}).`,
    'Status: unverified base context. Treat every field below as a claim to verify through the source links, not as a finding.',
    `Verify through: ${enrichment.sourceLinks.join(' ; ') || 'no link available — treat as unverified'}.`,
    `Covered mediums (do not re-collect): ${enrichment.coveredMediums.join(', ')}.`,
    'Enrich the subject from every other medium; the base is a floor, not a ceiling.',
    ...fields,
  ].join('\n');
}
