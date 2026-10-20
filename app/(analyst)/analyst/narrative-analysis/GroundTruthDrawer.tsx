'use client';

import { BarChart3, ExternalLink, FileText, GitCompareArrows, ShieldAlert } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { GroundTruth, SentimentPoint, TimelinePoint } from '@/lib/tracegrid/narrative-analysis/types';

function TimelineChart({ points }: { points: TimelinePoint[] }) {
  const max = Math.max(1, ...points.map(point => point.placements));
  return (
    <div className="flex h-28 items-end gap-1.5">
      {points.map(point => (
        <div key={point.week} className="flex flex-1 flex-col items-center gap-1">
          <div className="flex h-full w-full items-end justify-center">
            <div className="w-full rounded-t bg-violet-500/60" style={{ height: `${(point.placements / max) * 100}%` }} title={`${point.placements} placements`} />
          </div>
          <span className="text-[9px] text-[#626272]">{point.week}</span>
        </div>
      ))}
    </div>
  );
}

function SentimentChart({ points }: { points: SentimentPoint[] }) {
  return (
    <div className="flex flex-col gap-2">
      {points.map(point => {
        const pct = Math.round(((point.score + 1) / 2) * 100);
        const color = point.score >= 0.05 ? 'bg-emerald-400' : point.score <= -0.05 ? 'bg-rose-400' : 'bg-slate-400';
        return (
          <div key={point.label}>
            <div className="flex justify-between text-[11px] text-[#8d8d9b]"><span>{point.label}</span><span className="font-mono text-[#cbd5e1]">{point.score > 0 ? '+' : ''}{point.score.toFixed(2)}</span></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#1b1b24]"><div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

function KindIcon({ kind }: { kind: GroundTruth['kind'] }) {
  if (kind === 'creative') return <FileText className="size-4" />;
  if (kind === 'timeline') return <GitCompareArrows className="size-4" />;
  return <BarChart3 className="size-4" />;
}

export function GroundTruthDrawer({ gt, onClose }: { gt: GroundTruth | null; onClose: () => void }) {
  return (
    <Sheet open={!!gt} onOpenChange={open => { if (!open) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto border-l border-[#252530] bg-[#0a0a10] text-[#cbd5e1] sm:max-w-md">
        {gt && (
          <>
            <SheetHeader className="space-y-1">
              <SheetTitle className="flex items-center gap-2 text-[#e7e7ef]"><span className="text-violet-300"><KindIcon kind={gt.kind} /></span>{gt.title}</SheetTitle>
              <div className="text-[11px] text-[#626272]">{gt.outlet} · {gt.country} · captured {gt.capturedAt}</div>
            </SheetHeader>

            <div className="mt-4 space-y-4 px-1">
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] leading-5 text-amber-200/90">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" /><span>{gt.caveat}</span>
              </div>

              {gt.creative && (
                <div className="rounded-lg border border-[#252530] bg-[#0c0c13] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#626272]">Intercepted creative</div>
                  <p className="mt-1.5 text-sm font-medium leading-6 text-[#e7e7ef]">&ldquo;{gt.creative.headline}&rdquo;</p>
                  <p className="mt-1 text-xs leading-5 text-[#8d8d9b]">{gt.creative.body}</p>
                  <div className="mt-2 text-[11px] text-[#626272]">Hook · {gt.creative.hook} · {gt.creative.lifecycle}</div>
                </div>
              )}

              {gt.timeline && (
                <div className="rounded-lg border border-[#252530] bg-[#0c0c13] p-3">
                  <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#626272]">Logged timeline diff — placements / week</div>
                  <TimelineChart points={gt.timeline} />
                </div>
              )}

              {gt.sentiment && (
                <div className="rounded-lg border border-[#252530] bg-[#0c0c13] p-3">
                  <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[#626272]">Sentiment</div>
                  <SentimentChart points={gt.sentiment} />
                </div>
              )}

              <p className="text-[11px] leading-5 text-[#8d8d9b]">{gt.note}</p>

              {gt.sourceUrl && (
                <a href={gt.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[12px] text-violet-300 hover:text-violet-200">
                  <ExternalLink className="size-3.5" /> Source outlet
                </a>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
