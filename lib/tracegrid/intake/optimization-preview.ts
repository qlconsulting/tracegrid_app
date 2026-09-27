import { sourceScopeGroups } from '../source-governance';
import type { Optimization } from './mission-optimize';
const sourceNames: Record<string, string> = Object.fromEntries(sourceScopeGroups.flatMap(group => group.items.map(([id,label]) => [id,label])));
const labelSources = (text: string) => text.replace(/\b[a-z]+(?:-[a-z]+)*\b/g, word => sourceNames[word] ?? word);

/** User-facing view of the actual formula output; execution details remain saved
 * in the original brief. Planned work never implies an agent has already run. */
export function optimizationPreview(optimization: Optimization) {
  const brief = optimization.brief;
  return {
    endstate: optimization.endstate,
    lanes: [...brief.matchAll(/(?:^|\. )Curate ([^:]+): search ([^.]+)\./g)].map(match => `${match[1]}: search ${labelSources(match[2])}.`),
    scope: labelSources(brief.match(/(?:Search only these public sources:|Search every public source category in scope:|No public source is selected)[^.]+\./)?.[0] ?? ''),
    context: brief.match(/Supporting context [^.]+\./)?.[0],
    gaps: brief.match(/At Check gaps and contradictions, ([^.]+)\./)?.[1],
  };
}
