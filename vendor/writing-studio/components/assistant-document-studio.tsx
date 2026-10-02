"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bot, FilePenLine, Send } from "lucide-react";
import { toast } from "sonner";
import { GovernedReportStudio, type ReportAssistantContext } from "@/vendor/writing-studio/components/writing-report";
import { ChatResponse } from "@/vendor/writing-studio/components/chat-response";
import { ChatDocumentDownload } from "@/vendor/writing-studio/components/chat-document-download";
import { ChatSourceEvidence } from "@/vendor/writing-studio/components/chat-source-evidence";
import { ExecutiveAssistantActionReview } from "@/vendor/writing-studio/components/executive-assistant-action";
import { AgentThinkingIndicator } from "@/vendor/writing-studio/components/agent-thinking-indicator";
import { Textarea } from "@/components/ui/textarea";
import type { AssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";
import type { EditableAssistantDocument } from "@/vendor/writing-studio/lib/assistant-document-draft";
import type { GovernedReportInput } from "@/vendor/writing-studio/lib/writing-report";
import type { GeneralChatPersona, GeneralChatScrapeSource } from "@/vendor/writing-studio/lib/general-chat-tools";
import type { ExecutiveAssistantAction } from "@/vendor/writing-studio/lib/plutusdoc-types";
import { cn } from "@/lib/utils";
export type DocumentConversationMessage = { role: "user" | "assistant"; content: string; editableDocument?: EditableAssistantDocument; document?: AssistantDocument; workspaceAction?: ExecutiveAssistantAction; actionResult?: string; sources?: GeneralChatScrapeSource[] };
type Props = {
  document: EditableAssistantDocument; open: boolean; onOpenChange: (open: boolean) => void;
  messages: DocumentConversationMessage[]; persona: GeneralChatPersona; busy: boolean;
  onSave: (document: EditableAssistantDocument) => boolean;
  onSend: (question: string, document: EditableAssistantDocument) => Promise<DocumentConversationMessage | undefined>;
  onActionComplete: (index: number, content: string, document?: EditableAssistantDocument) => void;
  onSelectDocument: (id: string) => void;
};
function DocumentAssistantPanel({ context, ...props }: Props & { context: ReportAssistantContext }) {
  const [input, setInput] = useState("");
  const [suggestion, setSuggestion] = useState<GovernedReportInput | null>(null);
  const latest = useRef(context), bottom = useRef<HTMLDivElement>(null), sending = useRef(false);
  useLayoutEffect(() => { latest.current = context; }, [context]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "nearest" }); }, [props.messages.length, props.busy]);
  async function send() {
    const question = input.trim(); if (!question || props.busy || sending.current) return;
    const submitted = JSON.stringify(latest.current.report);
    const current = { ...props.document, report: latest.current.report, updatedAt: new Date().toISOString() };
    if (!props.onSave(current)) return;
    sending.current = true; setInput("");
    try {
      const response = await props.onSend(question, current), revision = response?.editableDocument;
      if (!revision || revision.id !== props.document.id) return;
      if (JSON.stringify(latest.current.report) === submitted) { latest.current.applyReport(revision.report); props.onSave(revision); setSuggestion(null); }
      else { setSuggestion(revision.report); toast.info("Your manual edits are preserved. Review the assistant’s revision before applying it."); }
    } finally { sending.current = false; }
  }
  const saveCurrent = () => props.onSave({ ...props.document, report: latest.current.report, updatedAt: new Date().toISOString() });
  const label = { general: "General", business: "Business", social: "Social Media", academic: "Academic" }[props.persona];
  return <>
    <header className="shrink-0 border-b border-[#332b45] bg-[#15121f] p-4"><div className="flex items-center gap-2"><Bot className="size-4 text-[#a78bfa]" /><h2 className="text-sm font-semibold !text-[#F5F7FB]">TraceGrid Assistant</h2></div><p className="mt-1 text-[10px] uppercase text-[#a5a0b3]">{label} · Private conversation</p><p className="mt-2 text-xs leading-5 text-[#a5a0b3]">Your conversation, document, and latest edits stay together.</p>{props.document.origin === "document-workspace" && <p className="mt-2 text-[10px] leading-4 text-[#a5a0b3]">Editing a workspace copy. Export to share your changes; the connected original stays separate.</p>}</header>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3" role="log" aria-label="Document conversation" aria-live="polite">
      {props.messages.map((message, index) => <div key={index} className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}><div className={cn("min-w-0 max-w-[95%] rounded-xl px-3 py-2 text-xs leading-6", message.role === "user" ? "bg-[#6d28d9] text-white" : "border border-[#332b45] bg-[#15121f] text-[#CBD5E1]")}>
        {message.editableDocument ? <button type="button" onClick={() => { if (saveCurrent()) props.onSelectDocument(message.editableDocument!.id); }} className="flex items-start gap-2 text-left hover:text-white"><FilePenLine className="mt-1 size-3.5 shrink-0 text-[#a78bfa]" /><span>{message.editableDocument.report.title}<span className="block text-[10px] text-[#a5a0b3]">{message.editableDocument.report.content.trim() ? "Open document editor" : "Start writing, or ask me to draft it for you."}</span></span></button> : <ChatResponse content={message.content} />}
        {message.editableDocument?.report.pictureNotice && <p className="mt-2 text-[11px] leading-5 text-[#a5a0b3]">{message.editableDocument.report.pictureNotice}</p>}
        {message.actionResult && <ChatResponse content={message.actionResult} />}
        {message.workspaceAction && <ExecutiveAssistantActionReview action={message.workspaceAction} disabled={props.busy} persona={props.persona} writingStudio onBeforeConfirm={saveCurrent} onComplete={(content, document) => { saveCurrent(); props.onActionComplete(index, content, document ? { ...document, report: { ...document.report, appearance: latest.current.report.appearance, audience: latest.current.report.audience } } : undefined); }} />}
        {message.document && <ChatDocumentDownload document={message.document} />}
        {message.sources?.length ? <ChatSourceEvidence sources={message.sources} /> : null}
      </div></div>)}
      {props.busy && <AgentThinkingIndicator />}
      {suggestion && <div className="rounded-lg border border-[#a78bfa] bg-[#15121f] p-3 text-xs"><p>Your document changed while the assistant was working. Applying this revision replaces the current text.</p><details className="mt-2"><summary className="cursor-pointer text-[#a78bfa]">Review suggested revision</summary><div className="mt-2 max-h-64 overflow-y-auto"><ChatResponse content={suggestion.content} /></div></details><div className="mt-3 flex gap-3"><button type="button" onClick={() => { latest.current.applyReport(suggestion); props.onSave({ ...props.document, report: suggestion, updatedAt: new Date().toISOString() }); setSuggestion(null); }} className="text-[#a78bfa]">Apply revision</button><button type="button" onClick={() => setSuggestion(null)} className="text-[#a5a0b3]">Keep my edits</button></div></div>}
      <div ref={bottom} />
    </div>
    <form className="shrink-0 border-t border-[#332b45] p-3" onSubmit={event => { event.preventDefault(); void send(); }}><div className="rounded-xl border border-[#a78bfa]/40 bg-[#15121f] p-2"><Textarea value={input} maxLength={12000} onChange={event => setInput(event.target.value)} disabled={props.busy} aria-label="Message TraceGrid Assistant about this document" placeholder="Ask me to draft, revise, or research…" onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} className="!min-h-20 resize-none !border-0 !bg-transparent text-sm !text-[#F5F7FB] shadow-none focus-visible:ring-0" /><div className="flex items-center justify-between gap-2"><span className="text-[10px] text-[#a5a0b3]">Documents save to Assets; chat stays in this browser</span><button type="submit" disabled={props.busy || !input.trim()} aria-label="Send document message" className="grid size-8 shrink-0 place-items-center rounded-full bg-[#a78bfa] text-white disabled:opacity-40"><Send className="size-3.5" /></button></div></div></form>
  </>;
}
export function AssistantDocumentStudio(props: Props) {
  return <GovernedReportStudio open={props.open} onOpenChange={open => { if (!open && props.busy) { toast.info("The assistant is finishing this request. You can keep editing while it works."); return; } props.onOpenChange(open); }} sessionKey={props.document.id} generationBusy={props.busy || props.messages.some(message => message.workspaceAction?.creatingDocumentId === props.document.id && !message.actionResult)} report={props.document.report} onSave={report => props.onSave({ ...props.document, report, updatedAt: new Date().toISOString() })} saveLabel="Save document" assistant={context => <DocumentAssistantPanel {...props} context={context} />} />;
}
