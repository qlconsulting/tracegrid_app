'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { IntelligenceDictionary } from '@/lib/tracegrid/intelligence/dictionary-types';
import { TRACEGRID_TENANT_ID } from '@/lib/tracegrid/intelligence/tenant';

const Context = createContext<{ dictionary: IntelligenceDictionary | null; request: () => void }>({ dictionary: null, request: () => {} });
const Tenant = createContext(TRACEGRID_TENANT_ID);
const sessions = new Map<string, Promise<IntelligenceDictionary | null>>();

/**
 * One dictionary request for the life of a tenant workspace session, made only once a consumer such as the dashboard
 * mounts. Intake and other workspace pages never call it, and the live poll does not call it again.
 */
export function IntelligenceDictionaryProvider({ sessionId, tenantId = TRACEGRID_TENANT_ID, children }: { sessionId: string; tenantId?: string; children: ReactNode }) {
  const [dictionary, setDictionary] = useState<IntelligenceDictionary | null>(null);
  const [wanted, setWanted] = useState(false);
  const request = useCallback(() => setWanted(true), []);
  const scope = `${tenantId}\0${sessionId}`;
  useEffect(() => {
    if (!wanted) return;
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
  }, [scope, wanted]);
  const value = useMemo(() => ({ dictionary, request }), [dictionary, request]);
  return <Tenant.Provider value={tenantId}><Context.Provider value={value}>{children}</Context.Provider></Tenant.Provider>;
}

export function useIntelligenceDictionary() {
  const { dictionary, request } = useContext(Context);
  useEffect(() => { request(); }, [request]);
  return dictionary;
}

export function useIntelligenceTenantId() {
  return useContext(Tenant);
}
