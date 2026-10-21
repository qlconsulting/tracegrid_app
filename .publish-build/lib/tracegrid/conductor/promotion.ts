import type { ConductorRun } from './contracts';
import type { EvidenceGovernance } from '../source-governance';

type Result = NonNullable<ConductorRun['result']>;
type Finding = { evidenceId: string; quote: string; governance?: EvidenceGovernance };
type Reviewed = Result['evidence'][number];
const retired = new Set(['Superseded', 'Contradicted', 'Rejected']);
const failedValidation = new Set(['Contradicted', 'Rejected', 'Not Validated']);

/** Later validation replaces a claim the mission already published. The evidence row stays for provenance. */
export function promoteMissionIntelligence(input: { result?: Result; findings: Finding[]; evidence: Reviewed[]; features: string[]; generatedAt: string }): Result {
  const findings = new Map(input.findings.map(item => [item.evidenceId, item]));
  const evidence = input.evidence.map(item => {
    const governance = findings.get(item.id)?.governance ?? item.governance;
    return governance ? { ...item, governance } : item;
  });
  const superseded = new Set<string>();
  for (const item of evidence) {
    const governance = item.governance;
    if (!governance) continue;
    if (retired.has(governance.evidenceStatus) || failedValidation.has(governance.validationStatus)) superseded.add(item.id);
    for (const other of evidence) if (other.id !== item.id && governance.contradictionStatus?.includes(other.id)) superseded.add(other.id);
  }
  for (const item of evidence) if (superseded.has(item.id) && item.governance) item.governance = { ...item.governance, evidenceStatus: 'Superseded' };
  const current = evidence.filter(item => !superseded.has(item.id));
  const claim = (item: Reviewed) => findings.get(item.id)?.governance?.claim || findings.get(item.id)?.quote || item.governance?.claim || item.text;
  const correction = current.map(claim).filter(Boolean).join('\n\n').slice(0, 12000);
  const replace = (content: string) => {
    let next = content;
    for (const item of evidence) if (superseded.has(item.id)) {
      const prior = claim(item);
      if (prior && next.includes(prior)) next = next.replaceAll(prior, correction || 'This claim was withdrawn after later validation.');
    }
    const trimmed = next.replace(/\n{3,}/g, '\n\n').trim();
    return trimmed || correction || content;
  };
  const cite = (ids: string[]) => {
    const kept = ids.filter(id => !superseded.has(id));
    return kept.length ? kept : current.map(item => item.id);
  };
  const previous = input.result;
  const sections = previous?.sections.length ? previous.sections.map(section => ({ ...section, content: replace(section.content).slice(0, 64000), evidenceIds: cite(section.evidenceIds) })) : input.features.map(feature => ({ feature, title: feature, content: correction || 'Validated intelligence is pending.', evidenceIds: current.map(item => item.id) }));
  const formatted = previous?.formattedReport ? { ...previous.formattedReport, sections: previous.formattedReport.sections.map(section => ({ ...section, content: replace(section.content).slice(0, 8000) || correction.slice(0, 8000) || section.content, evidenceIds: cite(section.evidenceIds) })) } : undefined;
  const gaps = [...(previous?.gaps ?? [])];
  for (const id of superseded) {
    const note = `Evidence ${id} was superseded after later validation.`;
    if (!gaps.includes(note)) gaps.push(note);
  }
  const changed = !previous || previous.summary !== (correction || previous.summary) || JSON.stringify(previous.sections) !== JSON.stringify(sections) || JSON.stringify(previous.evidence) !== JSON.stringify(evidence);
  return {
    ...(formatted ? { formattedReport: formatted } : {}),
    summary: (correction || previous?.summary || 'Validated intelligence is pending.').slice(0, 64000),
    sections: sections.slice(0, 40),
    evidence,
    gaps: gaps.slice(0, 100),
    qa: previous?.qa.status === 'passed' || previous?.qa.status === 'failed' ? previous.qa : { status: 'needs-review' },
    generatedAt: changed ? input.generatedAt : previous?.generatedAt ?? input.generatedAt,
  };
}
