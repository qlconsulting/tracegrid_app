'use client';
import { useEffect, useState } from 'react';

/** Same file TraceGridMark and TraceGridLogo use in the workspace sidebar. */
export const TRACEGRID_PREVIEW_MARK = '/tracegrid-logo.png';

/**
 * Required preview slot for in-app story, ad, and page cards.
 * Grid Live news uses PreviewImage now. Future Rival Ads, Follow.it, and other ingested-image previews must import PreviewImage and pass previewSrc. Do not render a separate image.
 */
export function PreviewImage({ previewSrc }: { previewSrc?: string | null }) {
  const requested = previewSrc?.trim() || TRACEGRID_PREVIEW_MARK;
  const [src, setSrc] = useState(requested);
  useEffect(() => { setSrc(requested); }, [requested]);
  const mark = src === TRACEGRID_PREVIEW_MARK;
  return <div className="relative mb-3 w-full shrink-0 overflow-hidden rounded-lg border border-[#252530] bg-[#111118]">
    <div aria-hidden style={{ paddingTop: '56.25%' }} />
    <img src={src} alt="" data-preview-slot="" onError={() => setSrc(TRACEGRID_PREVIEW_MARK)} className={mark ? 'absolute inset-0 size-full object-contain p-6' : 'absolute inset-0 size-full object-cover'} />
  </div>;
}
