'use client';

import React, { useEffect, useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const EntityGraphEditor = ({
  entity,
  detail,
  nodes,
  links,
  onClose,
  onSave,
  onAddRelationship,
  onRemoveRelationship
}) => {
  const [form, setForm] = useState({ name: '', status: '', confidence: '', summary: '' });
  const [targetId, setTargetId] = useState('');

  useEffect(() => {
    setForm({
      name: entity?.name || '',
      status: detail?.status || '',
      confidence: detail?.confidence?.replace('%', '') || '',
      summary: detail?.summary || ''
    });
    setTargetId('');
  }, [entity, detail]);

  if (!entity || !detail) return null;

  const relationships = links.filter(
    (link) => link.source === entity.id || link.target === entity.id
  );
  const availableNodes = nodes.filter((node) => node.id !== entity.id);

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  return (
    <aside className="absolute top-4 right-4 z-10 w-80 rounded-lg border border-cyan-500/30 bg-slate-900/95 p-5 shadow-xl backdrop-blur-sm">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-cyan-400">Edit entity</p>
          <h2 className="mt-1 text-lg font-semibold text-white">{entity.name}</h2>
        </div>
        <button onClick={onClose} className="p-1 text-slate-400 transition-colors hover:text-white" aria-label="Close entity editor">
          <SafeIcon name="X" size={18} />
        </button>
      </div>

      <div className="space-y-3">
        <input value={form.name} onChange={(event) => updateForm('name', event.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400" aria-label="Entity name" />
        <div className="grid grid-cols-2 gap-3">
          <input value={form.confidence} onChange={(event) => updateForm('confidence', event.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400" aria-label="Confidence percentage" placeholder="Confidence" />
          <select value={form.status} onChange={(event) => updateForm('status', event.target.value)} className="rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400" aria-label="Entity status">
            {['Active', 'Monitored', 'Observed', 'Under Review'].map((status) => <option key={status}>{status}</option>)}
          </select>
        </div>
        <textarea value={form.summary} onChange={(event) => updateForm('summary', event.target.value)} className="min-h-20 w-full rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-hidden focus:border-cyan-400" aria-label="Entity summary" />
        <button onClick={() => onSave(form)} className="flex w-full items-center justify-center gap-2 rounded-md bg-cyan-500 px-3 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400">
          <SafeIcon name="Save" size={15} /> Save changes
        </button>
      </div>

      <div className="mt-5 border-t border-slate-800 pt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Relationships</p>
        <div className="space-y-2">
          {relationships.map((link) => {
            const linkedId = link.source === entity.id ? link.target : link.source;
            const linkedNode = nodes.find((node) => node.id === linkedId);
            return (
              <div key={`${link.source}-${link.target}`} className="flex items-center justify-between rounded-md bg-slate-800/70 px-3 py-2 text-sm text-slate-300">
                <span>{linkedNode?.name || 'Unknown entity'}</span>
                <button onClick={() => onRemoveRelationship(link)} className="text-slate-500 transition-colors hover:text-red-400" aria-label={`Remove relationship with ${linkedNode?.name}`}>
                  <SafeIcon name="Trash2" size={14} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex gap-2">
          <select value={targetId} onChange={(event) => setTargetId(event.target.value)} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-2 text-sm text-white outline-hidden focus:border-cyan-400" aria-label="Relationship target">
            <option value="">Link to entity</option>
            {availableNodes.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}
          </select>
          <button onClick={() => targetId && onAddRelationship(targetId)} className="rounded-md border border-cyan-500/50 px-3 text-cyan-300 transition-colors hover:bg-cyan-500/10" aria-label="Add relationship">
            <SafeIcon name="Plus" size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
};

export default EntityGraphEditor;
