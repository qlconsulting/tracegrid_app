'use client';

import React, { useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';

const EMPTY_SKILL = {
  name: '',
  description: '',
  markdown: ''
};

const AgentSkillEditor = ({ onAdd }) => {
  const [draft, setDraft] = useState(EMPTY_SKILL);

  const updateDraft = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const submitSkill = (event) => {
    event.preventDefault();

    if (!draft.name.trim() || !draft.description.trim() || !draft.markdown.trim()) {
      return;
    }

    onAdd({
      name: draft.name.trim(),
      description: draft.description.trim(),
      markdown: draft.markdown.trim()
    });
    setDraft(EMPTY_SKILL);
  };

  return (
    <form onSubmit={submitSkill} className="rounded-lg border border-slate-800 bg-slate-950/30 p-3 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="text-xs text-slate-400">
          Name
          <input
            type="text"
            value={draft.name}
            onChange={(event) => updateDraft('name', event.target.value)}
            placeholder="e.g. Source evaluation"
            className="mt-1.5 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
          />
        </label>

        <label className="text-xs text-slate-400">
          Description
          <input
            type="text"
            value={draft.description}
            onChange={(event) => updateDraft('description', event.target.value)}
            placeholder="Short purpose of this skill"
            className="mt-1.5 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
          />
        </label>
      </div>

      <label className="block text-xs text-slate-400">
        Markdown
        <textarea
          value={draft.markdown}
          onChange={(event) => updateDraft('markdown', event.target.value)}
          placeholder={'# Skill context\n\nAdd detailed instructions, operating constraints, examples, and execution guidance for this agent.'}
          rows={7}
          className="mt-1.5 w-full resize-y rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs leading-5 text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
        />
      </label>

      <div className="flex justify-end">
        <button
          type="submit"
          className="rounded-md border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs font-medium text-purple-300 transition-colors hover:bg-purple-500/20"
        >
          <SafeIcon name="Plus" size={13} className="inline mr-1" />
          Add Skill
        </button>
      </div>
    </form>
  );
};

export default AgentSkillEditor;
