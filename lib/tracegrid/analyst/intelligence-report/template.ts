/**
 * Intelligence Information Report (IIR) in the CIA information report format:
 * report heading, country, subject, date of information, place and date
 * acquired, source, summary, numbered text and field comment, carried under
 * an "unevaluated information" caveat. TraceGrid handles unclassified,
 * open-source material only, so the classification line is fixed.
 */
export const IIR_CLASSIFICATION = 'UNCLASSIFIED';
export const IIR_TITLE = 'INTELLIGENCE INFORMATION REPORT';
export const IIR_CAVEAT = 'THIS IS UNEVALUATED INFORMATION';

export const IIR_RELIABILITY = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export const IIR_CREDIBILITY = ['1', '2', '3', '4', '5', '6'] as const;

export type IirLineField = 'reportNumber' | 'dateDistributed' | 'country' | 'subject' | 'dateOfInformation' | 'placeAndDateAcquired';
export type IirBlockField = 'source' | 'summary' | 'fieldComment' | 'references';
export type IirGradeField = 'sourceReliability' | 'informationCredibility';
export type IirFieldKey = IirLineField | IirBlockField | IirGradeField | 'text';
export type IirDraft = Record<IirLineField | IirBlockField | IirGradeField, string> & { text: string[] };

export type IirFieldSpec = { key: IirFieldKey; label: string; kind: 'line' | 'block' | 'grade' | 'paragraphs'; guidance: string; options?: readonly string[] };
export const IIR_FIELDS: readonly IirFieldSpec[] = [
  { key: 'reportNumber', label: 'Report number', kind: 'line', guidance: 'Your own report reference, if you use one.' },
  { key: 'dateDistributed', label: 'Date distributed', kind: 'line', guidance: 'The date this report is released, YYYY-MM-DD.' },
  { key: 'country', label: 'Country', kind: 'line', guidance: 'The country or countries the information concerns.' },
  { key: 'subject', label: 'Subject', kind: 'line', guidance: 'One line naming what the report is about.' },
  { key: 'dateOfInformation', label: 'Date of information', kind: 'line', guidance: 'When the reported events happened, as the source states it.' },
  { key: 'placeAndDateAcquired', label: 'Place and date acquired', kind: 'line', guidance: 'Where and when the information was obtained.' },
  { key: 'source', label: 'Source', kind: 'block', guidance: 'Who or what the source is and how it had access to the information.' },
  { key: 'sourceReliability', label: 'Source reliability', kind: 'grade', options: IIR_RELIABILITY, guidance: 'A reliable to E unreliable; F when reliability cannot be judged.' },
  { key: 'informationCredibility', label: 'Information credibility', kind: 'grade', options: IIR_CREDIBILITY, guidance: '1 confirmed to 5 improbable; 6 when truth cannot be judged.' },
  { key: 'summary', label: 'Summary', kind: 'block', guidance: 'Two or three sentences with the key information.' },
  { key: 'text', label: 'Text', kind: 'paragraphs', guidance: 'Numbered paragraphs reporting the information, each attributed to the source.' },
  { key: 'fieldComment', label: 'Field comment', kind: 'block', guidance: "The reporter's context and caveats, kept apart from what the source said." },
  { key: 'references', label: 'References', kind: 'block', guidance: 'Related reports or collection requirements.' },
];

export function emptyIirDraft(today = new Date().toISOString().slice(0, 10)): IirDraft {
  return { reportNumber: '', dateDistributed: today, country: '', subject: '', dateOfInformation: '', placeAndDateAcquired: '', source: '', sourceReliability: '', informationCredibility: '', summary: '', text: [], fieldComment: '', references: '' };
}

export type IirUpdates = Partial<IirDraft>;

/** Applies the assistant's proposed values. Fields the analyst edited stay as the analyst wrote them. */
export function applyIirUpdates(draft: IirDraft, updates: IirUpdates, analystFields: ReadonlySet<IirFieldKey>): { draft: IirDraft; applied: IirFieldKey[] } {
  const next: IirDraft = { ...draft, text: [...draft.text] }, applied: IirFieldKey[] = [];
  for (const spec of IIR_FIELDS) {
    const value = updates[spec.key];
    if (value === undefined || analystFields.has(spec.key)) continue;
    if (spec.key === 'text') {
      if (!Array.isArray(value)) continue;
      next.text = value.map(item => item.trim()).filter(Boolean);
    } else {
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      if (spec.options && trimmed && !spec.options.includes(trimmed)) continue;
      (next as Record<string, unknown>)[spec.key] = trimmed;
    }
    applied.push(spec.key);
  }
  return { draft: next, applied };
}

export function iirMarkdown(draft: IirDraft): string {
  const line = (label: string, value: string) => `${label}: ${value.trim() || 'Not stated'}`;
  const grades = [draft.sourceReliability && `source reliability ${draft.sourceReliability}`, draft.informationCredibility && `information credibility ${draft.informationCredibility}`].filter(Boolean).join(', ');
  return [
    IIR_CLASSIFICATION, '', IIR_TITLE, IIR_CAVEAT, '',
    line('REPORT NO', draft.reportNumber), line('DATE DISTRIBUTED', draft.dateDistributed), line('COUNTRY', draft.country), line('SUBJECT', draft.subject),
    line('DATE OF INFORMATION', draft.dateOfInformation), line('PLACE AND DATE ACQUIRED', draft.placeAndDateAcquired),
    `${line('SOURCE', draft.source)}${grades ? ` (${grades})` : ''}`, '',
    line('SUMMARY', draft.summary), '',
    'TEXT:', ...(draft.text.length ? draft.text.map((paragraph, index) => `${index + 1}. ${paragraph}`) : ['Not stated']), '',
    line('FIELD COMMENT', draft.fieldComment), line('REFERENCES', draft.references), '',
    IIR_CLASSIFICATION,
  ].join('\n');
}
