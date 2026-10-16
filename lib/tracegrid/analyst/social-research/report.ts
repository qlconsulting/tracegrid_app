import 'server-only';
import { renderWorkspaceBriefing, type RenderedReport, type ReportSource } from '@/lib/tracegrid/deliverable-export';
import { validateFormattedReport, type ExpectedDeliverable, type FormattedReport } from '@/lib/tracegrid/deliverables';
import { evidenceCorpus, type Brief, type BriefClaim, type BriefEvidence } from './brief';
import { DEPTH_LABELS, platformName, researchSubject, type SocialResearchRequest } from './contract';

/*
 * The audited research in the TraceGrid Report Standard (owner direction, 2026-10-16: "The output from Local Try should be
 * formatted to the TraceGrid Governed Report standard"). Laid out as a White Paper: its essential Context, Key findings and
 * Analysis, then the supplemental posts, the creative brief a deep run adds, Open questions, and Method and coverage.
 * Every section cites the sources it rests on. A statement the standard's integrity checks refuse (a figure or marking
 * the collected sources do not carry) is withheld and counted, never reworded into something the sources did not say.
 * The locked renderer draws the frame on the server and the run issues the result as a protected PDF; the browser never
 * receives this markup.
 */

type Section = FormattedReport['sections'][number];
export const REPORT_FORMAT: ExpectedDeliverable = { format: 'White Paper', specifics: '' };
export const DELIVERABLE_NAME = 'Social Research Brief';
export const SOURCE_REPORTED = 'Quantities in this section are source-reported and not independently verified.';
export const SOCIAL_ONLY = 'Seen only in social posts; unconfirmed.';
const STATUS_LABEL: Record<BriefClaim['status'], string> = { supported: 'Quoted in a cited source', disputed: 'Disputed by a cited source', unverified: 'Unverified' };
const ESSENTIAL = ['Context', 'Key findings', 'Analysis'] as const;
const CREATIVE_HEADINGS: Record<string, string> = { Hook: 'Hooks', 'Platform copy': 'Platform copy', 'Carousel slide': 'Carousel slides', 'Video shot list': 'Video shot lists', 'Test hypothesis': 'Test hypotheses' };

export type Built = { report: FormattedReport; sources: ReportSource[]; gaps: string[]; withheld: number };

