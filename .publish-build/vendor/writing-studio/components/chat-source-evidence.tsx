import { ExternalLink } from "lucide-react";
import type { GeneralChatScrapeSource } from "@/vendor/writing-studio/lib/general-chat-tools";
import { compactSourceExcerpt } from "@/vendor/writing-studio/lib/assistant-web-intent";

export function ChatSourceEvidence({ sources }: { sources: GeneralChatScrapeSource[] }) {
  if (!sources.length) return null;
  return <details className="mt-3 border-t border-[#332b45] pt-2">
    <summary className="cursor-pointer text-xs font-medium text-[#CBD5E1]">Sources · {sources.length}</summary>
    <div className="mt-2 max-h-72 space-y-1 overflow-y-auto pr-1">
      {sources.map((source, index) => {
        const excerpt = compactSourceExcerpt(source.evidence.find(value => !/^\s*[\[{]/.test(value)) || "");
        return <div key={`${source.url}-${index}`} className="flex items-start gap-2 py-1 text-xs">
          <span className="shrink-0 text-[#a5a0b3]">[{index + 1}]</span>
          <div className="min-w-0 flex-1">
            <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 text-[#a78bfa] hover:underline"><span className="line-clamp-1 break-all">{source.title}</span><ExternalLink className="size-3 shrink-0" /></a>
            <details className="text-[10px] text-[#a5a0b3]">
              <summary className="cursor-pointer">Verification details</summary>
              <p className="mt-1">{source.publisher || new URL(source.url).hostname} · {source.verification || source.reviewType || "Source extract"}{source.retrievedAt ? ` · ${source.retrievedAt.slice(0, 10)}` : ""}</p>
              {source.publishedAt && <p>Published: {source.publishedAt}</p>}
              {source.limitation && <p className="mt-1 leading-4">{compactSourceExcerpt(source.limitation, 180)}</p>}
              {excerpt && <p className="mt-1 border-l border-[#332b45] pl-2 leading-4">{excerpt}</p>}
            </details>
          </div>
        </div>;
      })}
    </div>
  </details>;
}
