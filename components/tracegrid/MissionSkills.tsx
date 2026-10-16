'use client';
import { useState } from 'react';
import { useRuntimeRegistry } from './runtime-state';
import { useAgentConfiguration } from './agent-config-state';
import { SkillPicker } from './SkillPicker';
import { BUILT_IN_SKILLS, selectedSkillIds, withRequiredSkills, type BuiltInSkillId, type MissionSkillAssignment } from '@/lib/tracegrid/skills';
export function MissionSkills({ value = [], onChange, disabled = false }: { value?: MissionSkillAssignment[]; onChange(value: MissionSkillAssignment[]): void; disabled?: boolean }) {
  const { registry, loading: agentsLoading } = useRuntimeRegistry();
  const defaults = useAgentConfiguration('skills'); const [agentId, setAgentId] = useState('a1');
  const agent = registry.agents.find(item => item.id === agentId);
  const override = value.find(item => item.agentId === agentId);
  const selected = selectedSkillIds(agentId, { skills: defaults.saved[agentId] }, { skillAssignments: value });
  function change(skillIds: BuiltInSkillId[]) { onChange([...value.filter(item => item.agentId !== agentId), { agentId, skillIds }]); }
  return <fieldset disabled={disabled || defaults.loading || agentsLoading || Boolean(defaults.error)} className="space-y-4 rounded-xl border border-slate-700/60 p-5">
    <legend className="px-2 text-base font-medium text-slate-200">Mission Conductor · Agent skills</legend>
    <p className="text-xs leading-5 text-slate-400">Collection agents run without governing skills. The Mission Conductor always runs Refract and Human Touch; every other agent always runs Refract. Override additional skills for this mission; Save Draft keeps your choices without using AI credits.</p>
    {defaults.error && <p role="alert" className="text-xs text-red-300">{defaults.error}</p>}
    <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end"><label className="min-w-0 flex-1 text-xs text-slate-400">Agent<select aria-label="Agent for mission skills" value={agentId} onChange={event => setAgentId(event.target.value)} className="mt-2 block w-full rounded-md border border-slate-700 bg-slate-900 p-2.5 text-sm text-slate-200">{registry.agents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button type="button" disabled={!override} onClick={() => onChange(value.filter(item => item.agentId !== agentId))} className="self-start rounded-md border border-slate-700 px-3 py-2.5 text-xs text-slate-300 disabled:opacity-40 sm:self-auto">Use agent defaults</button></div>
    <p className="text-xs text-purple-300">{agent?.name ?? 'Loading agent…'} · {override ? 'Customized for this mission' : 'Using agent defaults'} · {selected.length} selected</p>
    <SkillPicker agentId={agentId} value={selected} onChange={change} />
    {value.length > 0 && <div className="space-y-2 border-t border-slate-800 pt-3"><h3 className="text-xs font-medium text-slate-300">Mission overrides</h3>{value.map(assignment => <p key={assignment.agentId} className="text-xs leading-5 text-slate-400"><span className="text-slate-200">{registry.agents.find(item => item.id === assignment.agentId)?.name ?? assignment.agentId}:</span> {withRequiredSkills(assignment.agentId, assignment.skillIds).map(id => BUILT_IN_SKILLS.find(item => item.id === id)?.name).join(', ')}</p>)}</div>}
  </fieldset>;
}
