import React from 'react';
import { FiBookOpen } from 'react-icons/fi';
import { TextArea, Input } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';

export const PromptStep5_Sources = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiBookOpen className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Knowledge & Sources</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Provide reference materials and guidance</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('sources')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <TextArea
          label="Source Materials (Optional)"
          placeholder="Paste relevant documentation, data, or context here..."
          value={data.sources.materials}
          onChange={e => update('sources', { materials: e.target.value })}
          blueprint
        />

        <Input
          label="Reference URLs (Optional)"
          placeholder="https://example.com/docs, https://..."
          value={data.sources.urls}
          onChange={e => update('sources', { urls: e.target.value })}
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-4">
        <div className="grid grid-cols-2 gap-8">
          <Input
            label="Concepts to Retain (Optional)"
            placeholder="Key frameworks, terminology, principles..."
            value={data.sources.retain}
            onChange={e => update('sources', { retain: e.target.value })}
          />
          
          <Input
            label="Concepts to Avoid (Optional)"
            placeholder="Outdated approaches, noise, irrelevant patterns..."
            value={data.sources.avoid}
            onChange={e => update('sources', { avoid: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
};