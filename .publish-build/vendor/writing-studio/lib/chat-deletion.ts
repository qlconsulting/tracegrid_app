// General Chat history is stored only in this browser, partitioned by client.
export function deletedChatIds(storage: Pick<Storage, "getItem">, key: string): Set<string> {
  const value = JSON.parse(storage.getItem(`${key}:deleted`) || "[]");
  return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
}
export function deleteBrowserChat<T extends { id: string }>(storage: Pick<Storage, "getItem" | "setItem">, key: string, id: string, threads: T[]): T[] {
  const deleted = deletedChatIds(storage, key); deleted.add(id);
  // Save the marker first so responses in other tabs cannot put the chat back.
  storage.setItem(`${key}:deleted`, JSON.stringify([...deleted]));
  const next = threads.filter((thread) => !deleted.has(thread.id));
  storage.setItem(key, JSON.stringify(next));
  return next;
}
