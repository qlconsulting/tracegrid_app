/**
 * The live boundary for start-of-execution enrichment: the only module that joins the pure
 * orchestration (`entity-enrichment.ts`) to the encoded LeadOcean client and its key. A siloed
 * analyst run imports THIS module (owner-approved carve-out, 2026-10-16), never the client, so the
 * credential and the billed calls stay in one place that can be reasoned about and locked.
 */
import 'server-only';
import { enrichCompany, enrichPerson } from '@/lib/tracegrid/analyst/people-business/service';
import { enrichConfirmedEntity, type EnrichOptions, type EntityEnrichers, type EntityEnrichment, type ResolvedEntity } from './entity-enrichment';

/** The real enrichers, bound to the configured key. Each is a billed, post-commit call. */
export const liveEntityEnrichers = (): EntityEnrichers => ({
  enrichPerson: reference => enrichPerson({ linkedinUrl: reference.linkedinUrl, personId: reference.personId }),
  enrichCompany: reference => enrichCompany({ domain: reference.domain, linkedinUrl: reference.linkedinUrl }),
});

/** Run the start-of-execution enrichment for a run's confirmed entity. Never throws for a provider failure. */
export const enrichAtExecutionStart = (resolved: ResolvedEntity | null | undefined, options: EnrichOptions = {}): Promise<EntityEnrichment> =>
  enrichConfirmedEntity(resolved, liveEntityEnrichers(), options);
