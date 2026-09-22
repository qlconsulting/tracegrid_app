'use client';

import React, { useEffect, useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';

const INITIAL_SUBSCRIPTIONS = [
  { entityId: '0', level: 'High', cadence: 'Real-time', channels: ['Signal feed', 'Agent alerts'] },
  { entityId: '3', level: 'Medium', cadence: 'Hourly', channels: ['Signal feed'] }
];

const LEVEL_STYLES = {
  High: 'bg-red-500/15 text-red-300 border-red-500/30',
  Medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Low: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
};

const EntityWatchlistSubscriptions = ({ nodes }) => {
  const [subscriptions, setSubscriptions] = useState(INITIAL_SUBSCRIPTIONS);
  const [entityId, setEntityId] = useState('');
  const [level, setLevel] = useState('Medium');
  const [cadence, setCadence] = useState('Real-time');

  useEffect(() => {
    if (!entityId && nodes.length) setEntityId(nodes[0].id);
  }, [entityId, nodes]);

  const subscribedIds = new Set(subscriptions.map((subscription) => subscription.entityId));
  const availableNodes = nodes.filter((node) => !subscribedIds.has(node.id));

  const addSubscription = () => {
    if (!entityId || subscribedIds.has(entityId)) return;
    setSubscriptions((current) => [
      ...current,
      { entityId, level, cadence, channels: ['Signal feed', 'Agent alerts'] }
    ]);
    const nextEntity = availableNodes.find((node) => node.id !== entityId);
    setEntityId(nextEntity?.id || '');
  };

  const removeSubscription = (targetId) => {
    setSubscriptions((current) => current.filter((item) => item.entityId !== targetId));
  };

  return (
    <GlassPanel className="p-5">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 lg:flex-row lg:items-start">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="Bell" size={18} className="text-cyan-400" />
            <h2 className="text-base font-semibold text-white">Entity Watchlist Subscriptions</h2>
          </div>
          <p className="mt-1 text-sm text-slate-400">Subscribe to tracked entities and route new signals into the operational queue.</p>
        </div>
        <Badge label={`${subscriptions.length} active`} variant="cyan" />
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <div className="space-y-3">
          {subscriptions.map((subscription) => {
            const entity = nodes.find((node) => node.id === subscription.entityId);
            if (!entity) return null;

            return (
              <div key={subscription.entityId} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/30 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entity.itemStyle?.color }} />
                    <h3 className="truncate text-sm font-semibold text-white">{entity.name}</h3>
                    <span className={`rounded-sm border px-2 py-0.5 text-xs font-medium ${LEVEL_STYLES[subscription.level]}`}>
                      {subscription.level}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    {subscription.cadence} · {subscription.channels.join(' · ')}
                  </p>
                </div>
                <button
                  onClick={() => removeSubscription(subscription.entityId)}
                  className="rounded-md p-2 text-slate-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
                  aria-label={`Remove ${entity.name} from watchlist`}
                >
                  <SafeIcon name="BellOff" size={16} />
                </button>
              </div>
            );
          })}
          {!subscriptions.length && (
            <div className="rounded-lg border border-dashed border-slate-700 p-5 text-center text-sm text-slate-500">
              No entity subscriptions are active.
            </div>
          )}
        </div>

        <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Add entity subscription</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
            <select value={entityId} onChange={(event) => setEntityId(event.target.value)} className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400">
              <option value="">Select entity</option>
              {availableNodes.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}
            </select>
            <select value={level} onChange={(event) => setLevel(event.target.value)} className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400">
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
            <select value={cadence} onChange={(event) => setCadence(event.target.value)} className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400">
              <option>Real-time</option>
              <option>Hourly</option>
              <option>Daily</option>
            </select>
          </div>
          <button
            onClick={addSubscription}
            disabled={!entityId}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md bg-cyan-500 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SafeIcon name="Plus" size={16} /> Subscribe entity
          </button>
        </div>
      </div>
    </GlassPanel>
  );
};

export default EntityWatchlistSubscriptions;
