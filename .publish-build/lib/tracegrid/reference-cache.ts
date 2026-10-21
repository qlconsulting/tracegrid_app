/** Share bounded reference-table reads across agent phases; failed reads remain retryable. */
export function cachedReferenceRead<T>(read: () => Promise<T>, now = Date.now, ttlMs = 60000): () => Promise<T> {
  let cached: { until: number; result: Promise<T> } | undefined;
  return () => {
    if (cached && now() < cached.until) return cached.result;
    const next = { until: now() + ttlMs, result: Promise.resolve().then(read) };
    next.result = next.result.catch(error => {
      if (cached === next) cached = undefined;
      throw error;
    });
    cached = next;
    return next.result;
  };
}
