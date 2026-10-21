'use client';
import Link from 'next/link';
import { useRuntimeRegistry } from '../runtime-state';
import { INTAKE_RECOVERY_NOTICE } from '@/lib/tracegrid/intake/generation-lifecycle';

export function needsIntakeRecovery(message?:string) {
  return message === INTAKE_RECOVERY_NOTICE;
}

export function IntakeRecoveryHelp({message}:{message?:string}) {
  const {readiness}=useRuntimeRegistry();
  if(!needsIntakeRecovery(message))return null;
  return <div className="mt-2 space-y-2 text-xs leading-5">
    <p>Your objective has not been rejected. Editing it will not release the expired review. Recovery keeps the original result unconfirmed and does not generate another prompt.</p>
    {readiness?.canConfigure
      ? <Link href="/admin#intake-recovery" className="inline-block font-medium underline underline-offset-4">Open intake recovery</Link>
      : <p>Ask your TraceGrid administrator to open Admin → Intake recovery.</p>}
  </div>;
}
