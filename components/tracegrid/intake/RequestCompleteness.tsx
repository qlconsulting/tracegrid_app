'use client';
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { descriptorKeys, type Qualification } from '@/lib/tracegrid/intake/contracts';
import { completenessStatus } from '@/lib/tracegrid/intake/completeness';
import type { Mission } from '@/lib/tracegrid/intelligence-types';

type Descriptor = typeof descriptorKeys[number];
const hints: Record<Descriptor, string> = { who: 'Actors or intended audience', what: 'Question, task, event or deliverable', when: 'Date, period or deadline', where: 'Location or operating context', why: 'Purpose or decision to support' };

export function RequestCompleteness({
  descriptors,
  confirmed,
  editing,
  available,
  mission,
  onSelect,
  onChange,
  onClear,
  notice,
}: {
  descriptors: Qualification['descriptors'];
  confirmed: boolean;
  editing: Descriptor | null;
  available: boolean;
  mission: Mission;
  onSelect: (descriptor: Descriptor) => void;
  onChange: (descriptor: Descriptor, value: string) => void;
  onClear: (descriptor: Descriptor) => void;
  notice?: ReactNode;
}) {
  const count = descriptorKeys.filter(item => descriptors[item]).length;
  const missing = descriptorKeys.filter(item => !descriptors[item]);
  return <div className="rounded-2xl border border-slate-700/60 bg-black/20 p-4">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-[10px]"><span className="font-semibold uppercase tracking-widest text-slate-400">Request completeness</span><span aria-live="polite" data-completeness-status="true" className={count >= 3 ? 'text-violet-200' : 'text-slate-400'}>{completenessStatus(count, missing)}</span></div>
    <div className="relative grid grid-cols-5 gap-1"><div aria-hidden="true" className="absolute left-[10%] right-[10%] top-2 h-px bg-slate-700" />{descriptorKeys.map(descriptor => <button key={descriptor} type="button" data-cue={descriptor} data-detected={descriptors[descriptor] ? 'true' : 'false'} aria-label={`${descriptor}: ${descriptors[descriptor] ? 'detected' : 'missing'}. Add or edit detail`} aria-pressed={Boolean(descriptors[descriptor])} aria-expanded={editing === descriptor} disabled={!available} onClick={() => onSelect(descriptor)} className="relative flex min-w-0 flex-col items-center gap-3 rounded-md px-0.5 text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400"><span className={`relative h-4 w-4 rounded-full border ${descriptors[descriptor] ? 'border-violet-100 bg-violet-400 shadow-[0_0_16px_4px_rgba(196,181,253,0.95)] ring-2 ring-violet-200/80' : 'border-slate-600 bg-slate-950'}`}>{descriptors[descriptor] && <Check className="h-3.5 w-3.5 text-slate-950" />}</span><span className={`text-[10px] font-semibold uppercase tracking-wider ${descriptors[descriptor] ? 'text-violet-100 drop-shadow-[0_0_8px_rgba(196,181,253,0.95)]' : 'text-slate-500'}`}>{descriptor}</span><span className="w-full text-[9px] leading-relaxed sm:text-[11px]"><span className="mb-1 block text-slate-500">{Object.prototype.hasOwnProperty.call(mission.intake?.details ?? {}, descriptor) ? descriptors[descriptor] ? 'Your edit' : 'Cleared by you' : descriptors[descriptor]?.origin === 'source' ? 'From source' : descriptors[descriptor]?.origin === 'scope' ? 'Search window' : descriptors[descriptor] ? 'Your request' : 'Not specified'}</span><span className="line-clamp-3 break-words text-slate-300">{descriptors[descriptor]?.value || '—'}</span></span></button>)}</div>
    {notice}
    {editing && <div className="mt-5 border-t border-slate-700/50 pt-4"><label className="text-xs text-slate-400"><span className="capitalize">{editing}</span> · {hints[editing]}<input key={editing} autoFocus aria-label={`${editing} detail`} maxLength={1200} value={mission.intake?.details?.[editing] ?? descriptors[editing]?.value ?? ''} onChange={event => onChange(editing, event.target.value)} disabled={!available} placeholder={hints[editing]} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2 text-sm text-white outline-none focus:border-violet-400" /></label>{descriptors[editing] && <p className="mt-2 break-words text-xs leading-5 text-violet-300/80">{descriptors[editing]!.origin === 'source' ? 'Source excerpt' : 'Grounded in your request'}: “{descriptors[editing]!.quote}”</p>}<button type="button" disabled={!available} onClick={() => onClear(editing)} className="mt-2 text-xs text-slate-400 underline underline-offset-4">Clear {editing}</button></div>}
    <p className="mt-4 text-[10px] leading-5 text-slate-500">{confirmed ? 'Confirmed against your request and ingested text. Missing details remain unknown. Further intake makes plan alignment more accurate. This is separate from the information confidence scale.' : 'Detected cues glow. A run needs 3 of 5. More filled intake makes plan alignment more accurate, separate from the information confidence scale. Dim cues are what the conductor has not detected yet. Tap a dot to add one yourself; fields you edit or clear stay yours. An ingested artifact that does not match the mission stays a reference and does not redefine it.'}</p>
  </div>;
}
