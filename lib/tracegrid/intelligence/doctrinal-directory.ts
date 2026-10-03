import { CONTRADICTIONS_TABLE, stageOperationalContradiction } from './contradictions';
import { countryCodeFor } from './country-codes';

/** Official country documents. This is not the GRIDLOCK publication table `Doctrinal References`. */
export const DOCTRINAL_DIRECTORY_TABLE = 'Doctrinal Reference Directory';
export const OFFICIAL_DOCUMENTATION_CRITERIA = 'New/More Recent Official Documentation Identified';
export const ACTIVE_BASELINE = 'Active Baseline';
export const SUPERSEDED = 'Superseded';

export type DoctrinalDirectoryEntry = {
  countryCode: string;
  countryName: string;
  title: string;
  link: string;
  authority: string;
  publishedOn: string;
};

export type DoctrinalPromotion = { countryCode: string; link: string; title: string };
type DirectoryRecord = { id: string; fields: Record<string, unknown> };
type LocatedTable = { id: string; fields: Record<string, string> };

const httpsLink = (value: string) => value.match(/https:\/\/[^\s]+/)?.[0] ?? '';

/** The live Teable column names, then the earlier names a session read still accepts. */
export const doctrinalFieldNames = {
  documentId: ['Document ID', 'Document_ID'],
  countryCode: ['Country Code', 'Country_Code'],
  countryName: ['Country_Name'],
  title: ['Document Title', 'Document_Title'],
  link: ['Reference URL / Source Link', 'Document_Link'],
  authority: ['Issuing_Authority'],
  publishedOn: ['Publication Date', 'Published_On'],
  status: ['Operational Status', 'Operational_Status'],
} as const;

