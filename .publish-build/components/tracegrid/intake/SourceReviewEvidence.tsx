import type { Mission } from '@/lib/tracegrid/intelligence-types';
import { sourceReviewEvidence } from '@/lib/tracegrid/intake/source-review-evidence';
import { sourceCoverageNotice } from '@/lib/tracegrid/intake/source-content';

const labels = { who: 'Who', what: 'What', when: 'When', where: 'Where', why: 'Why' };

export function SourceReviewEvidence({ mission }: { mission: Mission }) {
  const evidence = sourceReviewEvidence(mission);
  if (!evidence) return null;
  const { review, cues, count, unmatchedCount } = evidence;
  const coverage = sourceCoverageNotice(mission.contentSource?.coverage);
  return <section aria-label="Source review evidence">
    <p className="mb-1 font-semibold text-violet-200">Source reviewed · {count} / 5 descriptors with source excerpts</p>
    <p>{review.summary}</p>
    <p className="mt-2">This count covers Who, What, When, Where and Why with excerpts matched to the supplied source text. It does not independently verify the source’s claims or measure mission readiness.</p>
    {coverage && <p className="mt-2 text-amber-200">{coverage}</p>}
    {unmatchedCount > 0 && <p role="status" className="mt-2 text-amber-200">{unmatchedCount} saved descriptor{unmatchedCount === 1 ? '' : 's'} could not be matched to the current source text and {unmatchedCount === 1 ? 'is' : 'are'} excluded from this count. Review the corresponding form suggestions before using them.</p>}
    <details className="mt-2">
      <summary className="cursor-pointer font-medium text-violet-300">Inspect source cues and excerpts</summary>
      <p className="mt-2">Each cue is a source-derived reading. Compare it with its excerpt below. Your edited form values remain separate and take priority.</p>
      <dl className="mt-3 space-y-3">
        {cues.map(({ key, cue, unmatched }) => <div key={key} className="border-l border-violet-400/30 pl-3">
          <dt className="font-semibold text-violet-200">{labels[key]}</dt>
          <dd className="min-w-0 whitespace-pre-wrap break-words">
            {cue ? <><p>{cue.value}</p><blockquote className="mt-1 text-slate-400">“{cue.quote}”</blockquote></> : <p className="text-slate-500">{unmatched ? 'Saved cue excluded: its source excerpt could not be confirmed.' : 'No source cue retained.'}</p>}
          </dd>
        </div>)}
      </dl>
    </details>
    {review.analysis ? <div className="mt-3 border-t border-violet-400/15 pt-3 text-violet-200">
      <p>{review.analysis.status === 'withheld'
        ? 'Mission Conductor subject expertise: withheld. The separate subject-support checks did not establish an expertise posture.'
        : `Mission Conductor subject expertise: ${review.analysis.domain}. This describes the analytical role, not verified source facts.`} This status is assessed separately from the source-cue count.</p>
      {review.analysis.augmentation === 'withheld' && <p className="mt-2">This source stays attached for validation. It was not copied into the form, and it is not factual merely because it was ingested.</p>}
      {Boolean(review.analysis.unsupportedClaims?.length) && <p className="mt-2">Unsupported claims: {review.analysis.unsupportedClaims!.length}, beginning “{review.analysis.unsupportedClaims![0].slice(0, 160)}”. You can still ask the workflow to examine them.</p>}
    </div> : <p className="mt-3 text-slate-500">Expertise status was not recorded for this source review.</p>}
  </section>;
}
