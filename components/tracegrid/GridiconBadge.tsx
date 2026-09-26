'use client';

import type { GridiconHandoffBlock } from '@/lib/tracegrid/vader/gridicon-handoff';

/**
 * Read-only visualisation of a GRIDICON measurement.  Renders beside the
 * validated quotation and its source; it does not itself decide, judge, or
 * search.  Per docs/governance/gridicon-lock.md this component must not
 * expose framework_category as evidence or confidence in the doctrinal sense.
 */
export function GridiconBadge({ gridicon }: { gridicon?: GridiconHandoffBlock | null }) {
  if (!gridicon) return null;
  const { polarity, framework_category, confidence, language, cross_cultural_group, activated_tokens } = gridicon;
  const compoundLabel = polarity.compound > 0 ? '+' + polarity.compound.toFixed(4) : polarity.compound.toFixed(4);
  return (
    <section
      aria-label="GRIDICON measurement"
      className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-3 text-xs text-slate-700 dark:text-slate-200 space-y-2"
    >
      <header className="flex items-center justify-between gap-3">
        <div className="font-medium text-slate-800 dark:text-slate-100">GRIDICON measurement</div>
        <div className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Language {language}
        </div>
      </header>
      <dl className="grid grid-cols-4 gap-2">
        <div>
          <dt className="text-[10px] uppercase text-slate-500 dark:text-slate-400">neg</dt>
          <dd className="font-mono">{polarity.neg.toFixed(3)}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-slate-500 dark:text-slate-400">neu</dt>
          <dd className="font-mono">{polarity.neu.toFixed(3)}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-slate-500 dark:text-slate-400">pos</dt>
          <dd className="font-mono">{polarity.pos.toFixed(3)}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase text-slate-500 dark:text-slate-400">compound</dt>
          <dd className="font-mono">{compoundLabel}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center rounded-full border border-slate-300 dark:border-slate-600 px-2 py-0.5 font-mono text-[11px]">
          {framework_category}
        </span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          confidence {confidence.toFixed(3)}
        </span>
        {cross_cultural_group && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            bucket {cross_cultural_group.bucket} · {cross_cultural_group.peer_languages.length} peer languages
          </span>
        )}
      </div>
      {activated_tokens.length > 0 && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Activated tokens: {activated_tokens.slice(0, 6).join(', ')}
          {activated_tokens.length > 6 ? ` (+${activated_tokens.length - 6})` : ''}
        </div>
      )}
      <p className="text-[10px] italic text-slate-500 dark:text-slate-400 leading-snug">
        Measurement only. Not evidence, not intent, not confidence in the doctrinal sense. See{' '}
        <span className="underline">docs/governance/gridicon-lock.md</span>.
      </p>
    </section>
  );
}
