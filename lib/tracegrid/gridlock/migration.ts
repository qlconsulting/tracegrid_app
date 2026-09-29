import { request } from '@/lib/request';
import { abstractMcpCategories } from './categories';
import { SOURCE_REACH_CHOICES, SOURCE_REACH_FIELD, SOURCE_SCOPE_CHOICES, SOURCE_SCOPE_FIELD } from './source-scope';

/** The Mission Tool Map's category field. The id is fixed at creation so the app can write it like the other fields. */
export const ABSTRACT_CATEGORY_FIELD = { id: 'fldAbstrMcpCategory', name: 'Abstract_MCP_Category', dbFieldName: 'Abstract_MCP_Category' } as const;

type TeableField = { id: string; name: string; dbFieldName?: string; notNull?: boolean };
export type FieldState = { present: boolean; required: boolean; created: boolean };

/** Adds the category field if the table lacks it. Values are backfilled by the tool map sync; `requireAbstractCategory`
 * then makes the field mandatory, since Postgres refuses NOT NULL while any row is still empty. */
/** Adds REFERENCE_HOLDINGS, or any later category, to a field that was created with an older list. */
export async function alignAbstractCategoryChoices(tableId: string): Promise<void> {
  const field = await inspectAbstractCategoryField(tableId);
  if (!field.present || field.choices.join(',') === abstractMcpCategories.join(',')) return;
  await request<TeableField>(`/table/${tableId}/field/${ABSTRACT_CATEGORY_FIELD.id}`, {
    method: 'PATCH',
    body: { options: { choices: abstractMcpCategories.map(name => ({ name })), preventAutoNewOptions: true } },
  });
}

export async function ensureAbstractCategoryField(tableId: string): Promise<FieldState> {
  const fields = await request<TeableField[]>(`/table/${tableId}/field`);
  const existing = fields.find(field => field.id === ABSTRACT_CATEGORY_FIELD.id || field.name === ABSTRACT_CATEGORY_FIELD.name);
  if (existing) return { present: true, required: Boolean(existing.notNull), created: false };
  await request<TeableField>(`/table/${tableId}/field`, {
    method: 'POST',
    body: {
      id: ABSTRACT_CATEGORY_FIELD.id,
      name: ABSTRACT_CATEGORY_FIELD.name,
      dbFieldName: ABSTRACT_CATEGORY_FIELD.dbFieldName,
      type: 'singleSelect',
      description: 'Abstract MCP Category from GRIDLOCK\'s doctrinal routing gateway. GRIDLOCK selects tools by this field, never by server.',
      options: { choices: abstractMcpCategories.map(name => ({ name })), preventAutoNewOptions: true },
    },
  });
  return { present: true, required: false, created: true };
}

export type FieldDetails = { present: boolean; id?: string; type?: string; choices: string[]; preventAutoNewOptions: boolean; required: boolean };

/** Reads the category field's definition without changing anything. */
export async function inspectAbstractCategoryField(tableId: string): Promise<FieldDetails> {
  const fields = await request<(TeableField & { type?: string; options?: { choices?: { name: string }[]; preventAutoNewOptions?: boolean } })[]>(`/table/${tableId}/field`);
  const field = fields.find(item => item.id === ABSTRACT_CATEGORY_FIELD.id || item.name === ABSTRACT_CATEGORY_FIELD.name);
  if (!field) return { present: false, choices: [], preventAutoNewOptions: false, required: false };
  return { present: true, id: field.id, type: field.type, choices: (field.options?.choices ?? []).map(choice => choice.name), preventAutoNewOptions: Boolean(field.options?.preventAutoNewOptions), required: Boolean(field.notNull) };
}

export async function requireAbstractCategory(tableId: string): Promise<void> {
  await request<TeableField>(`/table/${tableId}/field/${ABSTRACT_CATEGORY_FIELD.id}`, { method: 'PATCH', body: { notNull: true } });
}

type SourceFieldSpec = { id: string; name: string; dbFieldName: string; type: 'multipleSelect' | 'singleSelect'; description: string; choices: readonly string[] };
const SOURCE_FIELDS: readonly SourceFieldSpec[] = [
  { ...SOURCE_SCOPE_FIELD, type: 'multipleSelect', choices: SOURCE_SCOPE_CHOICES,
    description: 'The Source Scope inputs from the intake screen that this tool collects. GRIDLOCK binds the tools listed for each input the owner selects.' },
  { ...SOURCE_REACH_FIELD, type: 'singleSelect', choices: SOURCE_REACH_CHOICES,
    description: 'Direct: built for that platform or source class. Broad: a general web collector, such as rtrvr, Notte, CustomJS or Search1API, used for vague inputs like Intelligence reports and as a fallback.' },
];
export type SourceFieldDetails = { present: boolean; choicesAligned: boolean };

/** Reads the Source_Scope and Source_Reach definitions without changing anything. */
export async function inspectSourceScopeFields(tableId: string): Promise<SourceFieldDetails> {
  const fields = await request<(TeableField & { options?: { choices?: { name: string }[] } })[]>(`/table/${tableId}/field`);
  const found = SOURCE_FIELDS.map(spec => ({ spec, field: fields.find(item => item.id === spec.id || item.name === spec.name) }));
  return {
    present: found.every(item => item.field),
    choicesAligned: found.every(item => item.field && (item.field.options?.choices ?? []).map(choice => choice.name).join(',') === item.spec.choices.join(',')),
  };
}

/** Adds Source_Scope and Source_Reach if the table lacks them, and restores their choices if a later input list changed them. */
export async function ensureSourceScopeFields(tableId: string): Promise<FieldState> {
  const fields = await request<(TeableField & { options?: { choices?: { name: string }[] } })[]>(`/table/${tableId}/field`);
  let created = false;
  for (const spec of SOURCE_FIELDS) {
    const existing = fields.find(field => field.id === spec.id || field.name === spec.name);
    const options = { choices: spec.choices.map(name => ({ name })), preventAutoNewOptions: true };
    if (!existing) {
      await request<TeableField>(`/table/${tableId}/field`, { method: 'POST', body: { id: spec.id, name: spec.name, dbFieldName: spec.dbFieldName, type: spec.type, description: spec.description, options } });
      created = true;
    } else if ((existing.options?.choices ?? []).map(choice => choice.name).join(',') !== spec.choices.join(',')) {
      await request<TeableField>(`/table/${tableId}/field/${existing.id}`, { method: 'PATCH', body: { options } });
    }
  }
  return { present: true, required: false, created };
}

/** Teable exposes no API for filter indexes; an administrator adds one under Table search and indexes. */
export const INDEX_STEP = 'Teable admin panel → Table search and indexes → Mission Tool Map → Filter / sort indexes: create the index on Abstract_MCP_Category (or accept the plan-backed recommendation once GRIDLOCK queries it).';
