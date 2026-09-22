'use client';

import React, { useState } from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import IntegrationAccessManager from '@/components/tracegrid/components/admin/IntegrationAccessManager';
import { TeableAIStatus } from '@/components/tracegrid/TeableAIStatus';

const SystemAdmin = () => {
  const [activeTab, setActiveTab] = useState('overview');
  const tools = [
    { name: 'Paperclip Conductor', status: 'Operational', ping: '12ms' },
    { name: 'OmniSignal API', status: 'Operational', ping: '45ms' },
    { name: 'XLeadForge Node', status: 'Degraded', ping: '250ms' },
    { name: 'TopicalMap DB', status: 'Operational', ping: '8ms' },
    { name: 'Validation Engine', status: 'Operational', ping: '15ms' }
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">System Administration</h1>
        <p className="text-slate-400 text-sm">Backend service status and API connectivity monitoring.</p>
      </header>

      <div className="flex items-center gap-1 border-b border-slate-800">
        {[
          { id: 'overview', label: 'Overview', icon: 'Activity' },
          { id: 'integrations', label: 'Integrations', icon: 'Link' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-3 text-sm border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <SafeIcon name={tab.icon} size={15} />
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'integrations' ? (
        <IntegrationAccessManager />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <GlassPanel className="p-5">
              <div className="text-slate-400 text-sm mb-1">System Status</div>
              <div className="text-2xl font-bold text-green-400 flex items-center gap-2">
                <SafeIcon name="CheckCircle" size={24} /> Nominal
              </div>
            </GlassPanel>
            <GlassPanel className="p-5">
              <div className="text-slate-400 text-sm mb-1">Agent Queue</div>
              <div className="text-2xl font-bold text-white">14 Tasks</div>
            </GlassPanel>
            <GlassPanel className="p-5">
              <div className="text-slate-400 text-sm mb-1">Last Sync</div>
              <div className="text-2xl font-bold text-white">2m ago</div>
            </GlassPanel>
          </div>

          <GlassPanel className="overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 bg-slate-900/50">
              <h3 className="font-medium text-white">Connected Services</h3>
            </div>
            <div className="divide-y divide-slate-800">
              <TeableAIStatus />
              {tools.map((tool, i) => (
                <div key={i} className="px-6 py-4 flex items-center justify-between hover:bg-slate-800/30 transition-colors">
                  <div className="flex items-center gap-4">
                    <div className={`w-2 h-2 rounded-full ${tool.status === 'Operational' ? 'bg-green-500' : 'bg-amber-500 animate-pulse'}`}></div>
                    <span className="font-medium text-slate-200">{tool.name}</span>
                  </div>
                  <div className="flex items-center gap-6">
                    <span className="text-sm font-mono text-slate-400">{tool.ping}</span>
                    <span className={`text-sm px-2 py-1 rounded-sm bg-slate-900 border ${tool.status === 'Operational' ? 'border-green-500/30 text-green-400' : 'border-amber-500/30 text-amber-400'}`}>
                      {tool.status}
                    </span>
                    <button className="text-slate-500 hover:text-white"><SafeIcon name="Settings" size={16} /></button>
                  </div>
                </div>
              ))}
            </div>
          </GlassPanel>
        </>
      )}
    </div>
  );
};

export default SystemAdmin;
