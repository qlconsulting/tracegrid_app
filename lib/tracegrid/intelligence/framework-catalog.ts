import schemaData from './framework-schema.json';
import type { FrameworkBaseline, FrameworkDictionary, FrameworkReference, ReferenceFramework } from './framework-types';

type Schema = { tableId: string; name: string; activeView: string; curationView: string; fields: Record<string, string> };
export const frameworkSchema: Record<keyof typeof schemaData, Schema> = schemaData;
export type FrameworkRow = { id: string; fields: Record<string, unknown> };
export type FrameworkPage = (input: { tableId: string; viewId: string; take: 100; skip: number }) => Promise<{ records: FrameworkRow[] }>;
const frameworks: ReferenceFramework[] = ['DISARM Red', 'DISARM Blue', 'ATT&CK Enterprise'];
const text = (value: unknown) => typeof value === 'string' ? value : '';
const short = (value: unknown, max = 280) => text(value).replace(/\s+/g, ' ').trim().slice(0, max);
const linkIds = (value: unknown): string[] => (Array.isArray(value) ? value : value ? [value] : []).map(item => text((item as { id?: unknown })?.id)).filter(Boolean);
const cell = (row: FrameworkRow, schema: Schema, name: string) => row.fields[schema.fields[name]];
const invalid = () => new Error('Framework references could not be verified. An administrator must review the baseline.');

async function pages(read: FrameworkPage, schema: Schema, governance = false) {
  const rows: FrameworkRow[] = [], seen = new Set<string>();
  for (let skip = 0; skip < 10000; skip += 100) {
    const page = await read({ tableId: schema.tableId, viewId: governance ? schema.curationView : schema.activeView, take: 100, skip });
    if (!Array.isArray(page.records) || page.records.length > 100) throw invalid();
    for (const row of page.records) {
      if (!row?.id || !row.fields || seen.has(row.id)) throw invalid();
      seen.add(row.id); rows.push(row);
    }
    if (page.records.length < 100) return rows;
  }
  throw invalid();
}

function approved(rows: FrameworkRow[]) {
  const s = frameworkSchema.versions;
  return frameworks.flatMap(framework => {
    const active = rows.filter(row => cell(row, s, 'Framework') === framework && cell(row, s, 'Status') === 'Active Baseline');
    if (!active.length) return [];
    if (active.length !== 1) throw invalid();
    const row = active[0], date = Date.parse(text(cell(row, s, 'Approval Date')));
    if (!short(cell(row, s, 'Approved By')) || !Number.isFinite(date) || date > Date.now() || cell(row, s, 'Import Verified') !== true) throw invalid();
    const count = cell(row, s, 'Record Count');
    if (!Number.isSafeInteger(count) || Number(count) < 1 || Number(count) > 10000) throw invalid();
    const baseline: FrameworkBaseline = {
      framework, key: text(cell(row, s, 'Version Key')), version: text(cell(row, s, 'Version')),
      sourceUrl: text(cell(row, s, 'Source / Release URL')), sourceCommit: text(cell(row, s, 'Source Commit')),
      sourceSha256: text(cell(row, s, 'Source SHA-256')), licenseNotice: text(cell(row, s, 'License Notice')),
    };
    if (!baseline.key || !baseline.version || !/^[a-f0-9]{40}$/.test(baseline.sourceCommit) || !/^[a-f0-9]{64}$/.test(baseline.sourceSha256) || !baseline.licenseNotice) throw invalid();
    return [{ rowId: row.id, count: Number(count), baseline }];
  });
}

const catalogs = [
  ['phases', 'phase', 'Phase ID', 'Phase Name'], ['disarmTactics', 'tactic', 'Tactic ID', 'Name'],
  ['red', 'technique', 'Technique ID', 'Name'], ['blue', 'countermeasure', 'Counter ID', 'Name'],
  ['attackTactics', 'tactic', 'Tactic ID', 'Name'], ['attackTechniques', 'technique', 'Technique ID', 'Name'],
  ['mitigations', 'mitigation', 'Mitigation ID', 'Name'],
] as const;
const applies = (key: string, framework: ReferenceFramework) => key === 'phases' || key === 'disarmTactics' ? framework.startsWith('DISARM') : key === 'red' ? framework === 'DISARM Red' : key === 'blue' ? framework === 'DISARM Blue' : framework === 'ATT&CK Enterprise';

