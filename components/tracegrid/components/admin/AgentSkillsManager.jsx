'use client';

import React, { useState } from 'react';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { useAgentConfiguration } from '@/components/tracegrid/agent-config-state';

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
  const [skills, setSkills] = useState({});
  const persistence = useAgentConfiguration('skills');
  const { registry } = useRuntimeRegistry();
  const [drafts, setDrafts] = useState({});
  const [skillDetails, setSkillDetails] = useState({});
  const skillsFor = id => skills[id] ?? persistence.saved[id]?.skills ?? DEFAULT_SKILLS[id] ?? [];
  const detailsFor = id => skillDetails[id] ?? persistence.saved[id]?.details ?? {};

  const addSkill = (agentId) => {
    const skill = drafts[agentId]?.trim();

    if (!skill || skillsFor(agentId).some((item) => item.toLowerCase() === skill.toLowerCase())) {
      return;
    }

    setSkills((current) => ({
      ...current,
      [agentId]: [...skillsFor(agentId), skill]
    }));
    setDrafts((current) => ({ ...current, [agentId]: '' }));
    setSkillDetails((current) => ({
      ...current,
      [agentId]: {
        ...detailsFor(agentId),
        [skill]: detailsFor(agentId).draft || { description: '', markdown: '' }
      }
    }));
  };

  const removeSkill = (agentId, skill) => {
    setSkills((current) => ({
      ...current,
      [agentId]: skillsFor(agentId).filter((item) => item !== skill)
    }));
  };

  const updateSkillDetail = (agentId, field, value) => {
    setSkillDetails((current) => ({
      ...current,
      [agentId]: {
        ...detailsFor(agentId),
        draft: {
          ...(detailsFor(agentId).draft || {}),
          [field]: value
        }
      }
    }));
  };

  return (
    <fieldset disabled={persistence.loading || Boolean(persistence.busy)} className="divide-y divide-slate-800">
      {persistence.error && <p role="alert" className="px-5 py-3 text-xs text-red-300">{persistence.error}</p>}
      {registry.agents.map((agent) => (
        <div key={agent.id} className="px-5 py-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div>
              <div className="text-sm font-medium text-slate-200">{agent.name}</div>
              <div className="text-xs text-slate-500">{agent.role}</div>
            </div>
            <Badge variant="purple">{skillsFor(agent.id).length} skills</Badge>
          </div>

          <div className="flex flex-wrap gap-2 mb-3">
            {skillsFor(agent.id).map((skill) => (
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
              value={detailsFor(agent.id).draft?.description || ''}
              onChange={(event) => updateSkillDetail(agent.id, 'description', event.target.value)}
              placeholder="Description"
              className="min-w-0 rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
            />
            <textarea
              value={detailsFor(agent.id).draft?.markdown || ''}
              onChange={(event) => updateSkillDetail(agent.id, 'markdown', event.target.value)}
              placeholder="Markdown — add detailed skill context, instructions, constraints, and examples"
              rows={8}
              className="min-w-0 resize-y rounded-md bg-slate-950 border border-slate-700 px-3 py-2 text-xs leading-5 text-slate-200 placeholder:text-slate-600 focus:outline-hidden focus:border-purple-500"
            />
          </div>
          <div className="mt-3 flex items-center justify-between gap-3"><button type="button" onClick={() => persistence.save(agent.id, { skills: skillsFor(agent.id), details: detailsFor(agent.id) })} className="rounded-md border border-purple-500/30 bg-purple-500/10 px-3 py-1.5 text-xs text-purple-300 disabled:opacity-50">{persistence.busy === agent.id ? 'Saving…' : 'Save skills'}</button><span className="text-xs text-slate-500">{persistence.saved[agent.id] ? 'Stored configuration' : 'Template · save to apply'}</span></div>
        </div>
      ))}
    </fieldset>
  );
};

export default AgentSkillsManager;
