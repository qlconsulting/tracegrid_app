'use client';

import React, { useMemo, useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import Badge from '@/components/tracegrid/components/ui/Badge';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import { MOCK_EXPORT_PACKAGES } from '@/components/tracegrid/data/mockData';

const EvidenceExportPackages = ({ evidence }) => {
  const [packages, setPackages] = useState(MOCK_EXPORT_PACKAGES);
  const [notice, setNotice] = useState('');

  const selectedPackage = useMemo(
    () => packages.find((item) => item.evidenceId === evidence?.id),
    [evidence, packages]
  );

  const handleExport = () => {
    if (!evidence) return;

    setPackages((current) => current.map((item) => (
      item.evidenceId === evidence.id
        ? { ...item, status: 'Ready', generated: 'Just now' }
        : item
    )));
    setNotice(`Export package prepared for ${evidence.headline}.`);
  };

  if (!evidence) return null;

  return (
    <GlassPanel className="p-4 border border-slate-800">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 text-white text-sm font-medium">
            <SafeIcon name="Package" size={15} className="text-cyan-400" />
            Evidence Export Package
          </div>
          <p className="text-xs text-slate-500 mt-1">Share a documented evidence bundle with full lineage.</p>
        </div>
        <Badge variant={selectedPackage?.status === 'Ready' ? 'green' : 'warning'}>
          {selectedPackage?.status || 'Draft'}
        </Badge>
      </div>

      <div className="space-y-2 mb-4">
        {selectedPackage?.contents.map((content) => (
          <div key={content} className="flex items-center gap-2 text-xs text-slate-400">
            <SafeIcon name="CheckCircle" size={13} className="text-emerald-400" />
            {content}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-800 pt-3 mb-3">
        <span>{selectedPackage?.format}</span>
        <span>Generated {selectedPackage?.generated}</span>
      </div>

      <button
        type="button"
        onClick={handleExport}
        className="w-full flex items-center justify-center gap-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-3 py-2 text-xs font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20"
      >
        <SafeIcon name="Download" size={14} />
        Prepare export package
      </button>

      {notice && <p className="text-xs text-emerald-400 mt-3">{notice}</p>}
    </GlassPanel>
  );
};

export default EvidenceExportPackages;
