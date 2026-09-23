'use client';

import React, { useRef, useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { useAgentConfiguration } from '@/components/tracegrid/agent-config-state';
import { toast } from 'sonner';

const CONFIGURATIONS = {
  rag: {
    title: 'RAG knowledge context',
    description: 'Attach retrieval context and guidance that agents should use before execution.',
    label: 'Knowledge sources and retrieval guidance',
    placeholder: 'Describe approved knowledge bases, retrieval priorities, search boundaries, and citation requirements.'
  },
  specification: {
    title: 'Agent specification',
    description: 'Define each agent role, objective, operating scope, and completion criteria.',
    label: 'Agent specification',
    placeholder: 'Define the objective, scope, expected inputs and outputs, guardrails, and completion criteria.'
  },
  prompt: {
    title: 'Agent system prompt',
    description: 'Set the persistent instructions that guide the agent during every run.',
    label: 'System prompt',
    placeholder: 'Write the system-level instructions, decision rules, constraints, and response expectations for this agent.'
  },
  documentation: {
    title: 'Agent behavioral documentation',
    description: 'Document preferred behaviors, escalation paths, and execution patterns for each agent.',
    label: 'Behavioral documentation',
    placeholder: 'Document preferred behavior, communication style, escalation conditions, quality checks, and examples.'
  }
};

const AgentConfigurationManager = ({ type, agentId }) => {
  const config = CONFIGURATIONS[type];
  const fileInputRefs = useRef({});
  const persistence = useAgentConfiguration(type);
  const { registry } = useRuntimeRegistry();
  const [documents, setDocuments] = useState({});
  const [attachments, setAttachments] = useState({});

  const updateDocument = (agentId, value) => {
    setDocuments((current) => ({ ...current, [agentId]: value }));
  };

  const documentFor = id => documents[id] ?? persistence.saved[id]?.document ?? '';
  const attachmentsFor = id => attachments[id] ?? persistence.saved[id]?.attachments ?? [];
  const addAttachments = async (agentId, files) => {
    const selected = Array.from(files || []);
    if (selected.some(file => !/\.(txt|md|json)$/i.test(file.name) || file.size > 32000) || attachmentsFor(agentId).length + selected.length > 3) { toast.error('Choose up to three text, Markdown, or JSON files, each under 32 KB.'); return; }
    try { const stored = await Promise.all(selected.map(async file => ({ name: file.name, content: await file.text() }))); setAttachments(current => ({ ...current, [agentId]: [...attachmentsFor(agentId), ...stored] })); }
    catch { toast.error('The selected file could not be read.'); }
  };

  const removeAttachment = (agentId, fileIndex) => {
    setAttachments((current) => ({
      ...current,
      [agentId]: attachmentsFor(agentId).filter((_, index) => index !== fileIndex)
    }));
  };

  const hasConfiguration = (agentId) => (
    persistence.saved[agentId]?.document?.trim() || persistence.saved[agentId]?.attachments?.length
  );

  return (
    <>
      <div className="px-5 py-4 border-b border-slate-800">
        <h3 className="text-sm font-medium text-white">{config.title}</h3>
        <p className="text-xs text-slate-500 mt-1">{config.description}</p>
      </div>

      {persistence.error && <p role="alert" className="px-5 py-3 text-xs text-red-300">{persistence.error}</p>}
      <fieldset disabled={persistence.loading || Boolean(persistence.busy)} className="divide-y divide-slate-800">
        {registry.agents.filter(agent => !agentId || agent.id === agentId).map((agent) => {
          const agentAttachments = attachmentsFor(agent.id);

          return (
            <div key={agent.id} className="px-5 py-4">
              <div className="flex items-center justify-between gap-4 mb-3">
                <div>
                  <div className="text-sm font-medium text-slate-200">{agent.name}</div>
                  <div className="text-xs text-slate-500">{agent.role}</div>
                </div>
                <Badge variant={hasConfiguration(agent.id) ? 'green' : 'default'}>
                  {hasConfiguration(agent.id) ? 'Saved context' : 'Not saved'}
                </Badge>
              </div>

              <label className="block text-xs text-slate-400">
                {config.label}
                <textarea
                  value={documentFor(agent.id)}
                  onChange={(event) => updateDocument(agent.id, event.target.value)}
                  placeholder={config.placeholder}
                  rows={5}
                  className="mt-1.5 w-full resize-y rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs leading-5 text-slate-200 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-hidden"
                />
              </label>

              <div className="mt-3 rounded-md border border-dashed border-slate-700 bg-slate-950/30 p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-300">Or upload an attachment</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Store up to three text, Markdown, or JSON files, each under 32 KB.</div>
                  </div>
                  <input
                    ref={(element) => {
                      fileInputRefs.current[agent.id] = element;
                    }}
                    type="file"
                    accept=".txt,.md,.json"
                    multiple
                    className="hidden"
                    onChange={(event) => {
                      addAttachments(agent.id, event.target.files);
                      event.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRefs.current[agent.id]?.click()}
                    className="shrink-0 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20"
                  >
                    <SafeIcon name="Upload" size={13} className="inline mr-1.5" />
                    Upload files
                  </button>
                </div>

                {agentAttachments.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {agentAttachments.map((file, index) => (
                      <div key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-sm bg-slate-900 px-2.5 py-2">
                        <span className="min-w-0 truncate text-xs text-slate-300">
                          <SafeIcon name="Paperclip" size={12} className="inline mr-1.5 text-slate-500" />
                          {file.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeAttachment(agent.id, index)}
                          className="shrink-0 text-slate-500 transition-colors hover:text-rose-300"
                          aria-label={`Remove ${file.name}`}
                        >
                          <SafeIcon name="X" size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-3"><button type="button" onClick={() => persistence.save(agent.id, { document: documentFor(agent.id), attachments: agentAttachments })} className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-300 disabled:opacity-50">{persistence.busy === agent.id ? 'Saving…' : 'Save context'}</button>
                <span className="flex items-center gap-1 text-[11px] text-slate-600">
                  <SafeIcon name="FileText" size={12} />
                  {documentFor(agent.id).length} characters
                  {agentAttachments.length > 0 && ` · ${agentAttachments.length} attachment${agentAttachments.length === 1 ? '' : 's'}`}
                </span>
              </div>
            </div>
          );
        })}
      </fieldset>
    </>
  );
};

export default AgentConfigurationManager;
