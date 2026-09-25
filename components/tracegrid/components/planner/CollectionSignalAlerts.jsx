'use client';

import React from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { alertRows, routeRegistry } from '@/lib/tracegrid/conductor-routing';

const CollectionSignalAlerts = () => {
  const alerts = alertRows(routeRegistry(useRuntimeRegistry().registry));

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="BellRing" size={18} className="text-amber-400" />
            <h3 className="text-base font-medium text-white">Collection Signal Alerts</h3>
            <Badge variant="warning">{alerts.length} Open</Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">Alerts published by the Mission Conductor. They stay until the conductor revises them.</p>
        </div>
      </div>

      <div className="space-y-3">
        {alerts.length ? alerts.map((alert) => (
          <div key={alert.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
            <div className="flex items-start gap-3 min-w-0">
              <SafeIcon name="AlertTriangle" size={17} className="text-red-400 mt-0.5" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-medium text-slate-100">{alert.title}</h4>
                  <Badge variant="red">{alert.priority}</Badge>
                </div>
                <p className="text-sm text-slate-400 mt-1">{alert.summary}</p>
                <div className="flex items-center gap-3 mt-3 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><SafeIcon name="Database" size={12} /> {alert.source}</span>
                  <span>{alert.timestamp}</span>
                </div>
              </div>
            </div>
          </div>
        )) : (
          <div className="rounded-lg border border-dashed border-slate-700 p-5 text-center text-sm text-slate-500">
            No open collection signal alerts.
          </div>
        )}
      </div>
    </GlassPanel>
  );
};

export default CollectionSignalAlerts;
