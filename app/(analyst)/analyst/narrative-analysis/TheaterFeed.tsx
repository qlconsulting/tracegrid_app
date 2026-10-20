'use client';

import { ArrowUpRight, FileText, Radio, Sparkles } from 'lucide-react';
import type { ScopeDataset } from '@/lib/tracegrid/narrative-analysis/data';
import type { AdLifecycle, WeeklyDiff } from '@/lib/tracegrid/narrative-analysis/types';

const PANEL = 'rounded-xl border border-[#252530] bg-[#0c0c13]';

const lifecycleClass = (lifecycle: AdLifecycle) =>
  lifecycle === 'Started' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
    : lifecycle === 'Scaling' ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
      : 'border-slate-500/30 bg-slate-500/10 text-slate-300';

const diffClass = (kind: WeeklyDiff['kind']) =>
  kind === 'new-hook' ? 'text-emerald-300' : kind === 'scaled' ? 'text-amber-300' : 'text-slate-400';
const diffLabel = (kind: WeeklyDiff['kind']) =>
  kind === 'new-hook' ? 'New hook' : kind === 'scaled' ? 'Scaling' : 'Discontinued';

function Meter({ label, value, tone }: { label: string; value: number; tone: 'risk' | 'trust' }) {
  const color = tone === 'risk'
    ? (value >= 66 ? 'bg-rose-400' : value >= 40 ? 'bg-amber-400' : 'bg-emerald-400')
    : (value >= 60 ? 'bg-violet-400' : value >= 40 ? 'bg-amber-400' : 'bg-rose-400');
  return (
    <div className={`${PANEL} p-3`}>
      <div className="flex items-center justify-between text-[11px] text-[#8d8d9b]"><span>{label}</span><span className="font-mono text-[#e7e7ef]">{value}</span></div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#1b1b24]"><div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
    </div>
  );
}

export function TheaterFeed({ dataset, onOpenGroundTruth }: { dataset: ScopeDataset; onOpenGroundTruth: (id: string) => void }) {
  const { creatives, diffs, baseline } = dataset;
  return (
    <div className="flex flex-col gap-4">
      {/* audience baseline metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Meter label="Narrative vulnerability" value={baseline.narrativeVulnerability} tone="risk" />
        <Meter label="Public credibility" value={baseline.publicCredibility} tone="trust" />
        <div className={`${PANEL} p-3`}>
          <div className="text-[11px] text-[#8d8d9b]">Monitored outlets</div>
          <div className="mt-1 font-mono text-lg text-[#e7e7ef]">{baseline.monitoredOutlets}</div>
        </div>
        <div className={`${PANEL} p-3`}>
          <div className="text-[11px] text-[#8d8d9b]">Active campaigns</div>
          <div className="mt-1 font-mono text-lg text-[#e7e7ef]">
            {baseline.activeCampaigns}
            <span className={`ml-1 text-xs ${baseline.weeklyChange >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{baseline.weeklyChange >= 0 ? '+' : ''}{baseline.weeklyChange}</span>
          </div>
        </div>
      </div>

      {/* weekly account diffs */}
      <section className={`${PANEL} p-4`}>
        <h2 className="mb-3 flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#8d8d9b]"><Sparkles className="size-3.5 text-violet-300" /> Weekly account diffs</h2>
        <ul className="flex flex-col gap-1.5">
          {diffs.length === 0 && <li className="text-xs text-[#626272]">No structural movement flagged this week.</li>}
          {diffs.map(diff => (
            <li key={diff.id}>
              <button type="button" onClick={() => onOpenGroundTruth(diff.groundTruthId)} className="group flex w-full items-start gap-3 rounded-lg border border-transparent px-2 py-1.5 text-left hover:border-[#30303a] hover:bg-white/[0.02]">
                <span className={`mt-0.5 shrink-0 font-mono text-[10px] uppercase tracking-wider ${diffClass(diff.kind)}`}>{diffLabel(diff.kind)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] text-[#d2d2df]">{diff.summary}</span>
                  <span className="text-[11px] text-[#626272]">{diff.outlet} · {diff.delta} · {diff.detectedAt}</span>
                </span>
                <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-[#626272] group-hover:text-violet-300" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* strategic theater feed */}
      <section className={`${PANEL} p-4`}>
        <h2 className="mb-3 flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#8d8d9b]">
          <Radio className="size-3.5 text-violet-300" /> Strategic theater feed
          <span className="ml-auto text-[10px] normal-case tracking-normal text-[#626272]">{creatives.length} creatives</span>
        </h2>
        <div className="flex flex-col gap-3">
          {creatives.map(creative => (
            <article key={creative.id} className="rounded-lg border border-[#252530] bg-[#0b0b11] p-3 transition-colors hover:border-violet-500/25">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
                <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${lifecycleClass(creative.lifecycle)}`}>{creative.lifecycle}</span>
                <span className="text-violet-300">{creative.outlet}</span>
                <span className="text-[#626272]">{creative.country}</span>
                <span className="ml-auto text-[#626272]">reach {creative.reachBand.toLowerCase()} · {creative.placements} placements</span>
              </div>
              <p className="text-sm font-medium leading-6 text-[#e7e7ef]">&ldquo;{creative.headline}&rdquo;</p>
              <p className="mt-1 text-xs leading-5 text-[#8d8d9b]">{creative.body}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#626272]">
                <span>Hook · <span className="text-[#9a96a8]">{creative.hook}</span></span>
                <span>First seen {creative.firstSeen}</span>
                <span>Last seen {creative.lastSeen}</span>
                <button type="button" onClick={() => onOpenGroundTruth(creative.groundTruthId)} className="ml-auto inline-flex items-center gap-1 text-violet-300 hover:text-violet-200">
                  <FileText className="size-3" /> Ground truth
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
