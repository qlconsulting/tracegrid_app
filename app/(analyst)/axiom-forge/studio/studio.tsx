'use client';

// The upstream workflow is preserved with owner-requested wording and logo
// substitutions. Styles stay isolated from the other application pages.
import AxiomForgeApp from '@/vendor/axiom-forge/app/axiom/App';
import { LockedMissionForge } from './mission-lock';

export default function AxiomForgeStudio({ runId = '' }: { runId?: string }) {
  if (runId) return <LockedMissionForge runId={runId} />;
  return <AxiomForgeApp />;
}
