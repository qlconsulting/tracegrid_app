'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { IntelligenceDictionary } from '@/lib/tracegrid/intelligence/dictionary-types';
import { TRACEGRID_TENANT_ID } from '@/lib/tracegrid/intelligence/tenant';

const Context = createContext<IntelligenceDictionary | null>(null);
const Tenant = createContext(TRACEGRID_TENANT_ID);
const sessions = new Map<string, Promise<IntelligenceDictionary | null>>();

/** One dictionary request for the life of a tenant workspace session. The live poll does not call this again. */
export function IntelligenceDictionaryProvider({ sessionId, tenantId = TRACEGRID_TENANT_ID, children }: { sessionId: string; tenantId?: string; children: ReactNode }) {
  const [dictionary, setDictionary] = useState<IntelligenceDictionary | null>(null);
  const scope = `${tenantId}\0${sessionId}`;
  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    const existing = sessions.get(scope);
    const load = existing ?? fetch('/api/intelligence-dictionary', { cache: 'no-store' }).then(async response => response.ok ? await response.json() as IntelligenceDictionary : null).catch(() => null);
    if (!existing) sessions.set(scope, load);
    void load.then(value => {
      if (cancelled) return;
      const apply = () => { if (!cancelled) setDictionary(value); };
      if (typeof window.requestAnimationFrame === 'function') frame = window.requestAnimationFrame(apply);
      else apply();
    });
    return () => { cancelled = true; if (frame) window.cancelAnimationFrame(frame); };
  }, [scope]);
  return <Tenant.Provider value={tenantId}><Context.Provider value={dictionary}>{children}</Context.Provider></Tenant.Provider>;
}

export function useIntelligenceDictionary() {
  return useContext(Context);
}

export function useIntelligenceTenantId() {
  return useContext(Tenant);
}
