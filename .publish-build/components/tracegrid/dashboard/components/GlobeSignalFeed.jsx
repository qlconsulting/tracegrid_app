import { useMemo } from 'react';
import { Radio, ArrowUpRight, LocateFixed } from 'lucide-react';
import { dashboardSourceUrl } from '@/lib/tracegrid/dashboard/source-category';
import { recentSignals, signalTheme, signalTime } from '../signal-presentation';

export default function GlobeSignalFeed({ signals, connection, filtered, onSelect, expanded = false }) {
  const recent = useMemo(() => recentSignals(connection === 'connected' ? signals : []), [signals, connection]);
  const visible = recent.slice(0, 50);
  const reading = connection === 'connecting';
  return <aside aria-label="Live source signals" className={`signal-feed flex max-h-[632px] min-h-0 flex-col border-t border-slate-800 bg-[#0b0b13] text-slate-300 @min-[850px]/globe:border-l @min-[850px]/globe:border-t-0 ${expanded ? '@min-[850px]/globe:h-dvh @min-[850px]/globe:max-h-dvh' : ''}`}>
    <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 px-4 py-4">
      <div><p className="mb-1 font-mono text-[8px] uppercase tracking-[.18em] text-violet-400">Current mission</p><h3 className="text-sm font-semibold text-slate-100">Live source signals</h3></div>
      <span className="mt-1 flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-wider text-slate-400"><Radio size={12} aria-hidden="true" />{reading ? 'Loading' : connection === 'connected' ? 'Live' : 'Idle'}</span>
    </header>
    <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-3 font-mono text-[9px] text-slate-500"><span>{filtered ? 'Filtered map signals' : 'Mapped source signals'}</span><span aria-live="polite" aria-atomic="true">{recent.length} received</span></div>
    <div className="max-h-[480px] min-h-0 flex-1 overflow-y-auto overscroll-contain @min-[850px]/globe:max-h-none" tabIndex={0} aria-label="Signal feed entries">
      {visible.length ? <ol className="space-y-2 px-3 pb-4">
        {visible.map(signal => {
          const theme = signalTheme(signal.sourceGroup), url = dashboardSourceUrl(signal.sourceUrl);
          return <li key={signal.id} data-signal-id={signal.id} className={`rounded-md border border-slate-800/80 border-l-2 ${theme.border} bg-white/[.02] px-3 py-3`}>
            <div className={`mb-2 flex items-center gap-1.5 text-[9px] ${theme.text}`}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${theme.dot}`} />{theme.label}</div>
            <p className="break-words text-[11px] font-semibold leading-5 text-slate-100">{signal.source || 'Recorded source'}</p>
            <p className="mt-1 break-words text-[10px] leading-4 text-slate-400">{signal.label || 'Source-reported location'}</p>
            <p className="mt-2 font-mono text-[8px] leading-4 text-slate-500">Collected <time dateTime={Number.isFinite(Date.parse(signal.timestamp)) ? signal.timestamp : undefined}>{signalTime(signal.timestamp)}</time></p>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[9px]">
              <button type="button" onClick={() => onSelect(signal)} className="inline-flex items-center gap-1 text-slate-400 hover:text-white focus-visible:outline focus-visible:outline-violet-300"><LocateFixed size={11} aria-hidden="true" />Inspect cluster</button>
              {url ? <a href={url} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${theme.text} hover:underline focus-visible:outline focus-visible:outline-violet-300`}>Open source<ArrowUpRight size={11} aria-hidden="true" /></a> : <span className="text-slate-500">No source link</span>}
            </div>
          </li>;
        })}
      </ol> : <p className="px-4 py-8 text-xs leading-6 text-slate-500">{reading ? 'Reading current mission signals…' : connection !== 'connected' ? 'Signals will appear when this session has an active mission.' : filtered ? 'No recorded signals match the selected source types.' : 'Waiting for the first mapped source signal.'}</p>}
    </div>
    <footer className="shrink-0 border-t border-slate-800 px-4 py-3 text-[9px] leading-4 text-slate-500">{recent.length > visible.length ? `Showing the latest ${visible.length} of ${recent.length} signals. ` : ''}Newest collection first. Source claims remain subject to validation.</footer>
  </aside>;
}
