import { updateRecords } from '@/lib/teable';
import { countriesInReference } from './command-source-reference';
import { COUNTRY_PMESII, COUNTRY_PMESII_TABLE, readCountryPmesii, type CountryPmesii } from './country-pmesii';
import { WEG_REGISTRY_PATH, wegSystemsNamedIn, type WegSystem } from './weg-baseline';

const fields = {
  assessment: 'fld5whfbz8bswQZbF8e',
  previous: 'fldpkWQEU6X0e52Y7l4',
  reviewed: 'fldPaOAqc7PMymAhKh4',
  status: 'fldXHaV3ag3M2Bg3gfp',
  origin: 'fldPnUigtv3AX4sChz3',
} as const;

export type WegPmesiiCitation = { registry: typeof WEG_REGISTRY_PATH; key: string; page: number; publishedRange: string | null };

export type WegPmesiiPatch = {
  table: typeof COUNTRY_PMESII_TABLE;
  country: string;
  military: {
    key: string;
    variable: 'Military';
    factor: 'Capabilities';
    assessment: string;
    citation: { registry: typeof WEG_REGISTRY_PATH; key: string; page: number };
  };
  infrastructure: {
    key: string;
    variable: 'Infrastructure';
    factor: 'Structures';
    note: string;
    citations: WegPmesiiCitation[];
  };
};

function firingRange(system: WegSystem): string | null {
  return system.publishedRanges.find(range => range.kind === 'max' || range.kind === 'highExplosive')?.text ?? null;
}

function citedClause(system: WegSystem): string {
  const parts = [system.designation];
  if (system.category) parts.push(`category ${system.category}`);
  if (system.signatures.mainArmament) parts.push(`main armament ${system.signatures.mainArmament}`);
  if (system.signatures.roadRange) parts.push(`road range ${system.signatures.roadRange}`);
  const listed = system.recipients.length ? ` 1981-86 receipt names include ${system.recipients.slice(0, 8).join(', ')}` : '';
  return `${parts.join(', ')}${listed} (${WEG_REGISTRY_PATH} ${system.key} p.${system.page})`;
}

/**
 * Builds the Military and Infrastructure patch for one covered country when the intake names a system that is in the
 * WEG index. Specifications come only from that record. No patch is built when the country or the system is absent.
 */
export function wegPmesiiPatch(text: string, rows: readonly CountryPmesii[] = COUNTRY_PMESII): WegPmesiiPatch | null {
  const named = countriesInReference(text);
  if (named.length !== 1) return null;
  const country = named[0];
  const systems = wegSystemsNamedIn(text).slice(0, 4);
  if (!systems.length) return null;
  const military = rows.find(row => row.country === country && row.variable === 'Military' && row.factor === 'Capabilities');
  if (!military) return null;
  const infrastructure = rows.find(row => row.country === country && row.variable === 'Infrastructure' && row.factor === 'Structures');
  const assessment = `WEG baseline, not an order of battle: ${systems.map(citedClause).join('; ')}.`.slice(0, 700);
  const primary = systems[0];
  if (!assessment.includes(WEG_REGISTRY_PATH) || !assessment.includes(primary.key) || !assessment.includes(`p.${primary.page}`)) return null;
  const citations = systems.map(system => ({ registry: WEG_REGISTRY_PATH, key: system.key, page: system.page, publishedRange: firingRange(system) }));
  const stated = citations.filter(item => item.publishedRange);
  const note = stated.length
    ? `Published ranges cited from ${WEG_REGISTRY_PATH}: ${stated.map(item => `${item.key} p.${item.page} ${item.publishedRange}`).join('; ')}. The index does not locate ports or transit grids, so no threat distance is calculated.`
    : `No firing radius is stated for ${systems.map(system => `${system.key} p.${system.page}`).join(', ')} in ${WEG_REGISTRY_PATH}. A road range, where the index states one, is mobility rather than a threat distance. No threat distance is calculated.`;
  return {
    table: COUNTRY_PMESII_TABLE,
    country,
    military: {
      key: military.key,
      variable: 'Military',
      factor: 'Capabilities',
      assessment,
      citation: { registry: WEG_REGISTRY_PATH, key: primary.key, page: primary.page },
    },
    infrastructure: {
      key: infrastructure?.key ?? `${country}:Infrastructure:Structures`,
      variable: 'Infrastructure',
      factor: 'Structures',
      note,
      citations,
    },
  };
}

/** Cross-check of systems named in the intake against the country's Military cell. Returns citations only. */
export function wegMilitaryCrosswalk(text: string, rows: readonly CountryPmesii[] = COUNTRY_PMESII): { country: string; cell: string; systems: { key: string; page: number; designation: string; inReceiptTable: boolean }[] } | null {
  const patch = wegPmesiiPatch(text, rows);
  if (!patch) return null;
  const country = patch.country;
  return {
    country,
    cell: patch.military.key,
    systems: wegSystemsNamedIn(text).slice(0, 4).map(system => ({
      key: system.key, page: system.page, designation: system.designation, inReceiptTable: system.recipients.includes(country),
    })),
  };
}

/** Writes the Military Capabilities assessment when a cited patch exists. Tests never touch the live table. */
export async function applyWegPmesiiPatch(text: string, now = new Date()): Promise<{ updated: number; country: string }> {
  if (process.env.NODE_TEST_CONTEXT) return { updated: 0, country: '' };
  const saved = await readCountryPmesii();
  const patch = wegPmesiiPatch(text, saved);
  if (!patch) return { updated: 0, country: '' };
  const row = saved.find(item => item.key === patch.military.key && item.id);
  if (!row?.id) return { updated: 0, country: patch.country };
  const current = row.assessment.trim();
  await updateRecords(COUNTRY_PMESII_TABLE, [{
    id: row.id,
    fields: {
      [fields.assessment]: patch.military.assessment,
      [fields.previous]: current && current !== patch.military.assessment ? current.slice(0, 700) : row.previous,
      [fields.reviewed]: `${now.toISOString()} current`,
      [fields.status]: 'current',
      [fields.origin]: 'mission',
    },
  }]);
  return { updated: 1, country: patch.country };
}
