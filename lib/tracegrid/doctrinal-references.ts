import registry from '../../data/reference/doctrinal_references.json';

/** One table for every GRIDLOCK source publication. Not one table per publication. */
export const DOCTRINAL_REFERENCES_PATH = 'data/reference/doctrinal_references.json' as const;
export const DOCTRINAL_REFERENCES_TABLE = 'Doctrinal References' as const;

export const DOCTRINAL_REFERENCES_DIRECTIVE = `## DOCTRINAL REFERENCES
One table, Doctrinal References (\`data/reference/doctrinal_references.json\`), holds every baseline publication used to build GRIDLOCK, including JP 3-13.3 Operations Security and JP 3-13.4 Military Deception. Each row maps that PDF to agents the way the Mission Tool Map maps a tool. In preparation for assigned mission tasks, consult this table to verify the publication, the assigned agents, and the cited page before you write a doctrinal statement.

Do not invent a doctrinal definition or a page citation. Every doctrine reference in a mission log must cite the document key and page in data/reference/doctrinal_references.json. If the table does not state a point, say so. These publications are foundational reference, not the sole source of truth. Do not create a separate table for each publication, and do not expand a definition into employment steps the table does not state.`;

type RawDefinition = { key: string; term: string; page: number; text: string; citation: { key: string; page: number } };
type RawDocument = {
  key: string; documentId: string; title: string; publicationId: string; edition: string; pdf: string; pages: number; sha256: string;
  abstractCategory: string; agentIds: string[]; effect: string; capability: string; parameters: string; renderable: boolean;
  scope: { text: string; page: number }; citation: { key: string; page: number }; definitions?: RawDefinition[];
};

export type DoctrinalCitation = { registry: typeof DOCTRINAL_REFERENCES_PATH; key: string; page: number };
export type DoctrinalDefinition = { key: string; term: string; page: number; text: string; citation: DoctrinalCitation };
export type DoctrinalReference = {
  key: string; documentId: string; title: string; publicationId: string; edition: string; pdf: string; pages: number; sha256: string;
  abstractCategory: 'REFERENCE_HOLDINGS'; agentIds: string[]; effect: 'read'; capability: string; parameters: string; renderable: true;
  scope: { text: string; page: number }; citation: DoctrinalCitation; definitions: DoctrinalDefinition[];
};

const AGENTS = new Set(['a1', 'a2', 'a10', 'a11']);

function asCitation(key: string, page: number): DoctrinalCitation | null {
  if (!key || !Number.isInteger(page) || page < 1) return null;
  return { registry: DOCTRINAL_REFERENCES_PATH, key, page };
}

function asDocument(raw: RawDocument): DoctrinalReference | null {
  const citation = asCitation(raw.citation?.key, raw.citation?.page);
  if (!raw.key || raw.citation?.key !== raw.key || !citation || citation.page !== raw.scope?.page || !raw.scope?.text) return null;
  if (raw.abstractCategory !== 'REFERENCE_HOLDINGS' || raw.effect !== 'read' || raw.renderable !== true) return null;
  if (!raw.pdf.startsWith('data/reference/doctrinal-references/') || !raw.pdf.endsWith('.pdf')) return null;
  if (!raw.agentIds.length || raw.agentIds.some(id => !AGENTS.has(id))) return null;
  const definitions = (raw.definitions ?? []).flatMap((item): DoctrinalDefinition[] => {
    const cited = asCitation(item.citation?.key, item.citation?.page);
    if (!item.key || !item.term || !item.text || item.citation?.key !== item.key || !cited || cited.page !== item.page) return [];
    return [{ key: item.key, term: item.term, page: item.page, text: item.text, citation: cited }];
  });
  return {
    key: raw.key,
    documentId: raw.documentId,
    title: raw.title,
    publicationId: raw.publicationId,
    edition: raw.edition,
    pdf: raw.pdf,
    pages: raw.pages,
    sha256: raw.sha256,
    abstractCategory: 'REFERENCE_HOLDINGS',
    agentIds: [...raw.agentIds],
    effect: 'read',
    capability: raw.capability,
    parameters: raw.parameters,
    renderable: true,
    scope: { text: raw.scope.text, page: raw.scope.page },
    citation,
    definitions,
  };
}

const DOCUMENTS = (registry.documents as RawDocument[]).flatMap(raw => {
  const document = asDocument(raw);
  return document ? [document] : [];
});

export function doctrinalReferences(): { table: typeof DOCTRINAL_REFERENCES_TABLE; documents: readonly DoctrinalReference[] } {
  return { table: DOCTRINAL_REFERENCES_TABLE, documents: DOCUMENTS };
}

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export type DoctrinalHit = {
  key: string; title: string; pdf: string; page: number; text: string; agentIds: string[]; citation: DoctrinalCitation;
};

/** Read-only search of the one Doctrinal References table. Returns only text already stored on a row. */
export function lookupDoctrinalReference(query: string, limit = 8): DoctrinalHit[] {
  const text = normalize(query);
  if (text.length < 3) return [];
  const hits: { score: number; hit: DoctrinalHit }[] = [];
  for (const document of DOCUMENTS) {
    const names = [document.title, document.publicationId, document.key.replace(/-/g, ' ')];
    const named = names.some(name => {
      const needle = normalize(name);
      return needle.length >= 3 && (text === needle || text.includes(needle) || (text.length >= 6 && needle.includes(text)));
    });
    if (named) hits.push({ score: text === normalize(document.title) || text === normalize(document.publicationId) ? 100 : 70, hit: {
      key: document.key, title: document.title, pdf: document.pdf, page: document.scope.page, text: document.scope.text,
      agentIds: document.agentIds, citation: document.citation,
    } });
    for (const definition of document.definitions) {
      const term = normalize(definition.term);
      if (term.length < 3) continue;
      if (text === term || text.includes(term) || (text.length >= 6 && term.includes(text))) {
        hits.push({ score: text === term ? 90 : 60, hit: {
          key: definition.key, title: document.title, pdf: document.pdf, page: definition.page, text: definition.text,
          agentIds: document.agentIds, citation: definition.citation,
        } });
      }
    }
  }
  hits.sort((left, right) => right.score - left.score || left.hit.key.localeCompare(right.hit.key));
  const seen = new Set<string>();
  const found: DoctrinalHit[] = [];
  for (const item of hits) {
    const id = `${item.hit.key}:${item.hit.page}`;
    if (seen.has(id)) continue;
    seen.add(id);
    found.push(item.hit);
    if (found.length >= limit) break;
  }
  return found;
}

/**
 * Maps Doctrinal References rows the way the Mission Tool Map maps tools: by Abstract MCP Category, then by agent.
 * A category with no row is a gap. This does not open a second table.
 */
export function mapDoctrinalReferences(categories: readonly string[], agentId?: string): DoctrinalReference[] {
  return DOCUMENTS.filter(document => categories.includes(document.abstractCategory) && (!agentId || document.agentIds.includes(agentId)));
}
