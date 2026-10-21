import React from 'react';
import { FiFeather } from 'react-icons/fi';
import { Input, Select, TextArea } from '../ui/Forms';
import { AutoGenerateButton } from '../ui/AutoGenerateButton';
import { compressionLevels } from '../../store/promptState';

export const PromptStep7_Style = ({ data, update, onAutoGenerate }) => {
  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-lg bg-axiom-gold/10 text-axiom-gold">
            <FiFeather className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-black uppercase tracking-[0.3em] text-axiom-gold">Style & Constraints</h3>
            <p className="text-[10px] text-slate-600 font-mono mt-1">Define communication style and restrictions</p>
          </div>
        </div>
        <AutoGenerateButton onClick={() => onAutoGenerate('style')} />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-charcoal/50 border border-axiom-gold/10 space-y-4">
        <div className="grid grid-cols-2 gap-8">
          <Input
            label="Tone"
            placeholder="Authoritative, Diplomatic, Analytical, Direct..."
            value={data.style.tone}
            onChange={e => update('style', { tone: e.target.value })}
          />
          
          <Input
            label="Voice"
            placeholder="Expert advisor, Neutral analyst, Strategic partner..."
            value={data.style.voice}
            onChange={e => update('style', { voice: e.target.value })}
          />
        </div>

        <Select
          label="Formality Level"
          options={['Colloquial', 'Professional', 'Technical', 'Formal', 'Academic']}
          value={data.style.formality}
          onChange={e => update('style', { formality: e.target.value })}
        />
      </div>

      <div className="p-8 rounded-2xl bg-axiom-obsidian/40 border border-white/5 space-y-4">
        <TextArea
          label="Prohibited Phrasing (Optional)"
          placeholder="Avoid buzzwords, clichés, generic AI patterns..."
          value={data.style.avoidPhrasing}
          onChange={e => update('style', { avoidPhrasing: e.target.value })}
        />

        <Select
          label="Compression Level (Optional)"
          options={compressionLevels}
          value={data.style.compressionLevel}
          onChange={e => update('style', { compressionLevel: e.target.value })}
        />
      </div>
    </div>
  );
};