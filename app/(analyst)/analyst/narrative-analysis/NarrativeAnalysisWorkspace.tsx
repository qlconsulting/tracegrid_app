'use client';

import { useMemo, useState } from 'react';
import { Radio, RotateCcw, ShieldAlert, MapPin } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { CocomNode, CommandId, Scope, GroundTruth, ChatMessage } from '@/lib/tracegrid/narrative-analysis/types';
import { scopeDataset, agentRespond, introMessage, scopeLabel } from '@/lib/tracegrid/narrative-analysis/data';
import { TheaterFeed } from './TheaterFeed';
import { ReasoningAgentChat } from './ReasoningAgentChat';
import { GroundTruthDrawer } from './GroundTruthDrawer';

const SELECT_TRIGGER = 'h-9 min-w-[150px] rounded-lg border-[#30303a] bg-[#111118] text-[13px] text-[#e7e7ef]';
const SELECT_CONTENT = 'border-[#30303a] bg-[#111118] text-[#e7e7ef]';

export function NarrativeAnalysisWorkspace({ cocoms, asOf }: { cocoms: CocomNode[]; asOf: number }) {
  const [command, setCommand] = useState<CommandId>(cocoms[0]?.command ?? 'USAFRICOM');
  const [country, setCountry] = useState<string | null>(null);
  const [outlet, setOutlet] = useState<string | null>(null);
  const [activeGt, setActiveGt] = useState<GroundTruth | null>(null);

  const node = useMemo(() => cocoms.find(item => item.command === command) ?? cocoms[0], [cocoms, command]);
  const scope: Scope = useMemo(() => ({ command, country, outlet }), [command, country, outlet]);
  const allOutlets = useMemo(() => node.countries.flatMap(item => item.outlets), [node]);
  const outletChoices = useMemo(() => (country ? allOutlets.filter(item => item.country === country) : allOutlets), [allOutlets, country]);
  const dataset = useMemo(() => scopeDataset(scope, allOutlets, asOf), [scope, allOutlets, asOf]);

  // The agent is anchored to the active scope: changing scope re-anchors the conversation.
  const scopeId = `${command}|${country ?? ''}|${outlet ?? ''}`;
  const [messages, setMessages] = useState<ChatMessage[]>(() => [introMessage(scope)]);
  const [agentGt, setAgentGt] = useState<Record<string, GroundTruth>>({});
  const [lastScopeId, setLastScopeId] = useState(scopeId);
  if (scopeId !== lastScopeId) {
    setLastScopeId(scopeId);
    setMessages([introMessage(scope)]);
    setAgentGt({});
    setActiveGt(null);
  }

  const groundTruth = useMemo(() => ({ ...dataset.groundTruth, ...agentGt }), [dataset, agentGt]);
  const openGt = (id: string) => {
    const found = groundTruth[id];
    if (found) setActiveGt(found);
  };

  const send = (text: string) => {
    const value = text.trim();
    if (!value) return;
    const res = agentRespond(scope, value, dataset);
    setAgentGt(prev => ({ ...prev, ...res.groundTruth }));
    setMessages(prev => [...prev, { id: `u-${Date.now()}`, role: 'user', content: value }, res.message]);
  };

  const selectCommand = (next: CommandId) => { setCommand(next); setCountry(null); setOutlet(null); };

  return (
    <div className="min-h-full text-[#cbd5e1]">
      <header className="mb-4">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-violet-300/80"><Radio className="size-3.5" /> Narrative Analysis</div>
        <h1 className="mt-1 text-xl font-semibold text-[#e7e7ef]">Global narrative monitoring</h1>
        <p className="mt-1 text-sm text-[#8d8d9b]">Daily tracking of state-aligned messaging across combatant-command theaters — official and unofficial channels.</p>
      </header>

      <div role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-xs leading-5 text-amber-200/90">
        <ShieldAlert className="mt-0.5 size-4 shrink-0" />
        <span>Representative workspace. Ad-creative copy shown here is sample data, not live intercepts — the contextual intelligence layer stores ad-movement counts only. Live ad ingestion and the reasoning agent wire in at the marked integration points.</span>
      </div>

      {/* ── COCOM dashboard ── */}
      <section aria-label="Combatant command selector" className="rounded-xl border border-[#252530] bg-[#0c0c13] p-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {cocoms.map(item => {
            const on = item.command === command;
            return (
              <button
                key={item.command}
                type="button"
                onClick={() => selectCommand(item.command)}
                aria-pressed={on}
                className={`flex shrink-0 flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors ${on ? 'border-violet-500/50 bg-violet-500/[0.12]' : 'border-[#252530] bg-[#0b0b11] hover:border-violet-500/30 hover:bg-violet-500/[0.06]'}`}
              >
                <span className="flex items-baseline gap-1.5">
                  <span className={`font-mono text-[12px] font-semibold tracking-wide ${on ? 'text-[#e7e7ef]' : 'text-[#c2c2cf]'}`}>{item.command}</span>
                  <span className="text-[11px] text-violet-300/80">{item.theater}</span>
                </span>
                <span className="text-[10px] text-[#626272]">{item.outletCount} outlets</span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#252530] pt-3">
          <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[#626272]"><MapPin className="size-3.5" /> {command} · {node.theater}</span>
          <Select value={country ?? 'all'} onValueChange={value => { setCountry(value === 'all' ? null : value); setOutlet(null); }}>
            <SelectTrigger className={SELECT_TRIGGER} aria-label="Country"><SelectValue placeholder="All countries" /></SelectTrigger>
            <SelectContent className={SELECT_CONTENT}>
              <SelectItem value="all">All countries</SelectItem>
              {node.countries.map(item => <SelectItem key={item.country} value={item.country}>{item.country}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={outlet ?? 'all'} onValueChange={value => setOutlet(value === 'all' ? null : value)}>
            <SelectTrigger className={SELECT_TRIGGER} aria-label="Outlet"><SelectValue placeholder="All outlets" /></SelectTrigger>
            <SelectContent className={SELECT_CONTENT}>
              <SelectItem value="all">All outlets</SelectItem>
              {outletChoices.map(item => <SelectItem key={item.outlet + item.domain} value={item.outlet}>{item.outlet}</SelectItem>)}
            </SelectContent>
          </Select>
          {(country || outlet) && (
            <button type="button" onClick={() => { setCountry(null); setOutlet(null); }} className="inline-flex items-center gap-1.5 rounded-lg border border-[#30303a] bg-[#15151e] px-2.5 py-1.5 text-[11px] text-[#9a96a8] hover:border-violet-400/50 hover:text-white">
              <RotateCcw className="size-3" /> Reset
            </button>
          )}
          <span className="ml-auto text-[11px] text-[#626272]">Scope · <span className="text-[#9a96a8]">{scopeLabel(scope)}</span></span>
        </div>
      </section>

      {/* ── split-screen 60 / 40 ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3"><TheaterFeed dataset={dataset} onOpenGroundTruth={openGt} /></div>
        <div className="lg:col-span-2"><ReasoningAgentChat scope={scope} messages={messages} onSend={send} onOpenGroundTruth={openGt} /></div>
      </div>

      <GroundTruthDrawer gt={activeGt} onClose={() => setActiveGt(null)} />
    </div>
  );
}
