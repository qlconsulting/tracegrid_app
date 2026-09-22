'use client';

import React, { useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { MOCK_AGENTS } from '@/components/tracegrid/data/mockData';

const DEFAULT_SKILLS = {
  a1: ['Task orchestration', 'Priority balancing'],
  a2: ['Requirement planning', 'Dependency analysis'],
  a3: ['Web collection', 'Source extraction'],
  a4: ['Watchlist monitoring', 'Signal detection'],
  a5: ['Entity resolution', 'Alias matching'],
  a6: ['Claim verification', 'Cross-referencing'],
  a7: ['Corporate research', 'Relationship mapping'],
  a8: ['Artifact parsing', 'Claim extraction'],
  a9: ['Regional context', 'Cultural interpretation'],
  a10: ['Technical assessment', 'Indicator analysis'],
  a11: ['Quality assurance', 'Integrity checks'],
  a12: ['Sentiment scoring', 'Narrative analysis']
};

const AgentSkillsManager = () => {
  const [skills, setSkills] = useState(DEFAULT_SKILLS);
  const [drafts, setDrafts] = useState({});
  const [skillDetails, setSkillDetails] = useState({});

  const addSkill = (agentId) => {
    const skill = drafts[agentId]?.trim();

    if (!skill || skills[agentId]?.some((item) => item.toLowerCase() === skill.toLowerCase())) {
      return;
    }

    setSkills((current) => ({
      ...current,
      [agentId]: [...(current[agentId] || []), skill]
    }));
    setDrafts((current) => ({ ...current, [agentId]: '' }));
    setSkillDetails((current) => ({
      ...current,
      [agentId]: {
        ...(current[agentId] || {}),
        [skill]: current[agentId]?.draft || { description: '', markdown: '' }
      }
    }));
  };

  const removeSkill = (agentId, skill) => {
    setSkills((current) => ({
      ...current,
      [agentId]: current[agentId].filter((item) => item !== skill)
    }));
  };

  const updateSkillDetail = (agentId, field, value) => {
    setSkillDetails((current) => ({
      ...current,
      [agentId]: {
        ...(current[agentId] || {}),
        draft: {
          ...(current[agentId]?.draft || {}),
          [field]: value
        }
      }
    }));
  };

  return (
    <div className="divide-y divide-slate-800">
      {MOCK_AGENTS.map((agent) => (
        <div key={agent.id} className="px-5 py-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div>
              <div className="text-sm font-medium text-slate-200">{agent.name}</div>
              <div className="text-xs text-slate-500">{agent.role}</div>
            </div>
            <Badge variant="purple">{skills[agent.id]?.length || 0} skills</Badge>
          </div>

          <div className="flex flex-wrap gap-2 mb-3">
            {(skills[agent.id] || []).map((skill) => (
              <button
                key={skill}
                type="button"
                onClick={() => removeSkill(agent.id, skill)}
                title={`Remove ${skill}`}
                className="px-2.5 py-1.5 rounded-md text-xs text-purple-300 bg-purple-500/10 border border-purple-500/30 hover:bg-red-500/10 hover:text-red-300 hover:border-red-500/30 transition-colors"
              >
                {skill}
                <SafeIcon name="X" size={12} className="inline ml-1.5" />
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={drafts[agent.id] || ''}
              onChange={(event) => setDrafts((current) => ({ ...current, [agent.id]: event.target.value }))}
              onKeyDown={(event) => event.key === 'Enter' && addSkill(agent.id)}
              placeholder="Name"
              className="flex-1 min-w-0 rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
            />
            <button
              type="button"
              onClick={() => addSkill(agent.id)}
              className="px-3 py-2 rounded-md text-xs font-medium text-purple-300 bg-purple-500/10 border border-purple-500/30 hover:bg-purple-500/20 transition-colors"
            >
              <SafeIcon name="Plus" size={13} className="inline mr-1" />
              Add
            </button>
          </div>

          <div className="mt-2 grid grid-cols-1 gap-2">
            <input
              type="text"
              value={skillDetails[agent.id]?.draft?.description || ''}
              onChange={(event) => updateSkillDetail(agent.id, 'description', event.target.value)}
              placeholder="Description"
              className="min-w-0 rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
            />
            <textarea
              value={skillDetails[agent.id]?.draft?.markdown || ''}
              onChange={(event) => updateSkillDetail(agent.id, 'markdown', event.target.value)}
              placeholder="Markdown — add detailed skill context, instructions, constraints, and examples"
              rows={8}
              className="min-w-0 resize-y rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-xs leading-5 text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
            />
          </div>
        </div>
      ))}
    </div>
  );
};

export default AgentSkillsManager;