/** Registry metadata is checked independently of its approval-filtered view, so an invalid duplicate cannot hide. */
export async function loadFrameworkDictionary(read: FrameworkPage): Promise<FrameworkDictionary> {
  const versions = approved(await pages(read, frameworkSchema.versions, true));
  const active = new Map(versions.map(version => [version.rowId, version]));
  const staged: { row: FrameworkRow; schema: Schema; entry: FrameworkReference }[] = [];
  const unique = new Set<string>();
  for (const [key, kind, idField, nameField] of catalogs) {
    if (!versions.some(version => applies(key, version.baseline.framework))) continue;
    const schema = frameworkSchema[key];
    for (const row of await pages(read, schema)) {
      const versionIds = linkIds(cell(row, schema, 'Framework Version'));
      const version = versionIds.length === 1 ? active.get(versionIds[0]) : undefined;
      if (!version || !applies(key, version.baseline.framework)) throw invalid();
      const id = text(cell(row, schema, idField)), name = text(cell(row, schema, nameField));
      const identity = `${version.baseline.key}:${kind}:${id}`;
      const pattern = kind === 'phase' ? /^P\d{2}$/ : kind === 'tactic' ? (version.baseline.framework === 'ATT&CK Enterprise' ? /^TA\d{4}$/ : /^TA\d{2}$/) : kind === 'countermeasure' ? /^C\d{5}$/ : kind === 'mitigation' ? /^M\d{4}$/ : /^T\d{4}(?:\.\d{3})?$/;
      if (!pattern.test(id) || !name || unique.has(identity)) throw invalid();
      unique.add(identity);
      const entry: FrameworkReference = {
        framework: version.baseline.framework, version: version.baseline.version, kind, id, name,
        summary: short(cell(row, schema, 'Analyst Summary') || cell(row, schema, 'Description')),
        sourceUrl: text(cell(row, schema, 'Source URL')),
      };
      const platforms = cell(row, schema, 'Platforms');
      if (Array.isArray(platforms)) entry.platforms = platforms.filter((item): item is string => typeof item === 'string');
      const scope = short(cell(row, schema, 'Source Scope'));
      if (scope) entry.sourceScope = scope;
      const unresolved = text(cell(row, schema, 'Unresolved Technique IDs'));
      if (unresolved) entry.unresolvedSourceIds = unresolved.split(/[,;\s]+/).filter(Boolean);
      staged.push({ row, schema, entry });
    }
  }
  for (const version of versions) if (staged.filter(item => item.entry.framework === version.baseline.framework).length !== version.count) throw invalid();
  const byId = new Map(staged.map(item => [item.row.id, item.entry]));
  for (const item of staged) {
    for (const name of ['Parent Technique', 'Tactic', 'Tactics', 'Tactic / Phase', 'Phase']) {
      for (const id of linkIds(cell(item.row, item.schema, name))) {
        const target = byId.get(id);
        if (!target || target.framework !== item.entry.framework || target.version !== item.entry.version) throw invalid();
      }
    }
    const resolve = (...names: string[]) => [...new Set(names.flatMap(name => linkIds(cell(item.row, item.schema, name))).flatMap(id => byId.get(id)?.id ?? []))].sort();
    const parents = resolve('Parent Technique'); if (parents.length > 1) throw invalid();
    if (parents[0]) item.entry.parentId = parents[0];
    const tactics = resolve('Tactic', 'Tactics', 'Tactic / Phase'); if (tactics.length) item.entry.tacticIds = tactics;
    const phases = resolve('Phase'); if (phases.length) item.entry.phaseIds = phases;
    const related = resolve('Countermeasures', 'Counters Techniques', 'Mitigations', 'Mitigates'); if (related.length) item.entry.relatedIds = related;
  }
  // An activation during the load must not mix two releases in one session.
  if (versions.length && JSON.stringify(approved(await pages(read, frameworkSchema.versions, true))) !== JSON.stringify(versions)) throw invalid();
  return {
    revision: 'framework-reference-v1', fetchedAt: new Date().toISOString(), baselines: versions.map(version => version.baseline),
    records: staged.map(item => item.entry), awaitingActivation: frameworks.filter(framework => !versions.some(version => version.baseline.framework === framework)),
  };
}
