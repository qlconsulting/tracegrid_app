import { completeSpecificationSchema, initialSpecification, type AgentSpecification } from './conductor/specification-contract';

type ForgeSections = Partial<Record<keyof AgentSpecification, Record<string, unknown>>>;

/** Copy the in-app Axiom Forge selections onto the saved mission specification. Mission Purpose stays the accepted mission. */
export function specificationFromForge(forgeState: ForgeSections, purpose: string): AgentSpecification {
  const base = initialSpecification(purpose);
  for (const section of Object.keys(base) as (keyof AgentSpecification)[]) {
    const source = forgeState[section];
    if (!source || typeof source !== 'object') continue;
    const target = base[section] as Record<string, unknown>;
    for (const key of Object.keys(target)) {
      if (section === 'mission' && key === 'purpose') continue;
      if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
      const value = source[key];
      if (Array.isArray(target[key])) target[key] = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length > 0) : [];
      else if (typeof target[key] === 'boolean') target[key] = value === true;
      else if (typeof value === 'string') target[key] = value;
    }
  }
  base.mission.purpose = purpose;
  const parsed = completeSpecificationSchema.safeParse(base);
  if (!parsed.success) {
    const message = parsed.error.issues.map(issue => issue.message).filter((item, index, list) => list.indexOf(item) === index).slice(0, 8).join(' ');
    throw new Error(message || 'Complete the required agent specification fields.');
  }
  return parsed.data;
}
