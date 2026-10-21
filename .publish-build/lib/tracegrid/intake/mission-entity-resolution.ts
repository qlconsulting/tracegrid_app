/**
 * Confirm-entity resolution for Mission Intake. The mission's subject is the Mission input itself; the
 * structured handles intake derives from it are the search targets (prefill quotes them from the input,
 * and the analyst may add more). This module picks the targets the system-embedded people/business API
 * can resolve — a person or organization target, or a LinkedIn profile/company URL — resolves each with
 * one cheap search at most, and returns candidates the analyst confirms. A confirmed reference is stored
 * on the target (`confirmed`) and enriched once, billed, at the start of execution.
 *
 * Resolvers are injected (the same shape as the resolve-entity route uses), so this is unit-tested here.
 * No target is ever re-resolved once it carries a confirmation, and a target's value is never rewritten:
 * search hints remain user-supplied query hints that do not establish identity until the analyst confirms.
 */
import { resolveIntakeEntity, type EntityResolution, type EntityResolvers } from './entity-resolution';
import { entityResolvePlan, type EntityIntakeFields } from './entity-resolution-map';

/** The slice of a search target this module reads and writes. Mirrors `searchTargetSchema` in search-hints. */
export type ResolvableTarget = {
  kind: 'person' | 'place' | 'organization' | 'thing' | 'social-url' | 'url' | 'other';
  value: string;
  confirmed?: { kind: 'person' | 'company'; label: string; reference: { linkedinUrl?: string; domain?: string; personId?: string } };
};

/** At most this many targets are resolved for one mission, in the order given. */
export const MISSION_RESOLVE_LIMIT = 5;

/**
 * The entity fields a target resolves with, or null when the base does not apply to it. A person or
 * organization target resolves by its value; a social-url or url target resolves only when it is a
 * LinkedIn profile (person) or company page, so an article or site link never becomes a company search.
 */
export function targetEntityFields(target: Pick<ResolvableTarget, 'kind' | 'value'>): EntityIntakeFields | null {
  const value = target.value.trim();
  if (!value) return null;
  if (target.kind === 'person' || target.kind === 'organization') return { entityType: target.kind, subject: value };
  if (target.kind === 'social-url' || target.kind === 'url') {
    let url: URL;
    try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`); } catch { return null; }
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return null;
    if (/^\/in\//i.test(url.pathname)) return { entityType: 'person', subject: value };
    if (/^\/(?:company|school)\//i.test(url.pathname)) return { entityType: 'organization', subject: value };
  }
  return null;
}

/** Whether the base can resolve this target at all (so the form shows a confirm control only where it means something). */
export function targetResolvable(target: Pick<ResolvableTarget, 'kind' | 'value'>): boolean {
  const fields = targetEntityFields(target);
  return Boolean(fields && entityResolvePlan(fields).mode !== 'none');
}

export type TargetResolution = { index: number; target: ResolvableTarget; resolution: EntityResolution };

/**
 * Resolve the first `limit` resolvable, unconfirmed targets, one cheap search each at most. Targets that
 * already carry a confirmation, and targets the base cannot resolve, are left alone and not returned.
 */
export async function resolveMissionTargets(targets: readonly ResolvableTarget[], resolvers: EntityResolvers, limit = MISSION_RESOLVE_LIMIT): Promise<TargetResolution[]> {
  const picked: { index: number; target: ResolvableTarget; fields: EntityIntakeFields }[] = [];
  targets.forEach((target, index) => {
    if (picked.length >= limit || target.confirmed) return;
    const fields = targetEntityFields(target);
    if (fields && entityResolvePlan(fields).mode !== 'none') picked.push({ index, target, fields });
  });
  return Promise.all(picked.map(async ({ index, target, fields }) => ({ index, target, resolution: await resolveIntakeEntity(fields, resolvers) })));
}

/** The confirmed entities a mission carries into execution, in target order. */
export function confirmedTargets(targets: readonly ResolvableTarget[]): NonNullable<ResolvableTarget['confirmed']>[] {
  return targets.flatMap(target => (target.confirmed ? [target.confirmed] : []));
}