function fieldText(fields: Record<string, unknown>, names: readonly string[]) {
  for (const name of names) {
    const value = fields[name];
    if (value == null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return '';
}

const rowCountry = (fields: Record<string, unknown>) => countryCodeFor(fieldText(fields, doctrinalFieldNames.countryCode));
const isActive = (fields: Record<string, unknown>) => fieldText(fields, doctrinalFieldNames.status) === ACTIVE_BASELINE;
const documentNumber = (fields: Record<string, unknown>) => Number(fieldText(fields, doctrinalFieldNames.documentId)) || 0;

export function directoryLink(fields: Record<string, unknown>): string {
  return httpsLink(fieldText(fields, doctrinalFieldNames.link));
}

/** The row a session uses for each country: its `Active Baseline` row, the highest Document ID when several are active. */
export function activeDirectoryRows<T extends { fields: Record<string, unknown> }>(records: readonly T[]): Map<string, T> {
  const active = new Map<string, T>();
  for (const record of records) {
    const code = rowCountry(record.fields);
    if (!code || !isActive(record.fields)) continue;
    const current = active.get(code);
    if (!current || documentNumber(record.fields) > documentNumber(current.fields)) active.set(code, record);
  }
  return active;
}

/** Each approved document becomes a new `Active Baseline` row and the active row it replaces becomes `Superseded`. A link the directory already holds, in any status, is not written again. */
export function planDirectoryWrites(plan: readonly DoctrinalPromotion[], records: readonly DirectoryRecord[]): { create: DoctrinalPromotion[]; supersede: string[] } {
  const create: DoctrinalPromotion[] = [];
  const supersede: string[] = [];
  for (const item of plan) {
    const rows = records.filter(record => rowCountry(record.fields) === item.countryCode);
    if (rows.some(record => directoryLink(record.fields) === item.link)) continue;
    create.push(item);
    supersede.push(...rows.filter(record => isActive(record.fields)).map(record => record.id));
  }
  return { create, supersede };
}

/** Reads one directory row. Accepts the live Teable column names and the earlier names. */
export function doctrinalEntryFromFields(fields: Record<string, unknown>): DoctrinalDirectoryEntry | null {
  const countryCode = rowCountry(fields);
  const link = httpsLink(fieldText(fields, doctrinalFieldNames.link));
  if (!countryCode || !link) return null;
  return {
    countryCode,
    countryName: fieldText(fields, doctrinalFieldNames.countryName),
    title: fieldText(fields, doctrinalFieldNames.title),
    link,
    authority: fieldText(fields, doctrinalFieldNames.authority),
    publishedOn: fieldText(fields, doctrinalFieldNames.publishedOn),
  };
}

/**
 * A newer official document is staged for review. The directory itself is not written,
 * and the caller keeps the document already in the session cache.
 */
export function stageNewerOfficialDocument(input: {
  countryCode: string;
  existingLink?: string;
  proposedLink: string;
  title?: string;
  sourceAgent: string;
  taskId: string;
  missionId?: string;
  observedAt?: string;
}): void {
  const countryCode = countryCodeFor(input.countryCode);
  const proposedLink = httpsLink(input.proposedLink);
  if (!countryCode || !proposedLink) return;
  if (httpsLink(input.existingLink ?? '') === proposedLink) return;
  stageOperationalContradiction({
    targetTable: DOCTRINAL_DIRECTORY_TABLE,
    fieldKey: countryCode,
    existingBaseline: input.existingLink?.trim() || '',
    proposedValue: input.title?.trim() || 'official document',
    sourceAgent: input.sourceAgent,
    taskId: input.taskId,
    sourceUrl: proposedLink,
    missionId: input.missionId,
    observedAt: input.observedAt,
    documentVersion: `doctrinal-directory:${countryCode}`,
  });
}

/** Only an owner-approved row for this directory can become a directory write. Pending rows are ignored. Newest approval wins per country. */
export function planDoctrinalPromotions(rows: readonly { targetTable: string; fieldKey: string; proposedValue: string; reviewStatus: string; observedAt: string; title?: string }[]): DoctrinalPromotion[] {
  const chosen = new Map<string, DoctrinalPromotion & { observedAt: string }>();
  for (const row of rows) {
    if (row.reviewStatus !== 'Approved Override' || row.targetTable !== DOCTRINAL_DIRECTORY_TABLE) continue;
    const countryCode = countryCodeFor(row.fieldKey);
    const link = httpsLink(row.proposedValue);
    const title = row.title?.trim() || row.proposedValue.replace(/https:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!countryCode || !link) continue;
    const current = chosen.get(countryCode);
    if (current && current.observedAt >= row.observedAt) continue;
    chosen.set(countryCode, { countryCode, link, title, observedAt: row.observedAt });
  }
  return [...chosen.values()].map(({ countryCode, link, title }) => ({ countryCode, link, title }));
}

const located = new Map<string, Promise<LocatedTable | null>>();
const settled = new Set<string>();

export function resetDoctrinalPromotionForTests() {
  located.clear();
  settled.clear();
}

/** The minute drain is the only caller. A mission never reaches this function. */
export async function promoteApprovedDoctrinalReferences(): Promise<{ promoted: number }> {
  if (process.env.NODE_TEST_CONTEXT || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return { promoted: 0 };
  const contradictions = await locate(CONTRADICTIONS_TABLE);
  const status = contradictions?.fields['Review Status'];
  const target = contradictions?.fields['Target Table Reference'];
  if (!contradictions || !status || !target) return { promoted: 0 };
  const { request } = await import('@/lib/request');
  const filter = { conjunction: 'and', filterSet: [{ fieldId: status, operator: 'is', value: 'Approved Override' }, { fieldId: target, operator: 'is', value: DOCTRINAL_DIRECTORY_TABLE }] };
  const staged = await request<{ records?: { fields: Record<string, unknown> }[] }>(`/table/${contradictions.id}/record`, { params: { fieldKeyType: 'name', take: 1000, filter: JSON.stringify(filter) } });
  const plan = planDoctrinalPromotions((staged.records ?? []).map(record => ({
    targetTable: String(record.fields['Target Table Reference'] ?? ''),
    fieldKey: String(record.fields['Field/Key Contradicted'] ?? ''),
    proposedValue: String(record.fields['Proposed Contradictory Value'] ?? ''),
    reviewStatus: String(record.fields['Review Status'] ?? ''),
    observedAt: String(record.fields['Date and Time'] ?? ''),
  }))).filter(item => !settled.has(`${item.countryCode} ${item.link}`));
  if (!plan.length) return { promoted: 0 };
  const directory = await locate(DOCTRINAL_DIRECTORY_TABLE);
  if (!directory) return { promoted: 0 };
  const { createRecords, updateRecords } = await import('@/lib/teable');
  const current = await request<{ records?: DirectoryRecord[] }>(`/table/${directory.id}/record`, { params: { fieldKeyType: 'name', take: 1000 } });
  const writes = planDirectoryWrites(plan, current.records ?? []);
  if (writes.create.length) {
    await createRecords(directory.id, writes.create.map(item => ({
      fields: directoryFields(directory.fields, { countryCode: item.countryCode, title: item.title, link: item.link, status: ACTIVE_BASELINE }),
    })));
  }
  const superseded = directoryFields(directory.fields, { status: SUPERSEDED });
  if (writes.supersede.length && Object.keys(superseded).length) await updateRecords(directory.id, writes.supersede.map(id => ({ id, fields: superseded })));
  for (const item of plan) settled.add(`${item.countryCode} ${item.link}`);
  return { promoted: writes.create.length };
}

function directoryFields(fields: Record<string, string>, values: Partial<Record<keyof typeof doctrinalFieldNames, string>>) {
  return Object.fromEntries(Object.entries(values).flatMap(([key, value]) => {
    const name = doctrinalFieldNames[key as keyof typeof doctrinalFieldNames].find(candidate => fields[candidate]);
    return name && value ? [[fields[name], value]] : [];
  }));
}

/** Each table is looked up once per instance. A miss or a failure is looked up again on the next run. */
function locate(name: typeof CONTRADICTIONS_TABLE | typeof DOCTRINAL_DIRECTORY_TABLE) {
  let table = located.get(name);
  if (!table) {
    table = findTable(name).then(found => {
      if (!found) located.delete(name);
      return found;
    }, error => {
      located.delete(name);
      throw error;
    });
    located.set(name, table);
  }
  return table;
}

/** Only the directory is created when missing. Staging owns the contradictions table. */
async function findTable(name: string): Promise<LocatedTable | null> {
  const { request } = await import('@/lib/request');
  const { TRACEGRID_BASE_ID } = await import('../access-policy');
  const tables = await request<{ id: string; name: string }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
  let id = tables.find(table => table.name === name)?.id;
  if (!id && name === DOCTRINAL_DIRECTORY_TABLE) {
    id = (await request<{ id: string }>(`/base/${TRACEGRID_BASE_ID}/table`, {
      method: 'POST',
      body: {
        name: DOCTRINAL_DIRECTORY_TABLE,
        fields: [
          { type: 'autoNumber', name: 'Document ID' },
          { type: 'singleLineText', name: 'Country Code' },
          { type: 'singleLineText', name: 'Document Title' },
          { type: 'date', name: 'Publication Date', options: { formatting: { date: 'YYYY-MM-DD', time: 'None', timeZone: 'UTC' } } },
          { type: 'singleSelect', name: 'Document Type/Category', options: { choices: ['Regulatory', 'Military Doctrine', 'State Law', 'Physical Infrastructure Policy', 'Intelligence Directive'].map(choice => ({ name: choice })) } },
          { type: 'longText', name: 'Reference URL / Source Link' },
          { type: 'singleLineText', name: 'Document Hash/Version' },
          { type: 'singleSelect', name: 'Operational Status', options: { choices: [{ name: ACTIVE_BASELINE }, { name: SUPERSEDED }, { name: 'Under Review', color: 'orangeBright' }] } },
        ],
      },
    })).id;
  }
  if (!id) return null;
  const listed = await request<{ id: string; name: string }[]>(`/table/${id}/field`);
  return { id, fields: Object.fromEntries(listed.map(field => [field.name, field.id])) };
}
