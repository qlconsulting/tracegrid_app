import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeExternalReportUrl } from "@/vendor/writing-studio/lib/governed-report";
import type { AssistantResponseFormat } from "@/vendor/writing-studio/lib/assistant-response-format";

export function ChatResponse({ content, format }: { content: string; format?: AssistantResponseFormat }) {
  if (format === "json" || format === "code") return <pre className="max-w-full overflow-x-auto whitespace-pre rounded-lg border border-[#332b45] bg-[#12101c] p-3 text-xs leading-5"><code>{content}</code></pre>;
  return <div className="min-w-0 space-y-3 break-words">
    <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={{
      p: ({ children }) => <p className="whitespace-pre-wrap leading-6">{children}</p>,
      strong: ({ children }) => <strong className="font-semibold text-[#F5F7FB]">{children}</strong>,
      a: ({ href, children }) => {
        const url = safeExternalReportUrl(href || "");
        return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="break-words text-[#a78bfa] underline underline-offset-2 hover:text-[#c4b5fd]">{children}</a> : <span>{children}</span>;
      },
      h1: ({ children }) => <h3 className="text-base font-semibold text-[#F5F7FB]">{children}</h3>,
      h2: ({ children }) => <h3 className="text-sm font-semibold text-[#F5F7FB]">{children}</h3>,
      h3: ({ children }) => <h4 className="text-sm font-semibold text-[#F5F7FB]">{children}</h4>,
      ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
      ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
      blockquote: ({ children }) => <blockquote className="border-l-2 border-[#a78bfa] pl-3 text-[#a5a0b3]">{children}</blockquote>,
      pre: ({ children }) => <pre className="max-w-full overflow-x-auto rounded-lg border border-[#332b45] bg-[#12101c] p-3 text-xs">{children}</pre>,
      table: ({ children }) => <div className="max-w-full overflow-x-auto"><table className="w-full border-collapse text-left text-xs">{children}</table></div>,
      th: ({ children }) => <th className="border border-[#332b45] px-3 py-2 font-semibold text-[#F5F7FB]">{children}</th>,
      td: ({ children }) => <td className="border border-[#332b45] px-3 py-2 align-top">{children}</td>,
      // Remote image Markdown is not necessary to answer a text inquiry.
      img: ({ alt }) => <span>{alt}</span>,
    }}>{content}</ReactMarkdown>
  </div>;
}
