"use client";
import { useState } from "react";
import type { ExtractedWebAsset } from "@/vendor/writing-studio/lib/general-chat-tools";

function ExtractedAsset({ asset }: { asset: ExtractedWebAsset }) {
  const [failed, setFailed] = useState(false);
  return <figure className="min-w-0 overflow-hidden rounded-lg border border-[#332b45]">
    {asset.kind === "image" && !failed && <a href={asset.url} target="_blank" rel="noopener noreferrer">
      {/* The URL is an observed, server-validated public asset, not model Markdown. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset.url} alt={asset.alt || "Extracted page image"} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="max-h-80 w-full object-contain" />
    </a>}
    <figcaption className="p-3 text-xs leading-5">
      {asset.alt && <p className="mb-1 text-[#CBD5E1]">{asset.alt}</p>}
      {asset.position && <p className="mb-1 text-[10px] text-[#a5a0b3]">{asset.position}</p>}
      <div className="flex flex-wrap gap-3"><a href={asset.url} target="_blank" rel="noopener noreferrer" className="text-[#a78bfa] hover:underline">Open {asset.kind}</a><a href={asset.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#a78bfa] hover:underline">Source page</a></div>
      {failed && <p className="mt-1 text-[#a5a0b3]">The image host could not load a preview. Open the image to view it.</p>}
    </figcaption>
  </figure>;
}
export function ChatExtractedAssets({ assets }: { assets: ExtractedWebAsset[] }) {
  if (!assets.length) return null;
  return <div className="mt-3 grid gap-3" aria-label="Extracted media">{assets.slice(0, 8).map(asset => <ExtractedAsset key={asset.url} asset={asset} />)}</div>;
}
