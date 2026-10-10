'use client';
import { useEffect, useRef, useState } from 'react';
import AxiomForgeApp from '@/vendor/axiom-forge/app/axiom/App';
import { readApiJson } from '@/lib/tracegrid/api-response';
import type { MissionView } from '@/lib/tracegrid/conductor/interactive';
import { specificationFromForge } from '@/lib/tracegrid/axiom-forge-mission-lock';
import { missionCommand } from '@/components/tracegrid/mission-command';

const RUN_ID = /^conductor_[0-9a-f-]{36}$/i;

async function readMission(runId: string) {
  const response = await fetch(`/api/missions?runId=${encodeURIComponent(runId)}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  return readApiJson<MissionView>(response, 'This mission could not be opened.');
}

export function LockedMissionForge({ runId }: { runId: string }) {
  const [view, setView] = useState<MissionView | null>(null);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);
  const viewRef = useRef<MissionView | null>(null);
  const returnHref = `/mission?run=${encodeURIComponent(runId)}`;
  viewRef.current = view;

  useEffect(() => {
    if (!RUN_ID.test(runId)) { setError('This link does not identify a saved mission.'); return; }
    let stopped = false;
    readMission(runId).then(next => { if (!stopped) setView(next); }).catch(failure => {
      if (!stopped) setError(failure instanceof Error ? failure.message : 'This mission could not be opened.');
    });
    return () => { stopped = true; };
  }, [runId]);

  const status = view?.specificationSetup?.status;
  useEffect(() => {
    if (!view || (status !== 'generating' && status !== 'indeterminate')) return;
    let stopped = false;
    const timer = setTimeout(() => {
      readMission(runId).then(next => { if (!stopped) setView(next); }).catch(failure => {
        if (!stopped) setError(failure instanceof Error ? failure.message : 'Saved status is unavailable. This mission was not cleared.');
      });
    }, 3000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [runId, status, view]);

  async function onForgeGenerate(forgeState: unknown) {
    try {
      const current = viewRef.current;
      const setup = current?.specificationSetup;
      const purpose = setup?.state?.mission.purpose ?? '';
      if (!setup || setup.mode !== 'manual' || !purpose) throw new Error('This mission is not waiting for Axiom Forge specifications.');
      if (setup.status === 'generating' || setup.status === 'indeterminate') throw new Error(setup.error || 'The saved generation is still in progress. This mission was not cleared.');
      if (setup.status !== 'editing') throw new Error('Accept the current specifications or start over before generating again.');
      const state = specificationFromForge(forgeState as Parameters<typeof specificationFromForge>[0], purpose);
      const saved = await missionCommand({ action: 'configure-conductor', runId, commandId: crypto.randomUUID(), revision: setup.revision, command: { action: 'save-conductor', state, step: 7 } });
      const savedSetup = saved.specificationSetup;
      if (!savedSetup) throw new Error('The saved specification could not be confirmed.');
      const next = await missionCommand({ action: 'configure-conductor', runId, commandId: crypto.randomUUID(), revision: savedSetup.revision, command: { action: 'generate-conductor' } });
      viewRef.current = next;
      setView(next);
      const ready = next.specificationSetup;
      if (ready?.status !== 'review' || !ready.outputs?.system || !ready.digest) throw new Error(ready?.error || 'The specification was not ready to accept.');
      return { system: ready.outputs.system, doctrine: ready.outputs.doctrine, spec: ready.outputs.spec };
    } catch (failure) {
      const next = await readMission(runId).catch(() => null);
      if (next) { viewRef.current = next; setView(next); }
      throw failure;
    }
  }

  async function onAcceptSpecifications() {
    const setup = viewRef.current?.specificationSetup;
    if (!setup || setup.status !== 'review' || !setup.digest || !setup.outputs) throw new Error('Accept the specifications from the output screen after they are ready.');
    setAccepting(true);
    try {
      await missionCommand({ action: 'configure-conductor', runId, commandId: crypto.randomUUID(), revision: setup.revision, command: { action: 'accept-conductor', accepted: true, digest: setup.digest } });
      window.location.assign(returnHref);
    } catch (failure) {
      setAccepting(false);
      throw failure instanceof Error ? failure : new Error('The specifications could not be accepted.');
    }
  }

  async function onLockedPurge() {
    const setup = viewRef.current?.specificationSetup;
    if (!setup) return;
    if (setup.status === 'generating' || setup.status === 'indeterminate') throw new Error(setup.error || 'The saved generation is still in progress. This mission was not cleared.');
    if (setup.status !== 'review' && setup.status !== 'failed') return;
    const next = await missionCommand({ action: 'configure-conductor', runId, commandId: crypto.randomUUID(), revision: setup.revision, command: { action: 'restart-conductor' } });
    viewRef.current = next;
    setView(next);
  }

  if (error && !view) return <p role="alert" className="p-8 text-sm text-amber-200">{error}</p>;
  if (!view) return <p role="status" className="p-8 text-sm text-slate-300">Locking this mission into Axiom Forge…</p>;
  const setup = view.specificationSetup;
  if (!setup || setup.mode !== 'manual') return <section className="p-8 text-sm leading-6 text-slate-300"><p>Choose Configure with Axiom Forge from this mission. This page will not start another mission or clear the one you opened.</p><a className="mt-4 inline-block text-violet-300 underline" href={returnHref}>Return to the mission</a></section>;
  if (setup.status === 'accepted') return <section className="p-8 text-sm leading-6 text-slate-300"><p>These specifications are already assigned. Returning opens the mission execution step that follows.</p><a className="mt-4 inline-block text-violet-300 underline" href={returnHref}>Return to mission execution</a></section>;
  const purpose = setup.state?.mission.purpose ?? '';
  if (!purpose) return <p role="alert" className="p-8 text-sm text-amber-200">The accepted mission text is missing. It was not replaced.</p>;
  if (setup.status === 'generating' || setup.status === 'indeterminate') return <section role="status" className="p-8 text-sm leading-6 text-slate-300"><p>{setup.error || (setup.status === 'generating' ? 'The saved generation is in progress. This mission stays locked.' : 'The generation outcome is unconfirmed. This mission was not cleared.')}</p></section>;

  return <div className="h-full">
    {error && <p role="alert" className="px-8 pt-4 text-sm text-amber-200">{error}</p>}
    <AxiomForgeApp
      key={setup.status}
      lockedMission={{ purpose, state: setup.state }}
      onForgeGenerate={onForgeGenerate}
      onAcceptSpecifications={onAcceptSpecifications}
      onLockedPurge={onLockedPurge}
      acceptingSpecifications={accepting}
      specificationOutputs={setup.status === 'review' && setup.outputs?.system ? setup.outputs : null}
      openSpecificationOutputs={setup.status === 'review' && Boolean(setup.outputs?.system)}
      lockedNotice={setup.status === 'failed' ? setup.error || 'Specification generation failed. Start over to choose again. This mission was not cleared.' : ''}
    />
  </div>;
}
