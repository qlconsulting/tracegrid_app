/**
 * Confirm-entity resolution: the orchestration step. Given an intake's entity fields, it runs the
 * cheapest LeadOcean path (from `entityResolvePlan`) and returns candidates for the user to
 * confirm BEFORE any billed call. It never runs the billed enrich — that is the heavy pull at
 * start-of-execution, after the user commits (guardrail: no billed call fires silently at intake).
 *
 * The LeadOcean resolvers are injected, so this module imports people/business only as types
 * (erased at build) and is unit-testable on its own with a mock. The caller (a non-siloed intake
 * route) wires the real `resolveCompany`/`resolvePerson` with the configured key; an analyst tool
 * reaches this only across a route boundary, never by import, so the analyst silo is preserved.
 */
import { entityResolvePlan, type EntityIntakeFields, type ResolveReference } from './entity-resolution-map';
import type { CompanyResolution, PersonResolution } from '@/lib/tracegrid/analyst/people-business/contract';

/** A candidate the user can confirm. `reference` is what the billed enrich will use at execution. */
export type ResolvedEntityCandidate = {
  kind: 'person' | 'company';
  label: string;
  detail?: string;
  reference: ResolveReference & { personId?: string };
};

export type EntityResolution = {
  /** Whether LeadOcean covers this entity at all. False hands the whole category to the agents. */
  applicable: boolean;
  /** Whether a search call was made. False for a reference (free) or a non-applicable entity. */
  searched: boolean;
  candidates: ResolvedEntityCandidate[];
  source?: 'leadocean';
  notice: string;
  /** A provider failure, if the search could not complete, so the caller hands the category to the agents. */
  failure?: { code: string; message: string };
};

/** The LeadOcean calls this orchestration may make at intake. Both are the cheap, search-only path. */
export type EntityResolvers = {
  resolveCompany: (query: { name?: string; domain?: string }) => Promise<CompanyResolution>;
  resolvePerson?: (query: { name: string; linkedinUrl?: string }) => Promise<PersonResolution>;
};

const companyDetail = (record: { industry?: string; location?: string; employees?: string }): string | undefined =>
  [record.industry, record.location, record.employees ? `${record.employees} employees` : ''].filter(Boolean).join(' · ') || undefined;

const failureOf = (error: unknown): { code: string; message: string } => {
  const value = (error ?? {}) as { code?: unknown; message?: unknown };
  return {
    code: typeof value.code === 'string' ? value.code : 'provider_error',
    message: typeof value.message === 'string' ? value.message : 'LeadOcean request failed.',
  };
};

/**
 * Resolve the primary entity at intake and return candidates to confirm. Pure control flow around
 * the injected resolver: it chooses the plan, makes at most one cheap search, and on any provider
 * failure or empty result returns `applicable: true` with no candidates and a hand-back notice, so
 * the people/business category is never a coverage hole.
 */
export async function resolveIntakeEntity(intake: EntityIntakeFields, resolvers: EntityResolvers): Promise<EntityResolution> {
  const plan = entityResolvePlan(intake);

  if (plan.mode === 'none') {
    return { applicable: false, searched: false, candidates: [], notice: plan.reason };
  }

  if (plan.mode === 'reference') {
    const candidate: ResolvedEntityCandidate = { kind: plan.kind, label: plan.label, reference: plan.reference };
    return {
      applicable: true,
      searched: false,
      candidates: [candidate],
      source: 'leadocean',
      notice: `One ${plan.kind} reference identified from the LinkedIn URL. Confirm to enrich it at the start of execution; the agents enrich from every other medium.`,
    };
  }

  try {
    const resolution = await resolvers.resolveCompany(plan.query);
    const candidates: ResolvedEntityCandidate[] = resolution.candidates.map((record) => ({
      kind: 'company',
      label: record.name,
      detail: companyDetail(record),
      reference: record.domain ? { domain: record.domain } : {},
    }));
    return { applicable: true, searched: true, candidates, source: 'leadocean', notice: resolution.notice };
  } catch (error) {
    const failure = failureOf(error);
    return {
      applicable: true,
      searched: true,
      candidates: [],
      notice: 'LeadOcean could not resolve this organization, so the people and company category is handed back to the agents to cover by other means.',
      failure,
    };
  }
}
