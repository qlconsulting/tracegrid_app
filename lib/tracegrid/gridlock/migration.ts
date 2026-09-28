import { request } from '@/lib/request';
import { abstractMcpCategories } from './categories';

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

/** Teable exposes no API for filter indexes; an administrator adds one under Table search and indexes. */
export const INDEX_STEP = 'Teable admin panel → Table search and indexes → Mission Tool Map → Filter / sort indexes: create the index on Abstract_MCP_Category (or accept the plan-backed recommendation once GRIDLOCK queries it).';
