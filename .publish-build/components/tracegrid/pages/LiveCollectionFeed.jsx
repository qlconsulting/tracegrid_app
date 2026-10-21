'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import Badge from '@/components/tracegrid/components/ui/Badge';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { activeConductorRun, conductorIsLive } from '@/lib/tracegrid/conductor-surface';
import { recordsFor, routeRegistry } from '@/lib/tracegrid/conductor-routing';
import LiveFeed from '@/components/tracegrid/dashboard/components/LiveFeed';
import { dashboardStyles } from '@/components/tracegrid/dashboard/styles';
import { useDashboardStream } from '@/components/tracegrid/dashboard/data/useDashboardStream';

// The dashboard's own feed styling: its descendant rules, color variables and container rules. The page-shell rules
// (full viewport height, background, flex column) are left out so the table sits inside this page.
const feedStyles = dashboardStyles.split(/\s+/).filter(token => token.startsWith('[&_') || token.startsWith('[--') || token.startsWith('[@container')).join(' ');

const LiveCollectionFeed = () => {
  const { registry } = useRuntimeRegistry();
  // The same rows the dashboard shows for the current mission: each names its agent and the source or conduit it came from.
  const dashboard = useDashboardStream();
  const run = activeConductorRun(registry);
  const feed = recordsFor(routeRegistry(registry), 'live-feed').map(item => ({ id: item.id, timestamp: new Date(item.at).toLocaleString(), source: item.kind === 'contradiction' || item.kind === 'gap' ? 'Correction from the Mission Conductor' : item.kind === 'collection-return' ? 'Specialist return' : 'Mission status', agent: 'Mission Conductor', summary: item.summary, priority: item.kind === 'contradiction' || item.kind === 'gap' ? 'High' : 'Unvalidated', tags: [item.kind === 'contradiction' || item.kind === 'gap' ? 'Revised' : 'Published by Mission Conductor'] }));
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <header className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">Live Collection Feed</h1>
          <p className="text-slate-400 text-sm">Real-time stream of incoming intelligence signals.</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-cyan-400 bg-cyan-900/20 px-3 py-1.5 rounded-full border border-cyan-500/30">
          <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></div>
          {conductorIsLive(run) || registry.tasks.some(task => task.status === 'running') ? 'Collecting' : 'Idle'}
        </div>
      </header>

      <div className={`@container ${feedStyles} [color:var(--text)] [&_.feed-panel_.feed-list]:[max-height:560px]`}>
        <LiveFeed events={dashboard.feedEvents} connection={dashboard.connection} title="Mission activity" eyebrow="AGENTS, SOURCES AND RESULTS" limit={200} footerLink={false} />
      </div>

      <h2 className="text-sm font-medium text-slate-300 pt-2">Mission Conductor notes</h2>
      <div className="space-y-4 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-slate-700 before:to-transparent">
        {!feed.length && <GlassPanel className="p-10 text-center text-sm text-slate-500">No Conductor updates yet. Specialist results appear here after the Mission Conductor publishes them.</GlassPanel>}
        {feed.map((item, i) => (
          <div key={item.id} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
            <div className="flex items-center justify-center w-10 h-10 rounded-full border border-white/10 bg-slate-900 text-slate-500 shadow-sm shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10">
              <SafeIcon name={item.priority === 'High' ? 'AlertCircle' : 'Radio'} size={16} className={item.priority === 'High' ? 'text-red-400' : 'text-cyan-400'} />
            </div>

            <GlassPanel className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] p-4 hover:border-slate-600 transition-colors">
              <div className="flex justify-between items-start mb-2">
                <span className="text-xs font-mono text-slate-500">{item.timestamp}</span>
                <Badge variant={item.priority === 'High' ? 'red' : item.priority === 'Medium' ? 'warning' : 'default'}>{item.priority}</Badge>
              </div>
              <h4 className="text-sm font-medium text-white mb-1">{item.source}</h4>
              <p className="text-sm text-slate-400 mb-3">{item.summary}</p>

              <div className="flex flex-wrap gap-2 mb-4">
                {item.tags.map(tag => (
                  <span key={tag} className="text-[10px] px-2 py-0.5 rounded-sm bg-slate-800 text-slate-300 border border-slate-700">{tag}</span>
                ))}
              </div>

              <div className="flex justify-between items-center pt-3 border-t border-slate-800/50">
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <SafeIcon name="Cpu" size={12} /> {item.agent}
                </div>
                <div className="flex gap-2">
                   <a href="/evidence" className="text-xs text-cyan-400 hover:text-cyan-300">View evidence</a>
                </div>
              </div>
            </GlassPanel>
          </div>
        ))}
      </div>
    </div>
  );
};

export default LiveCollectionFeed;
