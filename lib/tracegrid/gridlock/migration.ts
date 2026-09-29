import { request } from '@/lib/request';
import { abstractMcpCategories } from './categories';
import { SOURCE_REACH_CHOICES, SOURCE_REACH_FIELD, SOURCE_SCOPE_CHOICES, SOURCE_SCOPE_FIELD } from './source-scope';

/** The Mission Tool Map's category field. The id is fixed at creation so the app can write it like the other fields. */
export const ABSTRACT_CATEGORY_FIELD = { id: 'fldAbstrMcpCategory', name: 'Abstract_MCP_Category', dbFieldName: 'Abstract_MCP_Category' } as const;

type Choice = { id?: string; name: string; color?: string };
type TeableField = { id: string; name: string; dbFieldName?: string; notNull?: boolean; type?: string; options?: { choices?: Choice[]; preventAutoNewOptions?: boolean } };
export type FieldState = { present: boolean; required: boolean; created: boolean };

/**
 * Teable changes a field's options or NOT NULL only through `convert`; a PATCH of either answers 200 and changes nothing.
 * Existing choices keep their id and colour, so every stored value stays attached.
 */
async function convertSelect(tableId: string, field: TeableField, names: readonly string[], extra: { notNull?: boolean } = {}) {
  const existing = new Map((field.options?.choices ?? []).map(choice => [choice.name, choice]));
  await request<TeableField>(`/table/${tableId}/field/${field.id}/convert`, {
    method: 'PUT',
    body: { type: field.type, options: { choices: names.map(name => existing.get(name) ?? { name }), preventAutoNewOptions: true }, ...extra },
  });
}

async function tableFields(tableId: string) {
  return request<TeableField[]>(`/table/${tableId}/field`);
}

/** Adds REFERENCE_HOLDINGS, or any later category, to a field that was created with an older list. */
export async function alignAbstractCategoryChoices(tableId: string): Promise<void> {
  const field = (await tableFields(tableId)).find(item => item.id === ABSTRACT_CATEGORY_FIELD.id || item.name === ABSTRACT_CATEGORY_FIELD.name);
  if (!field || (field.options?.choices ?? []).map(choice => choice.name).join(',') === abstractMcpCategories.join(',')) return;
  await convertSelect(tableId, field, abstractMcpCategories);
}

/** Adds the category field if the table lacks it. Values are backfilled by the tool map sync; `requireAbstractCategory`
 * then makes the field mandatory, since Postgres refuses NOT NULL while any row is still empty. */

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
  const field = (await tableFields(tableId)).find(item => item.id === ABSTRACT_CATEGORY_FIELD.id || item.name === ABSTRACT_CATEGORY_FIELD.name);
  if (!field || field.notNull) return;
  await convertSelect(tableId, field, (field.options?.choices ?? []).map(choice => choice.name), { notNull: true });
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
  const fields = await tableFields(tableId);
  const found = SOURCE_FIELDS.map(spec => ({ spec, field: fields.find(item => item.id === spec.id || item.name === spec.name) }));
  return {
    present: found.every(item => item.field),
    choicesAligned: found.every(item => item.field && (item.field.options?.choices ?? []).map(choice => choice.name).join(',') === item.spec.choices.join(',')),
  };
}

/** Adds Source_Scope and Source_Reach if the table lacks them, and restores their choices if a later input list changed them. */
export async function ensureSourceScopeFields(tableId: string): Promise<FieldState> {
  const fields = await tableFields(tableId);
  let created = false;
  for (const spec of SOURCE_FIELDS) {
    const existing = fields.find(field => field.id === spec.id || field.name === spec.name);
    if (!existing) {
      const options = { choices: spec.choices.map(name => ({ name })), preventAutoNewOptions: true };
      await request<TeableField>(`/table/${tableId}/field`, { method: 'POST', body: { id: spec.id, name: spec.name, dbFieldName: spec.dbFieldName, type: spec.type, description: spec.description, options } });
      created = true;
    } else if ((existing.options?.choices ?? []).map(choice => choice.name).join(',') !== spec.choices.join(',')) {
      await convertSelect(tableId, existing, spec.choices);
    }
  }
  return { present: true, required: false, created };
}

/** Teable exposes no API for filter indexes; an administrator adds one under Table search and indexes. */
export const INDEX_STEP = 'Teable admin panel → Table search and indexes → Mission Tool Map → Filter / sort indexes: create the index on Abstract_MCP_Category (or accept the plan-backed recommendation once GRIDLOCK queries it).';
