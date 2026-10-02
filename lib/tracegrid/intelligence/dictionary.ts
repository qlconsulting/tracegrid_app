import { COUNTRY_PMESII } from '../country-pmesii';
import { TRACEGRID_BASE_ID } from '../access-policy';
import { TOOL_MAP_TABLE } from '../tool-map';
import type { IntelligenceCountry, IntelligenceDictionary } from './dictionary-types';
import { publicToolRef } from './invert';

export type { IntelligenceCountry, IntelligenceDictionary };

const DAY = 24 * 60 * 60 * 1000;
let cached: { until: number; value: Promise<IntelligenceDictionary> } | undefined;

/** One shared dictionary per server process. Analyst mounts reuse it and do not each call Teable. */
export function intelligenceDictionary(): Promise<IntelligenceDictionary> {
  if (cached && Date.now() < cached.until) return cached.value;
  const value = compileDictionary();
  cached = { until: Date.now() + DAY, value };
  value.catch(() => { if (cached?.value === value) cached = undefined; });
  return value;
}

export function resetIntelligenceDictionaryForTests() {
  cached = undefined;
}

function catalogCountries(): IntelligenceCountry[] {
  const grouped = new Map<string, IntelligenceCountry>();
  for (const row of COUNTRY_PMESII) {
    const country = grouped.get(row.country) ?? { name: row.country, variables: [] };
    if (country.variables.length < 36) country.variables.push({ key: row.key, variable: row.variable, factor: row.factor, assessment: row.assessment.slice(0, 240) });
    grouped.set(row.country, country);
  }
  return [...grouped.values()];
}

async function compileDictionary(): Promise<IntelligenceDictionary> {
  const countries = catalogCountries();
  let tools: IntelligenceDictionary['tools'] = [];
  if (!process.env.NODE_TEST_CONTEXT && process.env.TEABLE_API_URL && process.env.TEABLE_APP_TOKEN) {
    try {
      const { sqlQuery } = await import('@/lib/teable');
      const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_ID", "Tool_Name" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" ORDER BY "__auto_number" LIMIT 500`);
      tools = rows.flatMap(row => {
        const toolId = String(row.Tool_ID ?? '');
        return toolId ? [{ toolId: publicToolRef(toolId), name: String(row.Tool_Name ?? '') }] : [];
      });
    } catch { tools = []; }
  }
  return { revision: 'pmesii-pt-baseline', fetchedAt: new Date().toISOString(), tools, countries };
}
