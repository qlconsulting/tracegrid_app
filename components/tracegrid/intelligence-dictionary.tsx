'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { IntelligenceDictionary } from '@/lib/tracegrid/intelligence/dictionary-types';

const Context = createContext<IntelligenceDictionary | null>(null);
const sessions = new Map<string, Promise<IntelligenceDictionary | null>>();

/** One dictionary request for the life of a workspace session. The live poll does not call this again. */
export function IntelligenceDictionaryProvider({ sessionId, children }: { sessionId: string; children: ReactNode }) {
  const [dictionary, setDictionary] = useState<IntelligenceDictionary | null>(null);
  useEffect(() => {
    let cancelled = false;
    const existing = sessions.get(sessionId);
    const load = existing ?? fetch('/api/intelligence-dictionary', { cache: 'no-store' }).then(async response => response.ok ? await response.json() as IntelligenceDictionary : null).catch(() => null);
    if (!existing) sessions.set(sessionId, load);
    void load.then(value => { if (!cancelled) setDictionary(value); });
    return () => { cancelled = true; };
  }, [sessionId]);
  return <Context.Provider value={dictionary}>{children}</Context.Provider>;
}

export function useIntelligenceDictionary() {
  return useContext(Context);
}
