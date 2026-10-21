export type MissionAgentKnowledge = {
  capturedAt: string;
  document: string;
  attachments: { name: string; content: string }[];
  protectedReference: { title: string; version: string; sha256: string } | null;
};

/** Capture mission preparation's RAG, never substitute later global defaults. */
export function captureMissionAgentKnowledge(agentId: string, configuration: Record<string, unknown>, capturedAt: string): MissionAgentKnowledge {
  if (agentId === 'a1') {
    const foundation = configuration.lockedFoundation as { version?: string; documentDigests?: Record<string, string> } | undefined;
    return { capturedAt, document: '', attachments: [], protectedReference: foundation?.version ? {
      title: 'Mission Conductor methodology RAG', version: foundation.version,
      sha256: foundation.documentDigests?.axiom_forge_methodology_rag ?? '',
    } : null };
  }
  const rag = configuration.rag as { document?: unknown; attachments?: unknown } | undefined;
  const attachments = Array.isArray(rag?.attachments) ? rag.attachments.flatMap(item => {
    if (!item || typeof item !== 'object' || typeof item.name !== 'string' || typeof item.content !== 'string') return [];
    return [{ name: item.name, content: item.content }];
  }) : [];
  return { capturedAt, document: typeof rag?.document === 'string' ? rag.document : '', attachments, protectedReference: null };
}
