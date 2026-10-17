/**
 * Which rows of the Contextual Intelligence Layer's "Deliverable Format Standards" and "Doctrinal References" tables
 * answer the intake's deliverable question for a format and a service or agency. PURE and import-free. The selection
 * rule is the owner's (claude/teable-deliverable-format-doctrine.md): the variant comes from the user's service or
 * agency; an unknown agency takes OSD + Joint for structure and the IC analytic standards for analytic content; the IC
 * standards (ICD 203, 206, 208) apply to the analytic content of every format. The TraceGrid Report Standard still
 * governs presentation; these references govern structure, required elements and analytic standards only.
 */
export type FormatStandardRow = { format: string; agency: string; refIds: string[]; supplies: string; selectionRule: string };
export type DoctrinalReferenceRow = { refId: string; agency: string; publication: string; title: string; edition: string; formats: string; pdfUrl: string; landingUrl: string; mirror: boolean; status: string; accessNote: string };

export type AgencyVariant = 'Army' | 'DAF' | 'DON' | 'USCG' | 'Joint' | 'OSD' | 'IC' | 'Federal' | string;

const trimmed = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
// A Teable link field arrives as [{ id, title }] (the title is the linked record's primary field); a text field as "R10, R80".
const linkTitle = (v: unknown): string => (v && typeof v === 'object' && 'title' in v ? trimmed((v as { title?: unknown }).title) : trimmed(v));
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(linkTitle) : trimmed(v).split(/[,;\n]+/).map(s => s.trim())).filter(Boolean);
// Column names match on their letters only, and a name may carry a parenthetical the spec writes out ("Status (current/superseded)").
const bare = (name: string) => name.replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/gi, '').toLowerCase();
const field = (fields: Record<string, unknown>, ...names: string[]): unknown => { for (const name of names) { const hit = Object.keys(fields).find(key => bare(key) === bare(name)); if (hit !== undefined && fields[hit] != null && (Array.isArray(fields[hit]) ? (fields[hit] as unknown[]).length > 0 : trimmed(fields[hit]) !== '')) return fields[hit]; } return undefined; };

/** A "Deliverable Format Standards" record's fields, read by display name with tolerant matching. */
export function formatStandardRow(fields: Record<string, unknown>): FormatStandardRow | null {
  const format = trimmed(field(fields, 'Format')), agency = trimmed(field(fields, 'Agency variant', 'Agency'));
  if (!format) return null;
  return { format, agency, refIds: listOf(field(fields, 'Ref IDs', 'Ref ID', 'References')), supplies: trimmed(field(fields, 'What the reference supplies', 'Supplies')), selectionRule: trimmed(field(fields, 'Selection rule')) };
}

/** A "Doctrinal References" record's fields. A row without a Ref ID or a title is not a reference. */
export function doctrinalReferenceRow(fields: Record<string, unknown>): DoctrinalReferenceRow | null {
  const refId = trimmed(field(fields, 'Ref ID')), title = trimmed(field(fields, 'Title'));
  if (!refId || !title) return null;
  const mirror = field(fields, 'Mirror', 'Mirror (Y/N)');
  return {
    refId, title, agency: trimmed(field(fields, 'Agency')), publication: trimmed(field(fields, 'Publication number', 'Publication')), edition: trimmed(field(fields, 'Edition/date', 'Edition', 'Date')),
    formats: trimmed(field(fields, 'Formats covered', 'Formats')), pdfUrl: trimmed(field(fields, 'Direct PDF URL', 'PDF URL', 'Document URL')), landingUrl: trimmed(field(fields, 'Landing URL', 'Landing')),
    mirror: mirror === true || /^(y|yes|true)$/i.test(trimmed(mirror)), status: trimmed(field(fields, 'Status')) || 'current', accessNote: trimmed(field(fields, 'Access note', 'Note')),
  };
}

/** The agency variant the owner's rule picks for a stated service or agency; empty when nothing was stated. */
export function agencyVariantFor(serviceOrAgency: string | undefined): AgencyVariant | '' {
  const text = (serviceOrAgency ?? '').trim().toLowerCase();
  if (!text) return '';
  if (/\b(army|usa)\b/.test(text)) return 'Army';
  if (/\b(air force|space force|usaf|ussf|daf|department of the air force)\b/.test(text)) return 'DAF';
  if (/\b(navy|marine|marines|usmc|usn|don|department of the navy)\b/.test(text)) return 'DON';
  if (/\b(coast guard|uscg)\b/.test(text)) return 'USCG';
  if (/\b(joint staff|joint|combatant command|cocom|jcs|j[0-9])\b/.test(text)) return 'Joint';
  if (/\b(osd|office of the secretary|department of war|dow|dod|pentagon)\b/.test(text)) return 'OSD';
  if (/\b(ic|intelligence community|cia|dia|nsa|nga|odni|dni|fbi|nro)\b/.test(text)) return 'IC';
  return serviceOrAgency!.trim();
}

const same = (a: string, b: string) => a.replace(/[\s_/()-]+/g, '').toLowerCase() === b.replace(/[\s_/()-]+/g, '').toLowerCase();

/**
 * The standards and references for a format: the stated agency's variant when the table has one, else the owner's
 * fallback (OSD + Joint for structure), with the IC analytic standards always included for analytic content.
 */
export function selectDeliverableDoctrine(standards: readonly FormatStandardRow[], references: readonly DoctrinalReferenceRow[], format: string, serviceOrAgency?: string): { variant: string; fallback: boolean; standards: FormatStandardRow[]; references: DoctrinalReferenceRow[] } {
  const forFormat = standards.filter(row => same(row.format, format));
  const variant = agencyVariantFor(serviceOrAgency);
  const stated = variant ? forFormat.filter(row => same(row.agency, variant)) : [];
  const fallback = !stated.length;
  const structure = stated.length ? stated : forFormat.filter(row => ['OSD', 'Joint'].some(name => same(row.agency, name)));
  const analytic = forFormat.filter(row => same(row.agency, 'IC') && !structure.includes(row));
  const chosen = [...structure, ...analytic];
  const byId = new Map(references.map(row => [row.refId.toLowerCase(), row]));
  const refs = [...new Set(chosen.flatMap(row => row.refIds.map(id => id.toLowerCase())))].flatMap(id => (byId.has(id) ? [byId.get(id)!] : []));
  const ic = refs.some(row => same(row.agency, 'IC')) ? [] : references.filter(row => same(row.agency, 'IC') && /\bICD\s*(203|206|208)\b/i.test(`${row.publication} ${row.title}`));
  return { variant: stated.length ? variant : 'OSD + Joint (structure), IC (analytic content)', fallback, standards: chosen, references: [...refs, ...ic].filter(row => !/superseded/i.test(row.status)) };
}
