function media(value: unknown): { mediaType: string; body: string } | null {
  if (!value || typeof value !== 'object' || !('encoding' in value) || !('body' in value) || !('mediaType' in value)) return null;
  const record = value as { encoding?: unknown; body?: unknown; mediaType?: unknown };
  if (record.encoding !== 'base64' || typeof record.body !== 'string' || typeof record.mediaType !== 'string') return null;
  if (!/^image\/[a-z0-9.+-]+$/.test(record.mediaType) && record.mediaType !== 'application/pdf') return null;
  return { mediaType: record.mediaType, body: record.body };
}

function textBlock(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as { mediaType?: unknown; text?: unknown; content?: unknown };
  if (record.mediaType === 'text/plain' && typeof record.text === 'string') return record.text;
  if (!Array.isArray(record.content)) return null;
  const lines = record.content.flatMap(part => {
    if (!part || typeof part !== 'object' || !('type' in part)) return [];
    const item = part as { type?: unknown; text?: unknown };
    return item.type === 'text' && typeof item.text === 'string' ? [item.text] : [];
  });
  return lines.length ? lines.join('\n\n') : null;
}

export function RenderedToolResult({ value }: { value: unknown }) {
  const file = media(value);
  if (file?.mediaType.startsWith('image/')) return <img alt="Provider result" src={`data:${file.mediaType};base64,${file.body}`} className="max-h-96 max-w-full rounded border border-slate-800" />;
  if (file?.mediaType === 'application/pdf') return <iframe title="Provider PDF result" src={`data:application/pdf;base64,${file.body}`} className="h-96 w-full rounded border border-slate-800 bg-white" />;
  const text = textBlock(value);
  if (text) return <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{text}</p>;
  return <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-950 p-3 text-xs text-slate-300">{JSON.stringify(value, null, 2)}</pre>;
}
