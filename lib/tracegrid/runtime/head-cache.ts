/** Reuses one journal head inside a server instance. A save clears it before and after writing, so the next read checks storage again. */
export function createHeadCache<T>(ttlMs: number) {
  let entry: { at: number; value: T } | undefined;
  let pending: Promise<T> | undefined;
  let generation = 0;
  function clear() { generation += 1; entry = undefined; pending = undefined; }
  return {
    read(load: () => Promise<T>, now = Date.now()): Promise<T> {
      if (entry && now - entry.at < ttlMs) return Promise.resolve(structuredClone(entry.value));
      if (!pending) {
        const token = generation;
        const current = load().then(value => {
          if (token === generation) entry = { at: now, value };
          return value;
        }).finally(() => { if (pending === current) pending = undefined; });
        pending = current;
      }
      return pending.then(value => structuredClone(value));
    },
    clear,
    /** A read that starts while `work` writes can return the head from before the write, so it is not kept or shared afterwards. */
    /** After a confirmed save, `kept` (the commit just written) becomes the head, so the saving step's next read skips storage. */
    async write<R>(work: () => Promise<R>, kept?: () => T): Promise<R> {
      clear();
      try {
        const result = await work();
        clear();
        if (kept) try { entry = { at: Date.now(), value: kept() }; } catch { /* The next read goes to storage. */ }
        return result;
      } finally { if (!entry) clear(); }
    },
  };
}
