import { dashboardSourceGroups } from '@/lib/tracegrid/dashboard/source-category';
import { signalTheme } from '../signal-presentation';

export default function GlobeSignalLegend() {
  return <section aria-label="Source type legend" className="globe-legend !block !max-w-[calc(100%-28px)] !bg-slate-950/90 !text-slate-300 backdrop-blur-sm">
    <div className="mb-2 font-mono text-[8px] uppercase tracking-[.15em] text-slate-400">Source types</div>
    <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-[9px] sm:grid-cols-3">
      {dashboardSourceGroups.map(([group, label]) => <li key={group} className="flex items-center gap-2"><span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${signalTheme(group).dot}`} />{label}</li>)}
      <li className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border-2 border-white/80" />Hotspot · 2+ signals</li>
    </ul>
    <p className="mt-2 max-w-[340px] text-[8px] leading-4 text-slate-500">Larger rings show more signals. White rings combine source types. Colors indicate medium, not severity.</p>
  </section>;
}
