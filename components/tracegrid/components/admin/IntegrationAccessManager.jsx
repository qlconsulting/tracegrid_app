'use client';

import React, { useMemo, useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import AgentConfigurationManager from '@/components/tracegrid/components/admin/AgentConfigurationManager';
import AgentSkillsManager from '@/components/tracegrid/components/admin/AgentSkillsManager';
import { MOCK_AGENTS } from '@/components/tracegrid/data/mockData';

const INTEGRATIONS = [
  {
    id: 'omnisignal',
    name: 'OmniSignal API',
    type: 'API',
    description: 'Real-time open-source signals and watchlist events.',
    status: 'Connected',
    tools: ['Search signals', 'Read watchlists', 'Create collection task']
  },
  {
    id: 'paperclip',
    name: 'Paperclip Conductor',
    type: 'MCP',
    description: 'Mission orchestration and task-routing tools.',
    status: 'Connected',
    tools: ['Create task', 'Update task status', 'Read mission context']
  },
  {
    id: 'xleadforge',
    name: 'XLeadForge Node',
    type: 'MCP',
    description: 'Corporate records and entity enrichment tools.',
    status: 'Degraded',
    tools: ['Search entities', 'Resolve aliases', 'Retrieve filings']
  }
];

const INITIAL_ACCESS = {
  omnisignal: { a3: ['Search signals'], a4: ['Search signals', 'Read watchlists'], a12: ['Read watchlists'] },
  paperclip: { a1: ['Create task', 'Update task status', 'Read mission context'], a2: ['Read mission context'] },
  xleadforge: { a5: ['Search entities', 'Resolve aliases'], a7: ['Search entities', 'Retrieve filings'] }
};

const CONFIGURATION_TABS = [
  { id: 'permissions', label: 'Tool Permissions', icon: 'Shield' },
  { id: 'skills', label: 'Agent Skills', icon: 'Zap' },
  { id: 'rag', label: 'RAG', icon: 'Database' },
  { id: 'specification', label: 'Agent Specification', icon: 'Clipboard' },
  { id: 'prompt', label: 'System Prompt', icon: 'MessageSquare' },
  { id: 'documentation', label: 'Behavioral Docs', icon: 'BookOpen' }
];

const IntegrationAccessManager = () => {
  const [selectedIntegration, setSelectedIntegration] = useState(INTEGRATIONS[0].id);
  const [activeTab, setActiveTab] = useState('permissions');
  const [access, setAccess] = useState(INITIAL_ACCESS);
  const [isConfigured, setIsConfigured] = useState(false);
  const integration = useMemo(
    () => INTEGRATIONS.find((item) => item.id === selectedIntegration),
    [selectedIntegration]
  );

  const toggleTool = (agentId, tool) => {
    setAccess((current) => {
      const currentTools = current[selectedIntegration]?.[agentId] || [];
      const nextTools = currentTools.includes(tool)
        ? currentTools.filter((item) => item !== tool)
        : [...currentTools, tool];

      return {
        ...current,
        [selectedIntegration]: {
          ...current[selectedIntegration],
          [agentId]: nextTools
        }
      };
    });
  };

  const enabledCount = Object.values(access[selectedIntegration] || {})
    .filter((tools) => tools.length > 0).length;

  const renderTabContent = () => {
    if (activeTab === 'skills') {
      return (
        <>
          <div className="px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-medium text-white">Agent behavior skills</h3>
            <p className="text-xs text-slate-500 mt-1">Add or remove execution skills for every agent.</p>
          </div>
          <AgentSkillsManager />
        </>
      );
    }

    if (activeTab !== 'permissions') {
      return <AgentConfigurationManager type={activeTab} />;
    }

    return (
      <>
        <div className="px-5 py-4 flex items-center justify-between border-b border-slate-800">
          <div>
            <h3 className="text-sm font-medium text-white">Agent tool permissions</h3>
            <p className="text-xs text-slate-500 mt-1">Grant only the tools each selected agent requires.</p>
          </div>
          <Badge variant="cyan">{enabledCount} agents enabled</Badge>
        </div>

        <div className="divide-y divide-slate-800">
          {MOCK_AGENTS.map((agent) => {
            const agentTools = access[selectedIntegration]?.[agent.id] || [];

            return (
              <div key={agent.id} className="px-5 py-4">
                <div className="flex items-center justify-between gap-4 mb-3">
                  <div>
                    <div className="text-sm font-medium text-slate-200">{agent.name}</div>
                    <div className="text-xs text-slate-500">{agent.role}</div>
                  </div>
                  <span className="text-xs text-slate-500">{agentTools.length} of {integration.tools.length} tools</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {integration.tools.map((tool) => {
                    const enabled = agentTools.includes(tool);

                    return (
                      <button
                        key={tool}
                        type="button"
                        onClick={() => toggleTool(agent.id, tool)}
                        aria-pressed={enabled}
                        className={`px-2.5 py-1.5 rounded-md text-xs border transition-colors ${
                          enabled
                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                            : 'bg-slate-900 text-slate-500 border-slate-700 hover:text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <SafeIcon name={enabled ? 'Check' : 'Plus'} size={12} className="inline mr-1" />
                        {tool}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-[280px_1fr] gap-5">
        <GlassPanel className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h2 className="font-semibold text-white">Connections</h2>
            <p className="text-xs text-slate-500 mt-1">Choose a tool provider to manage access.</p>
          </div>
          <div className="p-2 space-y-1">
            {INTEGRATIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedIntegration(item.id)}
                className={`w-full text-left p-3 rounded-lg transition-colors ${
                  item.id === selectedIntegration
                    ? 'bg-cyan-500/10 border border-cyan-500/30'
                    : 'border border-transparent hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-slate-100">{item.name}</span>
                  <Badge variant={item.status === 'Connected' ? 'green' : 'warning'}>{item.type}</Badge>
                </div>
                <div className="text-xs text-slate-500 mt-1">{item.status}</div>
              </button>
            ))}
          </div>
        </GlassPanel>

        <GlassPanel className="overflow-hidden">
          <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-purple-500/10 text-purple-300">
                <SafeIcon name={integration.type === 'MCP' ? 'Cpu' : 'Link'} size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-white">{integration.name}</h2>
                  <Badge variant={integration.status === 'Connected' ? 'green' : 'warning'}>{integration.status}</Badge>
                </div>
                <p className="text-sm text-slate-400 mt-1">{integration.description}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsConfigured((current) => !current)}
              className="px-3 py-2 rounded-lg text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 hover:bg-cyan-500/20 transition-colors"
            >
              <SafeIcon name="Settings" size={13} className="inline mr-1.5" />
              {isConfigured ? 'Hide Connection' : 'Configure Connection'}
            </button>
          </div>

          {isConfigured && (
            <div className="p-5 border-b border-slate-800 bg-slate-950/20 grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-xs text-slate-400">
                Endpoint
                <input
                  type="url"
                  defaultValue={integration.type === 'MCP' ? 'https://mcp.example.internal' : 'https://api.example.com/v1'}
                  className="mt-1.5 w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-200 focus:outline-hidden focus:border-cyan-500"
                />
              </label>
              <label className="text-xs text-slate-400">
                Credential reference
                <input
                  type="text"
                  defaultValue={`${integration.id.toUpperCase()}_TOKEN`}
                  className="mt-1.5 w-full rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-200 focus:outline-hidden focus:border-cyan-500"
                />
              </label>
              <p className="md:col-span-2 text-xs text-slate-500">
                Credentials are referenced by name only; no secrets are stored in this console.
              </p>
            </div>
          )}

          <div className="px-5 pt-4 border-b border-slate-800 overflow-x-auto">
            <div className="flex items-center gap-1 min-w-max">
              {CONFIGURATION_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3 py-3 text-xs border-b-2 transition-colors ${
                    activeTab === tab.id
                      ? 'border-cyan-400 text-cyan-300'
                      : 'border-transparent text-slate-500 hover:text-slate-300'
                  }`}
                >
                  <SafeIcon name={tab.icon} size={14} />
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {renderTabContent()}
        </GlassPanel>
      </div>
    </div>
  );
};

export default IntegrationAccessManager;
