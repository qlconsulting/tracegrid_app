import 'server-only';
import { pmesiiForMission, readCountryPmesii, type CountryPmesii } from './country-pmesii';
import { cachedReferenceRead } from './reference-cache';

const savedPmesii = cachedReferenceRead(readCountryPmesii);

const phases = new Set(['plan', 'plan-review', 'arguments', 'validate', 'consolidate', 'analyze', 'report']);

const use = 'Supplemental PMESII reference for the named country. Each guideline governs what belongs in that cell. An assessment is not evidence. A stale cell needs a fresh source check. When validated evidence is newer and shows the assessment is outdated or wrong, the conductor keeps the prior statement and records the newer sourced statement.';

export type MissionPmesii = Pick<CountryPmesii, 'country' | 'command' | 'variable' | 'factor' | 'guideline' | 'assessment' | 'previous' | 'sourceUrl' | 'asOf' | 'status'> & { use: string };

export async function missionCountryPmesii(scope: { phase: string; missionText: string; objective?: string; task: string }, readRows: typeof readCountryPmesii = savedPmesii): Promise<{ countryPmesii?: MissionPmesii[]; countryPmesiiStatus?: 'available' | 'catalog' }> {
  if (!phases.has(scope.phase)) return {};
  const text = `${scope.missionText}\n${scope.objective ?? ''}\n${scope.task}`;
  const wanted = pmesiiForMission(text);
  if (!wanted.length) return {};
  const present = (rows: CountryPmesii[], status: 'available' | 'catalog') => ({
    countryPmesiiStatus: status,
    countryPmesii: rows.map(row => ({
      country: row.country, command: row.command, variable: row.variable, factor: row.factor, guideline: row.guideline,
      assessment: row.assessment, previous: row.status === 'corrected' || row.status === 'stale' ? row.previous : '', sourceUrl: row.sourceUrl, asOf: row.asOf, status: row.status, use,
    })),
  });
  try {
    const saved = await readRows();
    const byKey = new Map(saved.map(row => [row.key, row]));
    return present(wanted.map(item => byKey.get(item.key) ?? item), 'available');
  } catch {
    return present(wanted, 'catalog');
  }
}
