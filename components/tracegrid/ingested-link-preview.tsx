'use client';
import { useEffect, useState } from 'react';
import { gridMediaKind, gridUrl, type GridKind } from '@/lib/tracegrid/grid/contracts';
import { PreviewImage } from '@/components/tracegrid/preview-image';

function httpsPage(value: string): boolean {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

/**
 * Display-only preview for an ingested link on the intake portal.
 * A direct image is shown as-is. A public page uses the existing AltGen preview.
 * Nothing here is stored, gated, or sent with the mission. Failures stay on the logo.
 */
export function IngestedLinkPreview({ pageUrl }: { pageUrl: string }) {
  const trimmed = pageUrl.trim();
  const safe = gridUrl(trimmed);
  const direct = safe && gridMediaKind(safe) === 'image' ? safe : null;
  const [previewSrc, setPreviewSrc] = useState<string | null>(direct);
  useEffect(() => {
    setPreviewSrc(direct);
    if (!safe || direct) return;
    const controller = new AbortController();
    let cancel = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch('/api/grid/news/preview', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ items: [{ url: safe }] }),
            cache: 'no-store',
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          });
          if (!response.ok) { await response.body?.cancel().catch(() => undefined); return; }
          const data = await response.json() as { images?: Record<string, string | null> };
          const image = data.images?.[safe];
          if (!cancel) setPreviewSrc(typeof image === 'string' ? image : null);
        } catch { if (!cancel) setPreviewSrc(null); }
      })();
    }, 600);
    return () => { cancel = true; window.clearTimeout(timer); controller.abort(); };
  }, [safe, direct]);
  if (!httpsPage(trimmed)) return null;
  return <PreviewImage previewSrc={direct ?? previewSrc} />;
}

function summaryKind(url: string): 'article' | 'audio' | 'video' {
  const kind: GridKind | null = gridMediaKind(url);
  return kind === 'audio' || kind === 'video' ? kind : 'article';
}

/**
 * Display-only TubeOn summary for an ingested public link.
 * The text is not stored on the mission and does not fill intake.
 */
export function IngestedLinkSummary({ pageUrl }: { pageUrl: string }) {
  const safe = gridUrl(pageUrl.trim());
  const image = Boolean(safe && gridMediaKind(safe) === 'image');
  const [summary, setSummary] = useState<string | null>(null);
  useEffect(() => {
    setSummary(null);
    if (!safe || image) return;
    const controller = new AbortController();
    let cancel = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const waiting = new Set([safe]);
        try {
          for (let attempt = 0; attempt < 3 && waiting.size && !cancel; attempt += 1) {
            const response = await fetch('/api/grid/summary', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ items: [{ url: safe, kind: summaryKind(safe) }] }),
              cache: 'no-store',
              signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
            });
            if (!response.ok) { await response.body?.cancel().catch(() => undefined); return; }
            const data = await response.json() as { summaries?: Record<string, { text?: string | null; pending?: boolean }> };
            const item = data.summaries?.[safe];
            if (typeof item?.text === 'string' && item.text.trim()) {
              if (!cancel) setSummary(item.text.trim());
              return;
            }
            if (!item?.pending) return;
            if (attempt < 2) await new Promise(resolve => window.setTimeout(resolve, 4000));
          }
        } catch { if (!cancel) setSummary(null); }
      })();
    }, 600);
    return () => { cancel = true; window.clearTimeout(timer); controller.abort(); };
  }, [safe, image]);
  if (!summary) return null;
  return <div className="mb-4"><p className="text-xs leading-5 text-slate-400">{summary}</p><p className="mt-1 text-[10px] text-slate-500">Derived summary</p></div>;
}
