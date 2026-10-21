'use client';
import { useEffect, useState } from 'react';
import { BUILT_IN_SKILLS, governanceSkillIds, isCollectionAgent, requiredBuiltInSkillIdsFor, withRequiredSkills, type BuiltInSkillId } from '@/lib/tracegrid/skills';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
type SourceDocument = { name: string; content: string; sha256: string };
export function SkillPicker({ agentId, value, onChange, disabled = false }: { agentId: string; value: BuiltInSkillId[]; onChange(value: BuiltInSkillId[]): void; disabled?: boolean }) {
  const [viewing, setViewing] = useState<BuiltInSkillId | null>(null);
  const [documents, setDocuments] = useState<SourceDocument[]>([]);
  const [error, setError] = useState(''); const [source, setSource] = useState('guidance');
  const skill = BUILT_IN_SKILLS.find(item => item.id === viewing);
  const required = requiredBuiltInSkillIdsFor(agentId);
  const governingDisabled: readonly BuiltInSkillId[] = isCollectionAgent(agentId) ? governanceSkillIds : [];
  const selected = withRequiredSkills(agentId, value);
  useEffect(() => {
    if (!viewing) return;
    const controller = new AbortController(); setDocuments([]); setError(''); setSource('guidance');
    fetch(`/api/agent-skills?id=${viewing}`, { signal: controller.signal }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error?.message ?? 'Skill sources could not be loaded.'); if (!controller.signal.aborted) setDocuments(data.documents); }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [viewing]);
  const selectedDocument = documents.find(document => document.name === source);
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {BUILT_IN_SKILLS.map(item => <section key={item.id} className={`min-w-0 rounded-lg border p-3 ${selected.includes(item.id) ? 'border-purple-500/40 bg-purple-500/10' : 'border-slate-800 bg-slate-950/30'}`}>
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" aria-label={`${item.name} skill`} checked={selected.includes(item.id)} disabled={disabled || required.includes(item.id) || governingDisabled.includes(item.id)} onChange={event => onChange(withRequiredSkills(agentId, event.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id)))} className="mt-1 accent-purple-500" />
          <span><span className="block text-sm font-medium text-slate-200">{item.name}{required.includes(item.id) && <span className="ml-2 text-[10px] font-normal text-purple-300">Always active</span>}{governingDisabled.includes(item.id) && <span className="ml-2 text-[10px] font-normal text-slate-500">Off for collection</span>}</span><span className="mt-1 block text-xs leading-5 text-slate-400">{item.description}</span></span>
        </label>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-6"><span className="text-[11px] text-slate-500">{item.bestFor}</span><button type="button" onClick={() => setViewing(item.id)} className="text-xs text-purple-300 hover:text-purple-200" aria-label={`Read ${item.name} instructions`}>Read instructions</button></div>
      </section>)}
    </div>
    <Dialog open={Boolean(skill)} onOpenChange={open => { if (!open) setViewing(null); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto border-slate-700 bg-slate-950 text-slate-200 sm:max-w-3xl">
        <DialogHeader><DialogTitle>{skill?.name}</DialogTitle><DialogDescription>{skill?.description}</DialogDescription></DialogHeader>
        {skill && <><p className="text-xs text-slate-400">{skill.source.startsWith('https:') ? <a href={skill.source} target="_blank" rel="noreferrer" className="text-purple-300">Original skill source</a> : skill.source} · Version {skill.version}</p>
          <label className="text-xs text-slate-400">Document<select aria-label="Skill document" value={source} onChange={event => setSource(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-700 bg-slate-900 p-2 text-slate-200"><option value="guidance">TraceGrid execution guidance</option>{documents.map(document => <option key={document.name} value={document.name}>{document.name}</option>)}</select></label>
          {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
          <pre className="whitespace-pre-wrap break-words rounded-lg border border-slate-800 p-4 font-sans text-sm leading-6">{selectedDocument?.content ?? skill.instructions}</pre>
          <p className="break-all text-[11px] text-slate-500">{selectedDocument ? `Source checksum: ${selectedDocument.sha256}` : 'Guidance is adapted to TraceGrid’s execution environment. Original documents and references are available above.'}</p></>}
      </DialogContent>
    </Dialog>
  </>;
}
