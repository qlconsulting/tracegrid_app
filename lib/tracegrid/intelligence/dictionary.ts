import { COUNTRY_PMESII } from '../country-pmesii';
import { TRACEGRID_BASE_ID } from '../access-policy';
import { TOOL_MAP_TABLE } from '../tool-map';
import { DOCTRINAL_DIRECTORY_TABLE } from './doctrinal-directory';
import type { IntelligenceCountry, IntelligenceDictionary, IntelligenceDoctrine } from './dictionary-types';
import { publicToolRef } from './invert';
import { TRACEGRID_ORGANIZATION_ID, TRACEGRID_TENANT_ID } from './tenant';

export type { IntelligenceCountry, IntelligenceDictionary };

const DAY = 24 * 60 * 60 * 1000;
const cached = new Map<string, { until: number; value: Promise<IntelligenceDictionary> }>();

/** One shared dictionary per tenant and server process. Analyst mounts reuse it and do not each call Teable. */
export function intelligenceDictionary(tenantId = TRACEGRID_TENANT_ID): Promise<IntelligenceDictionary> {
  const hit = cached.get(tenantId);
  if (hit && Date.now() < hit.until) return hit.value;
  const value = compileDictionary(tenantId);
  cached.set(tenantId, { until: Date.now() + DAY, value });
  value.catch(() => { if (cached.get(tenantId)?.value === value) cached.delete(tenantId); });
  return value;
}

export function resetIntelligenceDictionaryForTests() {
  cached.clear();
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

async function compileDictionary(tenantId: string): Promise<IntelligenceDictionary> {
  const countries = catalogCountries();
  let tools: IntelligenceDictionary['tools'] = [];
  let doctrine: IntelligenceDoctrine[] = [];
  if (!process.env.NODE_TEST_CONTEXT && process.env.TEABLE_API_URL && process.env.TEABLE_APP_TOKEN) {
    try {
      const { sqlQuery } = await import('@/lib/teable');
      const { rows } = await sqlQuery(TRACEGRID_BASE_ID, `SELECT "Tool_ID", "Tool_Name" FROM "${TRACEGRID_BASE_ID}"."${TOOL_MAP_TABLE}" ORDER BY "__auto_number" LIMIT 500`);
      tools = rows.flatMap(row => {
        const toolId = String(row.Tool_ID ?? '');
        return toolId ? [{ toolId: publicToolRef(toolId), name: String(row.Tool_Name ?? '') }] : [];
      });
    } catch { tools = []; }
    doctrine = await loadDoctrinalDirectory();
  }
  return { revision: 'pmesii-pt-baseline', fetchedAt: new Date().toISOString(), tenantId, organizationId: tenantId || TRACEGRID_ORGANIZATION_ID, tools, countries, doctrine };
}

/** One read of the country document directory. A missing table leaves the session map empty. */
async function loadDoctrinalDirectory(): Promise<IntelligenceDoctrine[]> {
  try {
    const { request } = await import('@/lib/request');
    const tables = await request<{ id: string; name: string }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
    const table = tables.find(item => item.name === DOCTRINAL_DIRECTORY_TABLE);
    if (!table) return [];
    const page = await request<{ records?: { fields: Record<string, unknown> }[] }>(`/table/${table.id}/record`, { params: { fieldKeyType: 'name', take: 200 } });
    return (page.records ?? []).flatMap(record => {
      const countryCode = String(record.fields.Country_Code ?? '').trim().toUpperCase();
      const link = String(record.fields.Document_Link ?? '');
      if (!/^[A-Z]{2}$/.test(countryCode) || !link.startsWith('https://')) return [];
      return [{
        countryCode,
        countryName: String(record.fields.Country_Name ?? ''),
        title: String(record.fields.Document_Title ?? ''),
        link,
        authority: String(record.fields.Issuing_Authority ?? ''),
        publishedOn: String(record.fields.Published_On ?? ''),
      }];
    });
  } catch {
    return [];
  }
}
