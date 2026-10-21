'use client';

type Refinement = { id: string; gap: string; proposal: string };
type Decision = { id: string; decision: string };

export function PlanRefinements({ refinements, decisions, accepted, disabled, clarification, onClarification, onApprove, onClarify, onIgnore, inputId = 'plan-clarification' }: {
  refinements: Refinement[];
  decisions: Decision[];
  accepted: boolean;
  disabled: boolean;
  clarification: string;
  onClarification: (value: string) => void;
  onApprove: (id: string) => void;
  onClarify: () => void;
  onIgnore: () => void;
  inputId?: string;
}) {
  if (!refinements.length) return null;
  const open = refinements.filter(item => !decisions.some(decision => decision.id === item.id));
  return <div className="rounded-lg border border-slate-800 p-4">
    <h3 className="text-sm font-medium text-white">Coverage refinements</h3>
    <ul className="mt-2 space-y-3">{refinements.map(item => {
      const decision = decisions.find(entry => entry.id === item.id);
      return <li key={item.id} className="text-xs leading-5 text-slate-300">
        <p className="text-slate-200">{item.gap}</p>
        <p className="mt-1 text-slate-400">{item.proposal}</p>
        {decision && <p className="mt-1 text-slate-500">Recorded: {decision.decision}</p>}
        {accepted && !decision && <button type="button" onClick={() => onApprove(item.id)} disabled={disabled} className="mt-2 rounded-lg border border-violet-500/40 px-3 py-1.5 text-xs text-violet-200 disabled:opacity-40">Approve refinement</button>}
      </li>;
    })}</ul>
    {!accepted && <p className="mt-3 text-xs leading-5 text-slate-400">These refinements are part of the plan you accept. Collection waits for that acceptance. Chat cannot approve the plan.</p>}
    {accepted && open.length > 0 && <div className="mt-4 space-y-3 border-t border-slate-800 pt-3">
      <p className="text-xs leading-5 text-slate-400">Execution continues. Approving a refinement applies it. A scope clarification updates this plan and continues. Neither asks you to approve the collection plan again. Leaving the gaps disclosed does not stop the mission.</p>
      <label htmlFor={inputId} className="block text-xs text-slate-300">Scope clarification</label>
      <textarea id={inputId} value={clarification} onChange={event => onClarification(event.target.value)} maxLength={2000} disabled={disabled} className="min-h-20 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200" placeholder="Name the sources or limits to use. This updates the accepted plan and continues." />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onClarify} disabled={disabled || clarification.trim().length < 1} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-40">Apply scope clarification</button>
        <button type="button" onClick={onIgnore} disabled={disabled} className="rounded-lg border border-slate-600 px-4 py-2 text-xs text-slate-300 disabled:opacity-40">Leave gaps disclosed</button>
      </div>
    </div>}
  </div>;
}
