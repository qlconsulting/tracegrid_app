import { stageOperationalContradiction } from './contradictions';

/** Official country documents. This is not the GRIDLOCK publication table `Doctrinal References`. */
export const DOCTRINAL_DIRECTORY_TABLE = 'Doctrinal Reference Directory';
export const OFFICIAL_DOCUMENTATION_CRITERIA = 'New/More Recent Official Documentation Identified';

export type DoctrinalDirectoryEntry = {
  countryCode: string;
  countryName: string;
  title: string;
  link: string;
  authority: string;
  publishedOn: string;
};

export type DoctrinalPromotion = { countryCode: string; link: string; title: string };

const httpsLink = (value: string) => value.match(/https:\/\/[^\s]+/)?.[0] ?? '';

/** The live Teable column names, then the earlier names a session read still accepts. */
export const doctrinalFieldNames = {
  countryCode: ['Country Code', 'Country_Code'],
  countryName: ['Country_Name'],
  title: ['Document Title', 'Document_Title'],
  link: ['Reference URL / Source Link', 'Document_Link'],
  authority: ['Issuing_Authority'],
  publishedOn: ['Publication Date', 'Published_On'],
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

/** Saved directory rows keyed by country code, whichever column names the table uses. */
export function directoryRowsByCountry<T extends { fields: Record<string, unknown> }>(records: readonly T[]): Map<string, T> {
  return new Map(records.map(record => [fieldText(record.fields, doctrinalFieldNames.countryCode).toUpperCase(), record]));
}

export function directoryLink(fields: Record<string, unknown>): string {
  return httpsLink(fieldText(fields, doctrinalFieldNames.link));
}

/** Reads one directory row. Accepts the live Teable column names and the earlier names. */
export function doctrinalEntryFromFields(fields: Record<string, unknown>): DoctrinalDirectoryEntry | null {
  const countryCode = fieldText(fields, doctrinalFieldNames.countryCode).toUpperCase();
  const link = httpsLink(fieldText(fields, doctrinalFieldNames.link));
  if (!/^[A-Z]{2}$/.test(countryCode) || !link) return null;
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
  const countryCode = input.countryCode.trim().toUpperCase();
  const proposedLink = httpsLink(input.proposedLink);
  if (!/^[A-Z]{2}$/.test(countryCode) || !proposedLink) return;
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
    const countryCode = row.fieldKey.trim().toUpperCase();
    const link = httpsLink(row.proposedValue);
    const title = row.title?.trim() || row.proposedValue.replace(/https:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/^[A-Z]{2}$/.test(countryCode) || !link) continue;
    const current = chosen.get(countryCode);
    if (current && current.observedAt >= row.observedAt) continue;
    chosen.set(countryCode, { countryCode, link, title, observedAt: row.observedAt });
  }
  return [...chosen.values()].map(({ countryCode, link, title }) => ({ countryCode, link, title }));
}

/** The minute drain is the only caller. A mission never reaches this function. */
export async function promoteApprovedDoctrinalReferences(): Promise<{ promoted: number }> {
  if (process.env.NODE_TEST_CONTEXT || !process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) return { promoted: 0 };
  const { request } = await import('@/lib/request');
  const { createRecords, updateRecords } = await import('@/lib/teable');
  const { TRACEGRID_BASE_ID } = await import('../access-policy');
  const tables = await request<{ id: string; name: string }[]>(`/base/${TRACEGRID_BASE_ID}/table`);
  const contradictions = tables.find(table => table.name === 'Operational Contradictions');
  if (!contradictions) return { promoted: 0 };
  const staged = await request<{ records?: { fields: Record<string, unknown> }[] }>(`/table/${contradictions.id}/record`, { params: { fieldKeyType: 'name', take: 100 } });
  const plan = planDoctrinalPromotions((staged.records ?? []).map(record => ({
    targetTable: String(record.fields['Target Table Reference'] ?? ''),
    fieldKey: String(record.fields['Field/Key Contradicted'] ?? ''),
    proposedValue: String(record.fields['Proposed Contradictory Value'] ?? ''),
    reviewStatus: String(record.fields['Review Status'] ?? ''),
    observedAt: String(record.fields['Date and Time'] ?? ''),
  })));
  if (!plan.length) return { promoted: 0 };
  const directory = await ensureDoctrinalDirectory(TRACEGRID_BASE_ID, tables);
  if (!directory) return { promoted: 0 };
  const current = await request<{ records?: { id: string; fields: Record<string, unknown> }[] }>(`/table/${directory.id}/record`, { params: { fieldKeyType: 'name', take: 200 } });
  const byCode = directoryRowsByCountry(current.records ?? []);
  let promoted = 0;
  for (const item of plan) {
    const saved = byCode.get(item.countryCode);
    if (saved && directoryLink(saved.fields) === item.link) continue;
    const fields = directoryFields(directory.fields, item);
    if (saved) await updateRecords(directory.id, [{ id: saved.id, fields }]);
    else await createRecords(directory.id, [{ fields }]);
    promoted += 1;
  }
  return { promoted };
}

function directoryFields(fields: Record<string, string>, item: DoctrinalPromotion) {
  const named = {
    countryCode: item.countryCode,
    title: item.title,
    link: item.link,
  } as const;
  return Object.fromEntries((Object.entries(named) as [keyof typeof doctrinalFieldNames, string][]).flatMap(([key, value]) => {
    const name = doctrinalFieldNames[key].find(candidate => fields[candidate]);
    return name && value ? [[fields[name], value]] : [];
  }));
}

async function ensureDoctrinalDirectory(baseId: string, tables: { id: string; name: string }[]): Promise<{ id: string; fields: Record<string, string> } | null> {
  const { request } = await import('@/lib/request');
  let directory = tables.find(table => table.name === DOCTRINAL_DIRECTORY_TABLE);
  if (!directory) {
    directory = await request<{ id: string; name: string }>(`/base/${baseId}/table`, {
      method: 'POST',
      body: {
        name: DOCTRINAL_DIRECTORY_TABLE,
        fields: [
          { type: 'autoNumber', name: 'Document ID' },
          { type: 'singleLineText', name: 'Country Code' },
          { type: 'singleLineText', name: 'Document Title' },
          { type: 'date', name: 'Publication Date', options: { formatting: { date: 'YYYY-MM-DD', time: 'None', timeZone: 'UTC' } } },
          { type: 'singleSelect', name: 'Document Type/Category', options: { choices: ['Regulatory', 'Military Doctrine', 'State Law', 'Physical Infrastructure Policy', 'Intelligence Directive'].map(name => ({ name })) } },
          { type: 'longText', name: 'Reference URL / Source Link' },
          { type: 'singleLineText', name: 'Document Hash/Version' },
          { type: 'singleSelect', name: 'Operational Status', options: { choices: [{ name: 'Active Baseline' }, { name: 'Superseded' }, { name: 'Under Review', color: 'orangeBright' }] } },
        ],
      },
    });
  }
  const listed = await request<{ id: string; name: string }[]>(`/table/${directory.id}/field`);
  return { id: directory.id, fields: Object.fromEntries(listed.map(field => [field.name, field.id])) };
}
