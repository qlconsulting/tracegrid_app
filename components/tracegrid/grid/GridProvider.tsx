'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { readApiJson } from '@/lib/tracegrid/api-response';
import { readGridLocal, writeGridLocal } from '@/lib/tracegrid/grid/local-library';
import type { GridAsset, GridLibrary } from '@/lib/tracegrid/grid/contracts';
const empty: GridLibrary = { assets: [], articles: [], missions: [] };
type ContextType = GridLibrary & { loading: boolean; error: string; localError: string; refresh: () => Promise<void>; save: (asset: GridAsset) => Promise<void>; remove: (asset: GridAsset) => Promise<void> };
const Context = createContext<ContextType | null>(null);
export function GridProvider({ owner, children }: { owner: string; children: React.ReactNode }) {
  const [library, setLibrary] = useState(empty), [local, setLocal] = useState<GridAsset[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [localError, setLocalError] = useState('');
  const pending = useRef(false);
  const refresh = useCallback(async () => {
    if (pending.current) return; pending.current = true; setLoading(true); setError('');
    try { setLibrary(await readApiJson<GridLibrary>(await fetch('/api/grid/library', { cache: 'no-store', signal: AbortSignal.timeout(30000) }), 'Mission media could not be loaded.')); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Mission media could not be loaded.'); }
    finally { pending.current = false; setLoading(false); }
  }, []);
  useEffect(() => { let alive = true; void readGridLocal(owner).then(items => { if (alive) setLocal(items); }).catch(failure => { if (alive) setLocalError(failure.message); }); void refresh(); return () => { alive = false; }; }, [owner, refresh]);
  const save = useCallback(async (asset: GridAsset) => {
    await writeGridLocal(owner, asset);
    setLocal(items => [asset, ...items.filter(item => item.id !== asset.id)]); setLocalError('');
  }, [owner]);
  const remove = useCallback(async (asset: GridAsset) => { await writeGridLocal(owner, asset, true); setLocal(items => items.filter(item => item.id !== asset.id)); }, [owner]);
  const merged = new Map(library.assets.map(asset => [asset.id, asset]));
  for (const asset of local) if (asset.origin !== 'mission' || merged.has(asset.id)) merged.set(asset.id, { ...merged.get(asset.id), ...asset });
  return <Context.Provider value={{ ...library, assets: [...merged.values()].sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)), loading, error, localError, refresh, save, remove }}>{children}</Context.Provider>;
}
export function useGrid() { const context = useContext(Context); if (!context) throw new Error('The Grid provider is unavailable.'); return context; }
