'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';

import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { reliabilityRows, routeRegistry } from '@/lib/tracegrid/conductor-routing';

const profileStyles = {
  'High Confidence': { badge: 'green', icon: 'Shield', color: 'text-green-400', bar: 'bg-green-400' },
  'Moderate Confidence': { badge: 'cyan', icon: 'CheckCircle', color: 'text-cyan-400', bar: 'bg-cyan-400' },
  'Review Required': { badge: 'warning', icon: 'AlertTriangle', color: 'text-amber-400', bar: 'bg-amber-400' }
};

const SourceReliabilityProfiles = () => {
  const profiles = reliabilityRows(routeRegistry(useRuntimeRegistry().registry));
  const [selectedId, setSelectedId] = useState(profiles[0]?.id ?? '');
  const selectedProfile = profiles.find(profile => profile.id === selectedId) ?? profiles[0];
  if (!selectedProfile) return <GlassPanel className="p-5"><h3 className="text-base font-medium text-white">Source Reliability Profiles</h3><p className="mt-3 text-xs text-slate-500">No measured source reliability or validation history is available.</p></GlassPanel>;
  const measured = profiles.filter(profile => profile.measured);
  const averageScore = measured.length ? Math.round(measured.reduce((total, profile) => total + profile.score, 0) / measured.length) : null;
  const selectedStyle = profileStyles[selectedProfile.rating];

  return (
    <GlassPanel className="p-5">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <SafeIcon name="Shield" size={18} className="text-cyan-400" />
            <h3 className="text-base font-medium text-white">Source Reliability Profiles</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">Evaluate source trustworthiness using provenance, corroboration, and validation history.</p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-lg font-semibold text-white">{averageScore == null ? 'Not measured' : `${averageScore}%`}</div>
          <div className="text-[11px] text-slate-500">average reliability</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
        {profiles.map((profile) => {
          const style = profileStyles[profile.rating];

          return (
            <button
              type="button"
              key={profile.id}
              onClick={() => setSelectedId(profile.id)}
              className={`text-left rounded-lg border p-4 transition-colors ${
                selectedProfile?.id === profile.id
                  ? 'border-cyan-500/60 bg-cyan-950/20'
                  : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-sm font-medium leading-5 text-slate-200">{profile.name}</span>
                <SafeIcon name={style.icon} size={16} className={style.color} />
              </div>
              <div className="flex items-end justify-between mt-4">
                <span className="text-2xl font-semibold text-white">{profile.measured ? `${profile.score}%` : 'Not measured'}</span>
                <Badge variant={style.badge}>{profile.rating}</Badge>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 mt-2 overflow-hidden">
                <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${profile.score}%` }} />
              </div>
              <p className="text-[11px] text-slate-500 mt-3">{profile.history}</p>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <SafeIcon name={selectedStyle.icon} size={16} className={selectedStyle.color} />
        <p className="text-xs text-slate-400 flex-1">{selectedProfile.detail}</p>
        <div className="flex gap-4 text-[11px] text-slate-500 shrink-0">
          <span>Corroboration <b className="text-slate-300">{selectedProfile.corroboration}</b></span>
          <span>Provenance <b className="text-slate-300">{selectedProfile.provenance}</b></span>
        </div>
      </div>
    </GlassPanel>
  );
};

export default SourceReliabilityProfiles;
