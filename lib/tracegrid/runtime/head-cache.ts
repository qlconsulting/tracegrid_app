/** Reuses one journal head inside a server instance. A save clears it before writing, so the next read checks storage again. */
export function createHeadCache<T>(ttlMs: number) {
  let entry: { at: number; value: T } | undefined;
  let pending: Promise<T> | undefined;
  let generation = 0;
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
    clear() { generation += 1; entry = undefined; pending = undefined; },
  };
}