const clip = (value: string, max: number) => { const text = value.replace(/\s+/g, ' ').trim(); return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`; };
/** Text the analyst typed, or a source carried, with its brackets made plain so nothing in it reads as a citation. */
const plain = (value: string) => value.replace(/\[/g, '(').replace(/\]/g, ')');
/** Like plain, but the report's own citations ([S1]) stay citations. */
const keepCites = (value: string) => plain(value.replace(/\[(S\d{1,3})\]/g, '\u0001$1\u0002')).replace(/\u0001(S\d{1,3})\u0002/g, '[$1]');
const cites = (ids: readonly string[]) => ids.length ? ` ${ids.map(id => `[${id}]`).join('')}` : '';
/** A line's own citations, so its text keeps them and the section does not repeat them. */
const inline = (text: string) => [...text.matchAll(/\[(S\d{1,3})\]/g)].map(match => match[1]);

function sectionPasses(section: Section, ids: ReadonlySet<string>, corpus: string): boolean {
  const any = [...ids][0];
  if (!any) return false;
  const filler = (title: string): Section => ({ title, content: '.', evidenceIds: [any] });
  const own = { ...section, evidenceIds: section.evidenceIds.length ? section.evidenceIds : [any] };
  const essentials = ESSENTIAL.map(title => title === section.title ? own : filler(title));
  const sections = (ESSENTIAL as readonly string[]).includes(section.title) ? essentials : [...essentials, own];
  try { validateFormattedReport(REPORT_FORMAT, { format: REPORT_FORMAT.format, sections }, new Set(ids), corpus); return true; } catch { return false; }
}

/** A section as the standard's checks allow it: whole, marked source-reported, or with the lines they refuse withheld. */
function enforce(section: Section, ids: ReadonlySet<string>, corpus: string, essential: boolean): { section: Section | null; withheld: number } {
  if (sectionPasses(section, ids, corpus)) return { section, withheld: 0 };
  const marked = { ...section, content: `${section.content}\n${SOURCE_REPORTED}` };
  if (sectionPasses(marked, ids, corpus)) return { section: marked, withheld: 0 };
  let withheld = 0;
  const lines = section.content.split('\n').filter(line => {
    if (!line.trim()) return true;
    const ok = sectionPasses({ ...section, content: line }, ids, corpus) || sectionPasses({ ...section, content: `${line}\n${SOURCE_REPORTED}` }, ids, corpus);
    if (!ok) withheld++;
    return ok;
  });
  let content = lines.join('\n').trim();
  if (content && !sectionPasses({ ...section, content }, ids, corpus)) content = `${content}\n${SOURCE_REPORTED}`;
  if (!content || !sectionPasses({ ...section, content }, ids, corpus)) {
    if (!essential) return { section: null, withheld };
    return { section: { ...section, content: 'No statement here passed the TraceGrid Report Standard\'s integrity checks; see the gaps and limitations.' }, withheld };
  }
  return { section: { ...section, content }, withheld };
}

const socialOnly = (claim: BriefClaim, byId: ReadonlyMap<string, BriefEvidence>) => claim.evidenceIds.length > 0 && claim.evidenceIds.every(id => byId.get(id)?.social);
function claimLine(claim: BriefClaim, byId: ReadonlyMap<string, BriefEvidence>) {
  const quote = claim.quotes[0] ? ` — “${plain(clip(claim.quotes[0], 240))}”` : '';
  return `- **${STATUS_LABEL[claim.status]}:** ${plain(claim.text.replace(/\[(S\d{1,3})\]/g, ''))}${quote}${cites(claim.evidenceIds)}${socialOnly(claim, byId) ? ` ${SOCIAL_ONLY}` : ''}`;
}
const confidence = (brief: Brief): FormattedReport['confidence'] => {
  const solid = brief.claims.some(claim => claim.status === 'supported' && claim.evidenceIds.some(id => !brief.evidence.find(item => item.id === id)?.social));
  return solid
    ? { level: 'Moderate', basis: 'It rests on excerpts of the cited sources, which TraceGrid did not read in full, and on claims those excerpts quote. A claim stays unconfirmed until a source outside social media confirms it.' }
    : { level: 'Low', basis: 'It rests on social posts, or on claims the cited excerpts do not establish. A social post settles nothing on its own.' };
};

/**
 * The research as a TraceGrid Report Standard report, with its sources and the frame's gaps and limitations. Pure: the
 * caller renders it and issues the PDF. Throws when the research left no source to cite.
 */
export function socialResearchReport(input: { request: SocialResearchRequest; brief: Brief; supplemental: readonly BriefEvidence[] }): Built {
  const { request, brief } = input;
  const evidence = [...brief.evidence, ...input.supplemental];
  if (!evidence.length) throw new Error('No source to cite.');
  const ids = new Set(evidence.map(item => item.id)), byId = new Map(evidence.map(item => [item.id, item]));
  const research = brief.evidence.map(item => item.id), supplemental = input.supplemental.map(item => item.id), all = evidence.map(item => item.id);
  const corpus = evidenceCorpus({ evidence });
  const subject = researchSubject(request), place = platformName(request.platform);
  const socialCount = evidence.filter(item => item.social).length;

  // 01 Context: what was asked and what the research collected.
  const context = [
    request.mode === 'discover' ? `The analyst asked for public ${place === 'the public web' ? 'web and social' : place} discussion of: “${plain(clip(request.query ?? '', 400))}”.` : `The analyst asked for the public content at ${plain(subject)} (${request.platform === 'web' ? 'a web page' : place}) and how it is received.`,
    `- Depth: ${DEPTH_LABELS[request.depth]}${request.depth === 'deep' && brief.followUps.length ? `, with ${brief.followUps.length === 1 ? 'one follow-up search' : `${brief.followUps.length} follow-up searches`}` : ''}.`,
    `- Collected: ${research.length} public ${research.length === 1 ? 'source' : 'sources'} from the research${supplemental.length ? ` and ${supplemental.length} supplemental ${supplemental.length === 1 ? 'post' : 'posts'}` : ''}; ${socialCount === evidence.length ? 'all of them social posts' : socialCount ? `${socialCount} of them social posts` : 'none of them social posts'}.`,
    ...(brief.quality.coverage ? [`- Coverage: ${plain(brief.quality.coverage)}.`.replace(/\.\.$/, '.')] : []),
  ].join('\n');

  // 02 Key findings: the brief's summary and its own sections, else its claims, else what the sources say.
  const findingLines: string[] = [];
  if (brief.summary) findingLines.push(keepCites(brief.summary));
  let lastSection = '', uncited = false;
  for (const finding of brief.findings) {
    if (finding.section !== lastSection) { findingLines.push(`**${plain(finding.section)}**`); lastSection = finding.section; }
    const own = inline(finding.text), extra = finding.evidenceIds.filter(id => !own.includes(id));
    const text = keepCites(finding.text);
    if (!own.length && !extra.length) uncited = true;
    findingLines.push(`- ${text}${cites(extra)}`);
  }
  if (!brief.summary && !brief.findings.length) {
    if (brief.claims.length) for (const claim of [...brief.claims].sort((a, b) => (b.status === 'supported' ? 1 : 0) - (a.status === 'supported' ? 1 : 0)).slice(0, 8)) findingLines.push(claimLine(claim, byId));
    else for (const item of brief.evidence.slice(0, 8)) findingLines.push(`- ${plain(item.publisher)}: ${plain(clip(item.excerpt || item.title, 300))}${cites([item.id])}${item.social ? ` ${SOCIAL_ONLY}` : ''}`);
  }
  if (uncited) findingLines.push('Findings without a citation summarize the research across its sources; they are not tied to one source.');
  const findingIds = [...new Set(findingLines.flatMap(inline))];

  // 03 Analysis: every claim with its standing.
  const order: BriefClaim['status'][] = ['supported', 'disputed', 'unverified'];
  const claims = [...brief.claims].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const analysis = claims.length
    ? ['Each claim the collected sources carry, with its standing. A quoted source shows the text appears there, not that it is true; a social post settles nothing on its own.', ...claims.slice(0, 40).map(claim => claimLine(claim, byId))].join('\n')
    : 'The research did not single out claims to assess. The key findings above rest on the sources listed.';
  const claimIds = [...new Set(claims.flatMap(claim => claim.evidenceIds))];

  const sections: Section[] = [
    { title: 'Context', content: context, evidenceIds: all.slice(0, 200) },
    { title: 'Key findings', content: findingLines.join('\n') || 'The research returned sources but no findings of its own; see the analysis and the sources.', evidenceIds: (findingIds.length ? findingIds : research.length ? research : all).slice(0, 200) },
    { title: 'Analysis', content: analysis, evidenceIds: (claimIds.length ? claimIds : research.length ? research : all).slice(0, 200) },
  ];
  if (supplemental.length) sections.push({
    title: 'Supplemental social posts',
    content: ['Public posts TraceGrid\'s social collector added after the Mission Conductor\'s review. Each shows what was said and by whom, not that it is true.', ...input.supplemental.map(item => `- ${plain(item.publisher)}${item.date ? `, ${item.date.slice(0, 10)}` : ''}: “${plain(clip(item.excerpt, 280))}”${cites([item.id])}`)].join('\n'),
    evidenceIds: supplemental,
  });
  if (request.depth === 'deep' && brief.creative.length && research.length) {
    const kinds = [...new Set(brief.creative.map(item => item.kind))];
    sections.push({
      title: 'Creative development',
      content: ['Ideas from the research\'s creative pass, kept where they bear on how the subject is messaged to its audiences. They are plans only: nothing was captured, rendered, published or measured, and each line should be checked against its sources before it is used.', ...kinds.flatMap(kind => [`**${CREATIVE_HEADINGS[kind] ?? kind}**`, ...brief.creative.filter(item => item.kind === kind).map(item => `- ${plain(item.text)}`)])].join('\n'),
      evidenceIds: research.slice(0, 200),
    });
  }
  const open = [...brief.gaps.map(gap => `- ${plain(gap)}`), ...claims.filter(claim => claim.status !== 'supported').slice(0, 8).map(claim => `- Confirm or refute: ${plain(claim.text.replace(/\[(S\d{1,3})\]/g, ''))}${cites(claim.evidenceIds)}`)];
  if (open.length) sections.push({ title: 'Open questions', content: open.join('\n'), evidenceIds: (claims.filter(claim => claim.status !== 'supported').flatMap(claim => claim.evidenceIds).length ? [...new Set(claims.filter(claim => claim.status !== 'supported').flatMap(claim => claim.evidenceIds))] : research.length ? research : all).slice(0, 200) });
  sections.push({
    title: 'Method and coverage',
    content: [
      `- Collection: public ${place === 'the public web' ? 'web and social' : place} sources were collected for the inquiry${request.depth === 'deep' ? ', then up to two follow-up searches and a creative pass were run' : ''}.`,
      ...(request.depth === 'deep' && brief.followUps.length ? [`- Follow-up searches: ${brief.followUps.map(query => `“${plain(query)}”`).join('; ')}.`] : []),
      ...(request.depth === 'deep' && brief.creativeStatus === 'unavailable' ? ['- The creative pass did not finish; the brief is complete without it.'] : []),
      '- Review: the Mission Conductor kept what bears on the inquiry and left out irrelevant or unsupported material before any supplemental posts were added.',
      '- Reading: sources are read as the excerpts the research collected, not in full. Reach and engagement figures are source-reported; missing metrics are not estimated, and followers are not treated as views.',
      ...(brief.quality.mode ? [`- Research mode: ${plain(brief.quality.mode)}.`.replace(/\.\.$/, '.')] : []),
    ].join('\n'),
    evidenceIds: all.slice(0, 200),
  });

  let withheld = 0;
  const kept = sections.flatMap(section => {
    const result = enforce(section, ids, corpus, (ESSENTIAL as readonly string[]).includes(section.title));
    withheld += result.withheld;
    return result.section ? [result.section] : [];
  });

  const title = request.mode === 'discover' ? plain(clip(request.query ?? 'Social research', 140)) : `Public content at ${plain(clip(subject, 120))}`;
  const header: Partial<FormattedReport> = {
    deliverableName: DELIVERABLE_NAME, title,
    focus: request.mode === 'discover' ? `What public ${place === 'the public web' ? 'web and social' : place} sources say about the inquiry, and how far it holds up` : `What the collected ${place === 'the public web' ? 'page' : `${place} content`} says and how it is received`,
    bottomLine: plain(clip(brief.summary.replace(/\[(S\d{1,3})\]/g, '') || brief.claims.find(claim => claim.status === 'supported')?.text || brief.findings[0]?.text || `The research collected ${evidence.length} public ${evidence.length === 1 ? 'source' : 'sources'}; the key findings and the analysis set out what they show.`, 900)),
    confidence: confidence({ ...brief, evidence }),
  };
  let report: FormattedReport = { format: REPORT_FORMAT.format, ...header, sections: kept };
  try { validateFormattedReport(REPORT_FORMAT, report, ids, corpus); }
  catch {
    // The header alone failed (a figure in the bottom line the sources do not carry): it falls back to plain wording.
    withheld++;
    report = { ...report, bottomLine: `The research collected ${evidence.length} public ${evidence.length === 1 ? 'source' : 'sources'}; the key findings and the analysis set out what they show.` };
    validateFormattedReport(REPORT_FORMAT, report, ids, corpus);
  }

  const used = new Set(kept.flatMap(section => [...section.evidenceIds, ...inline(section.content)]));
  const sources: ReportSource[] = evidence.filter(item => used.has(item.id)).map(item => ({
    id: item.id, url: item.url, publisher: item.publisher, title: item.title, ...(item.date ? { date: item.date.slice(0, 10) } : {}),
    status: item.origin === 'supplemental' ? 'Supplemental post · unconfirmed' : item.social ? 'Social post · unconfirmed' : 'Excerpt collected by the research',
  }));
  const gaps = [
    ...(withheld ? [`${withheld} ${withheld === 1 ? 'statement was' : 'statements were'} withheld because ${withheld === 1 ? 'it states' : 'they state'} a figure or marking the collected sources do not carry.`] : []),
    ...brief.quality.limitations.map(plain).slice(0, 8),
    'Claims stay unconfirmed until a source outside social media confirms them; this report does not independently fact-check them.',
  ];
  return { report, sources, gaps, withheld };
}

export function renderSocialResearchReport(built: Built, generatedAt: string): RenderedReport {
  return renderWorkspaceBriefing({ result: { formattedReport: built.report, title: built.report.title ?? 'Social Research', summary: '', gaps: built.gaps } as never, generatedAt }, built.sources, { statusLabel: 'Draft · analyst review required', revision: generatedAt });
}
