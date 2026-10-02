"use client";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { ArrowRight, BookOpenText, Bot, BriefcaseBusiness, Copy, FilePenLine, MessageCircleMore, Plus, Send, Sparkles, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ExecutiveAssistantActionReview } from "@/vendor/writing-studio/components/executive-assistant-action";
import { AgentThinkingIndicator } from "@/vendor/writing-studio/components/agent-thinking-indicator";
import { ChatResponse } from "@/vendor/writing-studio/components/chat-response";
import { ChatSourceEvidence } from "@/vendor/writing-studio/components/chat-source-evidence";
import { ChatExtractedAssets } from "@/vendor/writing-studio/components/chat-extracted-assets";
import { ChatDocumentDownload } from "@/vendor/writing-studio/components/chat-document-download";
import { AssistantDocumentStudio } from "@/vendor/writing-studio/components/assistant-document-studio";
import { DeleteItemButton } from "@/vendor/writing-studio/components/delete-item-button";
import { documentConversationReference, legacyEditableDocument, storedEditableDocument, type EditableAssistantDocument } from "@/vendor/writing-studio/lib/assistant-document-draft";
import type { AssistantDocument } from "@/vendor/writing-studio/lib/assistant-documents";
import { storedExtractedAssets, storedAssistantDocument } from "@/vendor/writing-studio/lib/assistant-web-results";
import { deleteBrowserChat, deletedChatIds } from "@/vendor/writing-studio/lib/chat-deletion";
import { CHAT_OUTPUT_LIMIT } from "@/vendor/writing-studio/lib/general-chat-contract";
import { assistantResponseNotice, storedAssistantResponseMeta, type AssistantResponseMeta } from "@/vendor/writing-studio/lib/assistant-response-format";
import { conversationHistory, CONTEXT_SEARCH_LIMIT } from "@/vendor/writing-studio/lib/conversation-context";
import type { GeneralChatScrapeSource } from "@/vendor/writing-studio/lib/general-chat-tools";
import type { ExecutiveAssistantAction } from "@/vendor/writing-studio/lib/plutusdoc-types";
import { safeExternalReportUrl } from "@/vendor/writing-studio/lib/governed-report";
import { generalChatAction, improveGeneralChatPromptAction, type WorkspaceData } from "@/vendor/writing-studio/lib/client-actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
export type WritingStudioData = Pick<WorkspaceData, "profile" | "chatIdentity" | "articles">;

type ChatScrapeSource = GeneralChatScrapeSource;

type ChatMessage = {
  role: "assistant" | "user";
  content: string;
  persona?: ChatWorkspaceKey;
  kind?: "standard" | "web-scrape" | "prompt-improvement";
  improvedPrompt?: string;
  improvements?: string[];
  sources?: ChatScrapeSource[];
  responseMeta?: AssistantResponseMeta;
  document?: AssistantDocument;
  editableDocument?: EditableAssistantDocument;
  workspaceAction?: ExecutiveAssistantAction;
  actionResult?: string;
};

const chatWorkspaces = [
  { key: "general", label: "General", icon: Sparkles },
  { key: "business", label: "Business", icon: BriefcaseBusiness },
  { key: "social", label: "Social Media", icon: MessageCircleMore },
  { key: "academic", label: "Academic", icon: BookOpenText },
] as const;

type ChatWorkspaceKey = (typeof chatWorkspaces)[number]["key"];

type ChatThread = {
  profileContextToken?: string;
  id: string;
  title: string;
  workspace: ChatWorkspaceKey;
  messages: ChatMessage[];
  updatedAt: number;
};

const CHAT_STORAGE_KEY = "tracegrid-iir-chat-threads";

const chatPromptTools = [
  { key: "prompt-improvement", label: "Prompt Improvement", icon: WandSparkles },
] as const;

type ChatPromptTool = (typeof chatPromptTools)[number]["key"];

function firstSentence(value: string, fallback: string): string {
  const clean = value.replaceAll("\n", " ").trim();
  if (!clean) return fallback;
  const match = clean.match(/^(.+?[.!?])(?:\s|$)/);
  return (match?.[1] || clean).slice(0, 120);
}

function formatDateTime(value: string): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  }).format(date);
}

function PageHeading({
  title,
  description,
  action,
  onAction,
  secondaryAction,
  onSecondaryAction,
}: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
  secondaryAction?: string;
  onSecondaryAction?: () => void;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 border-b border-[#332b45] pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-3xl font-semibold leading-tight text-[#F5F7FB] sm:text-[2.15rem]">{title}</h1>
        <p className="mt-2 text-[15px] text-[#a5a0b3]">{description}</p>
      </div>
      {(action || secondaryAction) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {secondaryAction && onSecondaryAction && (
            <Button variant="outline" onClick={onSecondaryAction} className="border-[#332b45] bg-[#09090f]">
              {secondaryAction}
            </Button>
          )}
          {action && onAction && (
            <Button onClick={onAction} className="bg-[#a78bfa] text-white hover:bg-[#c4b5fd]">
              <Plus className="size-4" />
              {action}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function isChatWorkspace(value: unknown): value is ChatWorkspaceKey {
  return chatWorkspaces.some((workspace) => workspace.key === value);
}

function storedChatText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function storedScrapeSources(value: unknown): ChatScrapeSource[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const candidate = item as Partial<ChatScrapeSource>;
    const url = safeExternalReportUrl(storedChatText(candidate.url, 2000));
    const content = storedChatText(candidate.content, 12000);
    if (!url || !content) return [];
    return [{
      title: storedChatText(candidate.title, 300) || "Public source",
      url,
      retrievedAt: storedChatText(candidate.retrievedAt, 80),
      publisher: storedChatText(candidate.publisher, 200),
      publishedAt: storedChatText(candidate.publishedAt, 60),
      reviewType: ["page-extract", "search-excerpt", "abstract", "bibliographic-record", "research-extract"].includes(candidate.reviewType || "") ? candidate.reviewType : undefined,
      verification: storedChatText(candidate.verification, 200),
      confidence: storedChatText(candidate.confidence, 80),
      limitation: storedChatText(candidate.limitation, 500),
      discoveredLinks: Array.isArray(candidate.discoveredLinks) ? candidate.discoveredLinks.flatMap((link) => {
        const url = safeExternalReportUrl(storedChatText(link?.url, 2000));
        return url ? [{ title: storedChatText(link?.title, 200) || "Discovered link", url }] : [];
      }).slice(0, 8) : [],
      content,
      assets: storedExtractedAssets(candidate.assets, url),
      evidence: Array.isArray(candidate.evidence)
        ? candidate.evidence.map((entry) => storedChatText(entry, 600)).filter(Boolean).slice(0, 6)
        : [],
    }];
  }).slice(0, CONTEXT_SEARCH_LIMIT);
}

function chatHistoryContent(message: ChatMessage): string {
  if (message.editableDocument) return [message.content, message.actionResult, documentConversationReference(message.editableDocument)].filter(Boolean).join("\n\n");
  if (message.kind === "web-scrape" && message.sources?.length) {
    const sources = message.sources.map((source) => [
      `Source: ${source.title}`,
      `URL: ${source.url}`,
      `Access date: ${source.retrievedAt}; ${source.verification || "Saved source"}; ${source.limitation || "No fresh review"}`,
      source.evidence.length ? `Evidence: ${source.evidence.join(" | ")}` : "",
      `Extract: ${source.content.slice(0, 1200)}`,
    ].filter(Boolean).join("\n")).join("\n\n");
    return `${message.content}\n\n${sources}`;
  }
  if (message.kind === "prompt-improvement" && message.improvedPrompt) {
    return `${message.content}\n\nUnsubmitted improved prompt:\n${message.improvedPrompt}`;
  }
  return [message.content, message.actionResult].filter(Boolean).join("\n\n");
}

function storedChatThreads(value: string | null): ChatThread[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const candidate = item as Partial<ChatThread>;
      if (typeof candidate.id !== "string" || typeof candidate.title !== "string" || !isChatWorkspace(candidate.workspace) || !Array.isArray(candidate.messages)) return [];
      const messages = candidate.messages.flatMap((message): ChatMessage[] => {
        if (!message || typeof message !== "object") return [];
        const entry = message as Partial<ChatMessage>;
        const content = storedChatText(entry.content, CHAT_OUTPUT_LIMIT);
        if ((entry.role !== "assistant" && entry.role !== "user") || !content) return [];
        const persona = isChatWorkspace(entry.persona) ? entry.persona : undefined;
        const kind = entry.kind === "web-scrape" || entry.kind === "prompt-improvement" ? entry.kind : "standard";
        const improvedPrompt = kind === "prompt-improvement" ? storedChatText(entry.improvedPrompt, 12000) : "";
        const improvements = kind === "prompt-improvement" && Array.isArray(entry.improvements)
          ? entry.improvements.map((value) => storedChatText(value, 500)).filter(Boolean).slice(0, 4)
          : [];
        const sources = kind === "web-scrape" ? storedScrapeSources(entry.sources) : [];
        return [{ role: entry.role, content, persona, kind, improvedPrompt, improvements, sources, responseMeta: entry.role === "assistant" ? storedAssistantResponseMeta(entry.responseMeta) : undefined, document: entry.role === "assistant" ? storedAssistantDocument(entry.document) : undefined, editableDocument: entry.role === "assistant" ? storedEditableDocument(entry.editableDocument) || legacyEditableDocument(content, `${candidate.id}-${candidate.messages!.indexOf(message)}`) : undefined, actionResult: entry.role === "assistant" ? storedChatText(entry.actionResult, 8_000) : undefined }];
      });
      if (messages.length === 0) return [];
      return [{
        profileContextToken: typeof candidate.profileContextToken === "string" && candidate.profileContextToken.length <= 600 ? candidate.profileContextToken : undefined,
        id: candidate.id.slice(0, 120),
        title: candidate.title.slice(0, 200),
        workspace: candidate.workspace,
        messages,
        updatedAt: typeof candidate.updatedAt === "number" ? candidate.updatedAt : 0,
      }];
    }).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 20);
  } catch {
    return [];
  }
}

function PromptImprovementReview({
  message,
  onAccept,
  onSubmit,
  busy = false,
  maxLength = 12000,
}: {
  message: ChatMessage;
  onAccept: (prompt: string, persona: ChatWorkspaceKey) => void;
  onSubmit: (prompt: string, persona: ChatWorkspaceKey) => void;
  busy?: boolean;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState(message.improvedPrompt || "");
  const persona = message.persona || "general";
  return <div>
    <p className="whitespace-pre-wrap">{message.content}</p>
    {message.improvements?.length ? <div className="mt-4 border-t border-[#332b45] pt-3">
      <p className="text-[10px] font-semibold uppercase text-[#a78bfa]">Principal improvements</p>
      <ul className="mt-2 space-y-1.5 text-xs leading-5 text-[#a5a0b3]">{message.improvements.map((item, index) => <li key={`${item}-${index}`} className="flex gap-2"><span aria-hidden="true">{index + 1}.</span><span>{item}</span></li>)}</ul>
    </div> : null}
    <label className="mt-4 block text-[10px] font-semibold uppercase text-[#a78bfa]">
      Improved prompt
      <Textarea aria-label="Improved prompt" disabled={busy} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={maxLength} className="mt-2 min-h-36 resize-y border-[#332b45] bg-[#12101c] p-3 text-sm font-normal normal-case leading-6 text-[#F5F7FB]" />
    </label>
    <div className="mt-3 flex flex-wrap gap-2" aria-label="Review improved prompt">
      <Button type="button" variant="outline" size="sm" onClick={() => { void navigator.clipboard.writeText(draft); toast.success("Improved prompt copied."); }} disabled={!draft.trim()} className="border-[#332b45] bg-[#12101c] text-[#CBD5E1]"><Copy className="size-3.5" />Copy</Button>
      <Button type="button" variant="outline" size="sm" onClick={() => onAccept(draft, persona)} disabled={busy || !draft.trim()} className="border-[#332b45] bg-[#12101c] text-[#CBD5E1]"><FilePenLine className="size-3.5" />Accept and edit</Button>
      <Button type="button" size="sm" onClick={() => onSubmit(draft, persona)} disabled={busy || !draft.trim()} className="bg-[#a78bfa] text-white hover:bg-[#c4b5fd]"><Send className="size-3.5" />Submit to {chatWorkspaces.find((item) => item.key === persona)?.label || "General"}</Button>
    </div>
  </div>;
}

function ChatView({ data, writingStudio = false, initialTopic = "" }: { data: WritingStudioData; writingStudio?: boolean; initialTopic?: string }) {
  const [input, setInput] = useState("");
  const [activePromptTool, setActivePromptTool] = useState<ChatPromptTool | null>(null);
  const [workspace, setWorkspace] = useState<ChatWorkspaceKey>("general");
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const selectedDocument = [...messages].reverse().find(message => message.editableDocument?.id === activeDocumentId)?.editableDocument;
  const messagesRef = useRef(messages);
  useLayoutEffect(() => { messagesRef.current = messages; }, [messages]);
  const documentPersona = messages.find(message => message.editableDocument?.id === activeDocumentId)?.persona || workspace;
  const writingInitialized = useRef("");
  const [writingSeed, setWritingSeed] = useState({ title: initialTopic || "Untitled document", content: "", nonce: 0 });
  const [promptReview, setPromptReview] = useState<ChatMessage | null>(null);
  const [isResponding, startResponding] = useTransition();
  const threadsRef = useRef<ChatThread[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const profileLabel = data.profile?.executiveName || data.profile?.organization || "Executive";
  const profileInitials = profileLabel.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "EX";
  const storageKey = `${CHAT_STORAGE_KEY}:${data.profile?.id || data.chatIdentity || "default"}`;
  const workspaceLabel = chatWorkspaces.find((item) => item.key === workspace)?.label || "General";
  const toolGuidance = activePromptTool === "prompt-improvement"
    ? "Enter the prompt to improve. Review the revision before submitting it."
    : "Ask naturally. I’ll look up public sources when your question needs them.";
  const composerPlaceholder = activePromptTool === "prompt-improvement" ? "Prompt to improve..." : "Ask the TraceGrid assistant...";
  const submitLabel = activePromptTool === "prompt-improvement" ? "Improve prompt" : "Send message";

  useEffect(() => {
    if (!writingStudio) return;
    const identity = `${storageKey}:${writingSeed.nonce}`;
    if (writingInitialized.current === identity) return;
    writingInitialized.current = identity;
    let saved: ChatThread[] = [];
    try { saved = storedChatThreads(window.localStorage.getItem(storageKey)); } catch { /* The editor remains usable in memory. */ }
    const document: EditableAssistantDocument = { id: window.crypto.randomUUID(), origin: "assistant", updatedAt: new Date().toISOString(), report: { picturesLocked: Boolean(writingSeed.content.trim()), title: writingSeed.title, content: writingSeed.content, eyebrow: "TraceGrid | Intelligence Information Report", audience: profileLabel, sources: [] } };
    const initialMessages: ChatMessage[] = [{ role: "assistant", content: "Your document is ready. Write directly in the editor or ask TraceGrid Assistant to draft it for you.", persona: "general", editableDocument: document }];
    const thread: ChatThread = { id: window.crypto.randomUUID(), title: document.report.title, workspace: "general", messages: initialMessages, updatedAt: Date.now() };
    const next = [thread, ...saved].slice(0, 20);
    threadsRef.current = next; messagesRef.current = initialMessages;
    setThreads(next); setMessages(initialMessages); setActiveThreadId(thread.id); setActiveDocumentId(document.id); setWorkspace("general");
    try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { toast.error("Browser storage is unavailable. Export your document to keep it."); }
  }, [writingStudio, writingSeed, storageKey, profileLabel]);

  useEffect(() => {
    function refreshSavedChats() {
      try {
        const deleted = deletedChatIds(window.localStorage, storageKey);
        const saved = storedChatThreads(window.localStorage.getItem(storageKey)).filter((thread) => !deleted.has(thread.id));
        threadsRef.current = saved; setThreads(saved);
        if (activeThreadId && deleted.has(activeThreadId)) { setActiveThreadId(null); setMessages([]); setPromptReview(null); setInput(""); }
      } catch { /* Unavailable browser storage must not trigger a destructive fallback. */ }
    }
    refreshSavedChats();
    const sync = (event: StorageEvent) => { if (!event.key || event.key === storageKey || event.key === `${storageKey}:deleted`) refreshSavedChats(); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [storageKey, activeThreadId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, isResponding]);

  function replaceThreads(next: ChatThread[]) {
    threadsRef.current = next;
    setThreads(next);
    try {
      const persisted = next.map(thread => ({ ...thread, messages: thread.messages.map(message => ({ ...message, workspaceAction: undefined })) }));
      window.localStorage.setItem(storageKey, JSON.stringify(persisted));
      return true;
    } catch { return false; }
  }

  function saveThread(thread: ChatThread) {
    thread = { ...threadsRef.current.find(previous => previous.id === thread.id), ...thread };
    let deleted = new Set<string>();
    try { deleted = deletedChatIds(window.localStorage, storageKey); } catch { /* Keep the existing in-memory conversation. */ }
    if (deleted.has(thread.id)) return;
    const next = [thread, ...threadsRef.current.filter((item) => item.id !== thread.id && !deleted.has(item.id))]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20);
    return replaceThreads(next);
  }

  function nextThreadUpdate(): number {
    return threadsRef.current.reduce((latest, thread) => Math.max(latest, thread.updatedAt), 0) + 1;
  }

  function startNewChat() {
    if (isResponding) return;
    setActiveThreadId(null);
    setActiveDocumentId(null);
    setMessages([]);
    setPromptReview(null);
    setInput("");
    setActivePromptTool(null);
    setWorkspace("general");
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function openThread(thread: ChatThread) {
    if (isResponding) return;
    setActiveThreadId(thread.id);
    setActiveDocumentId(null);
    setMessages(thread.messages);
    setPromptReview(null);
    setWorkspace(thread.workspace);
    setInput("");
    setActivePromptTool(null);
  }

  function changeWorkspace(nextWorkspace: ChatWorkspaceKey) {
    if (isResponding) return;
    setWorkspace(nextWorkspace);
    if (activeThreadId && messages.length) {
      const current = threadsRef.current.find((thread) => thread.id === activeThreadId);
      saveThread({
        id: activeThreadId,
        title: current?.title || "Conversation",
        workspace: nextWorkspace,
        messages,
        updatedAt: nextThreadUpdate(),
      });
    }
  }

  function turnDetails(clean: string, selectedPersona: ChatWorkspaceKey) {
    const threadId = activeThreadId || window.crypto.randomUUID();
    const userMessages: ChatMessage[] = [...messagesRef.current, { role: "user", content: clean, persona: selectedPersona, kind: "standard" }];
    const title = messages.length === 0
      ? firstSentence(clean, "New conversation")
      : threadsRef.current.find((thread) => thread.id === threadId)?.title || firstSentence(clean, "Conversation");
    setActiveThreadId(threadId);
    setWorkspace(selectedPersona);
    messagesRef.current = userMessages;
    setMessages(userMessages);
    setInput("");
    saveThread({ id: threadId, title, workspace: selectedPersona, messages: userMessages, updatedAt: nextThreadUpdate() });
    return { threadId, title, userMessages };
  }

  function threadWasDeleted(id: string) {
    try { return deletedChatIds(window.localStorage, storageKey).has(id); }
    catch { return false; }
  }

  function sendMessage(value = input, selectedPersona = workspace, activeDocument?: EditableAssistantDocument): Promise<ChatMessage | undefined> {
    const clean = value.trim();
    if (!clean || isResponding) return Promise.resolve(undefined);
    const workingDocument = activeDocument || (writingStudio ? [...messagesRef.current].reverse().find(message => message.editableDocument)?.editableDocument : undefined);
    const history = conversationHistory(messagesRef.current.filter((message) => message.kind !== "prompt-improvement").map((message) => ({ role: message.role, content: chatHistoryContent(message) })));
    setPromptReview(null);
    const { threadId, title } = turnDetails(clean, selectedPersona);
    setActivePromptTool(null);
    return new Promise(resolve => startResponding(async () => {
      try {
      const result = await generalChatAction({ question: clean, history, persona: selectedPersona, activeDocument: workingDocument, writingStudio, profileContextToken: threadsRef.current.find(thread => thread.id === threadId)?.profileContextToken, embedded: /\.sandbox\.teable\.ai$/i.test(window.location.hostname) });
      const response: ChatMessage = {
        role: "assistant",
        content: ("message" in result ? result.message : result.content) + (result.profileReviewRequired ? "\n\nReview before sharing: this draft may touch a topic you marked for extra care." : ""),
        persona: selectedPersona,
        kind: !("message" in result) && result.sources?.length ? "web-scrape" : "standard",
        sources: "message" in result ? undefined : result.sources,
        responseMeta: "message" in result ? undefined : result.responseMeta,
        document: "message" in result ? undefined : result.document,
        editableDocument: "message" in result ? undefined : result.editableDocument,
        workspaceAction: "message" in result ? undefined : result.workspaceAction,
      };
      if (threadWasDeleted(threadId)) { resolve(undefined); return; }
      const completedMessages = [...messagesRef.current, response];
      messagesRef.current = completedMessages;
      setMessages(completedMessages);
      saveThread({ id: threadId, title, workspace: selectedPersona, messages: completedMessages, profileContextToken: result.profileContextToken || threadsRef.current.find(thread => thread.id === threadId)?.profileContextToken, updatedAt: nextThreadUpdate() });
      resolve(response);
      } catch { toast.error("The assistant could not respond. Your conversation is still available."); resolve(undefined); }
    }));
  }

  function saveEditableDocument(document: EditableAssistantDocument): boolean {
    if (!activeThreadId || threadWasDeleted(activeThreadId)) return false;
    const next = messagesRef.current.map(message => message.editableDocument?.id === document.id ? { ...message, editableDocument: document, document: undefined } : message);
    const thread = threadsRef.current.find(item => item.id === activeThreadId);
    messagesRef.current = next; setMessages(next);
    const saved = saveThread({ id: activeThreadId, title: writingStudio ? document.report.title : thread?.title || document.report.title, workspace, messages: next, updatedAt: nextThreadUpdate() });
    if (!saved) toast.error("Browser storage is full or unavailable. Export the document to keep your edits.");
    return Boolean(saved);
  }

  function completeWorkspaceAction(index: number, content: string, document?: EditableAssistantDocument) {
    const completedMessages = messagesRef.current.map((message, current) => current === index ? { ...message, workspaceAction: undefined, actionResult: content, ...(document ? { editableDocument: document } : {}) } : message);
    messagesRef.current = completedMessages;
    if (document && activeDocumentId) setActiveDocumentId(document.id);
    setMessages(completedMessages);
    if (activeThreadId) {
      const thread = threadsRef.current.find(item => item.id === activeThreadId);
      saveThread({ id: activeThreadId, title: thread?.title || "Conversation", workspace, messages: completedMessages, updatedAt: nextThreadUpdate() });
    }
  }

  function sendToolRequest(tool: ChatPromptTool, value = input, selectedPersona = workspace) {
    const clean = value.trim();
    if (!clean || isResponding) return;
    if (tool === "prompt-improvement") {
      startResponding(async () => {
        const result = await improveGeneralChatPromptAction({ prompt: clean, persona: selectedPersona, writingStudio, history: conversationHistory(messages.filter((message) => message.kind !== "prompt-improvement").map((message) => ({ role: message.role, content: chatHistoryContent(message) }))) });
        if ("message" in result) { toast.error(result.message); return; }
        setPromptReview({
          role: "assistant", persona: selectedPersona, kind: "prompt-improvement",
          content: "Review your revised prompt. Submit it when you are ready.",
          improvedPrompt: result.improvedPrompt, improvements: result.improvements,
        });
        setActivePromptTool(null);
      });
      return;
    }
  }

  function selectPromptTool(tool: ChatPromptTool) {
    if (isResponding) return;
    if (tool === "prompt-improvement" && input.trim()) {
      sendToolRequest(tool, input);
      return;
    }
    setActivePromptTool(activePromptTool === tool ? null : tool);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function submitComposer() {
    if (promptReview) return;
    if (activePromptTool === "prompt-improvement") sendToolRequest(activePromptTool);
    else submitReviewedPrompt(input, workspace);
  }

  function submitReviewedPrompt(value: string, persona: ChatWorkspaceKey) {
    sendMessage(value, persona);
  }

  function acceptImprovedPrompt(prompt: string, persona: ChatWorkspaceKey) {
    if (isResponding) return;
    setPromptReview(null);
    setWorkspace(persona);
    setActivePromptTool(null);
    setInput(prompt);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <>
    {writingStudio && <><PageHeading title="Intelligence Information Report" description="Write directly or work with TraceGrid Assistant in your document editor." action="New document" onAction={() => setWritingSeed({ title: "Untitled document", content: "", nonce: writingSeed.nonce + 1 })} />{data.articles.length > 0 && <section className="mb-6"><h2 className="mb-3 text-sm font-semibold text-[#F5F7FB]">Saved article drafts</h2><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{data.articles.slice(0, 12).map(article => <button type="button" key={article.id} onClick={() => setWritingSeed({ title: article.title || "Untitled document", content: article.copy || "", nonce: writingSeed.nonce + 1 })} className="rounded-lg border border-[#332b45] bg-[#15121f] p-3 text-left text-sm text-[#CBD5E1] hover:border-[#a78bfa]"><FilePenLine className="mb-2 size-4 text-[#a78bfa]" />{article.title}</button>)}</div></section>}</>}
    <section className="levlab-panel min-h-[720px] overflow-hidden lg:grid lg:grid-cols-[278px_minmax(0,1fr)]" aria-busy={isResponding}>
      <aside className="border-b border-[#332b45] bg-[#09090f] p-3 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-2 py-2">
          <div>
            <p className="text-[10px] font-semibold uppercase text-[#a78bfa]">Workspace chats</p>
            <p className="mt-1 text-xs text-[#a5a0b3]">{profileInitials}</p>
          </div>
          <Button type="button" variant="outline" size="icon" onClick={startNewChat} disabled={isResponding} aria-label="New assistant chat" title="New assistant chat" className="border-[#332b45] bg-[#12101c] text-[#a78bfa] hover:border-[#a78bfa] hover:bg-[#12101c]"><Plus className="size-4" /></Button>
        </div>
        <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto lg:max-h-[620px]">
          {threads.length === 0 ? (
            <p className="px-2 py-4 text-xs leading-5 text-[#64748B]">Your conversations will appear here.</p>
          ) : threads.map((thread) => (
            <div key={thread.id} className="flex min-w-0 items-center gap-1"><button type="button" onClick={() => openThread(thread)} disabled={isResponding} className={cn("min-w-0 flex-1 rounded-xl border px-3 py-3 text-left transition-colors", activeThreadId === thread.id ? "border-[#332b45] bg-[#12101c]" : "border-transparent hover:border-[#332b45] hover:bg-[#12101c]")}>
              <span className="block truncate text-xs font-medium text-[#F5F7FB]">{thread.title}</span>
              <span className="mt-1 flex items-center gap-1.5 text-[10px] text-[#a5a0b3]"><i className="size-1.5 rounded-full bg-[#a78bfa]" />{chatWorkspaces.find((item) => item.key === thread.workspace)?.label || "General"}</span>
            </button><DeleteItemButton name={thread.title} noun="conversation" disabled={isResponding} detail="This deletes its messages from this browser. Separately saved notes and assets will remain." onConfirm={async () => {
              const next = deleteBrowserChat(window.localStorage, storageKey, thread.id, storedChatThreads(window.localStorage.getItem(storageKey)));
              threadsRef.current = next; setThreads(next);
              if (activeThreadId === thread.id) startNewChat();
              return { success: true };
            }} /></div>
          ))}
        </div>
      </aside>

      <div className="relative isolate flex min-h-[680px] min-w-0 flex-col overflow-hidden bg-[#09090f]">
        <Image
          src="/writing-studio-globe.svg"
          alt=""
          aria-hidden="true"
          draggable={false}
          width={1015}
          height={679}
          className="pointer-events-none absolute -right-[8%] top-24 z-0 h-auto w-[min(92%,900px)] max-w-none select-none opacity-40 sm:bottom-[8%] sm:top-auto"
        />
        <header className="relative z-10 flex min-h-[74px] flex-wrap items-center justify-between gap-3 border-b border-[#332b45] bg-[#15121f] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-[#332b45] bg-[#12101c]"><Bot className="size-4 text-[#a78bfa]" /></span>
            <div><h1 className="text-sm font-semibold text-[#F5F7FB]">Workspace Assistant</h1><p className="mt-0.5 text-[10px] font-medium uppercase text-[#a5a0b3]">{workspaceLabel} / {profileInitials}</p></div>
          </div>
          <div className="flex items-center gap-2">
            <Select value={workspace} onValueChange={(value) => changeWorkspace(value as ChatWorkspaceKey)} disabled={isResponding}>
              <SelectTrigger aria-label="Assistant persona" className="h-9 w-[148px] border-[#332b45] bg-[#12101c] text-xs text-[#F5F7FB]"><SelectValue /></SelectTrigger>
              <SelectContent>{chatWorkspaces.map((item) => <SelectItem key={item.key} value={item.key}>{item.label}</SelectItem>)}</SelectContent>
            </Select>
            <Badge variant="outline" className="border-[#332b45] bg-[#12101c] text-[10px] font-medium text-[#a78bfa]">PRIVATE</Badge>
          </div>
        </header>

        <div className="relative z-10 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {messages.length === 0 ? (
            <div className="mx-auto flex min-h-[350px] max-w-2xl flex-col justify-center py-6">
              <div className="text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-[#332b45] bg-[#12101c]"><Sparkles className="size-5 text-[#a78bfa]" /></span>
                <h2 className="mt-4 text-lg font-semibold text-[#F5F7FB]">What would you like to work on?</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#a5a0b3]">A private space for strategic thinking, writing, decisions, and follow-through.</p>
              </div>
              <div className="mt-7 grid gap-2 sm:grid-cols-2">
                {chatWorkspaces.map((item) => {
                  const Icon = item.icon;
                  const selected = workspace === item.key;
                  return <button key={item.key} type="button" onClick={() => { changeWorkspace(item.key); inputRef.current?.focus(); }} aria-pressed={selected} className={cn("flex min-h-14 items-center gap-3 rounded-xl border p-3 text-left transition-colors", selected ? "border-[#a78bfa] bg-[#12101c]" : "border-[#332b45] bg-[#15121f] hover:border-[#a78bfa]")}><span className="grid size-8 place-items-center rounded-lg bg-[#12101c]"><Icon className="size-4 text-[#a78bfa]" /></span><span className="text-sm font-medium text-[#F5F7FB]">{item.label}</span></button>;
                })}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6 py-2">
              {messages.map((message, index) => (
                <div key={`${activeThreadId || "draft"}-${message.role}-${index}`} className={cn("flex gap-3", message.role === "user" ? "justify-end" : "justify-start")}>
                  {message.role === "assistant" && <span className="mt-5 grid size-8 shrink-0 place-items-center rounded-lg border border-[#332b45] bg-[#12101c]"><Bot className="size-3.5 text-[#a78bfa]" /></span>}
                  {message.role === "user" ? <div className="max-w-[82%] whitespace-pre-wrap break-words rounded-2xl bg-[#6d28d9] px-4 py-3 text-sm leading-6 text-white">{message.content}</div>
                  : <div className="max-w-[calc(100%_-_44px)] min-w-0 sm:max-w-[82%]">
                    <p className="mb-1.5 text-[10px] font-semibold uppercase text-[#a5a0b3]">{message.persona ? `${chatWorkspaces.find((item) => item.key === message.persona)?.label || "General"} response` : "Assistant response"}</p>
                    <div className="break-words rounded-2xl border border-[#332b45] bg-[#15121f] px-4 py-3 text-sm leading-6 text-[#CBD5E1]">
                      {message.kind === "prompt-improvement" && message.improvedPrompt
                        ? <PromptImprovementReview message={message} onAccept={acceptImprovedPrompt} onSubmit={submitReviewedPrompt} busy={isResponding} maxLength={12000} />
                        : <>
                          {message.responseMeta?.notices.map(notice => <p key={notice} role="status" className="mb-3 border-l-2 border-[#a78bfa] pl-3 text-xs leading-5 text-[#a5a0b3]">{assistantResponseNotice(notice)}</p>)}
                          <ChatResponse content={message.editableDocument ? "Your document is ready. Open the editor to review, edit, or continue with TraceGrid Assistant." : message.content} format={message.editableDocument ? "direct" : message.responseMeta?.format} />
                          {message.workspaceAction ? <ExecutiveAssistantActionReview action={message.workspaceAction} disabled={isResponding} persona={message.persona || workspace} writingStudio={writingStudio} onComplete={(content, document) => completeWorkspaceAction(index, content, document)} /> : null}
                          {message.actionResult ? <div className="mt-4 border-l-2 border-[#c4b5fd] bg-[#12101c] px-3 py-3"><p className="text-[10px] font-semibold uppercase text-[#c4b5fd]">Action complete</p><div className="mt-2"><ChatResponse content={message.actionResult} format="direct" /></div></div> : null}
                          <ChatExtractedAssets assets={(message.sources || []).flatMap(source => source.assets || [])} />
                          {message.editableDocument && <div className="mt-3 rounded-lg border border-[#332b45] bg-[#12101c] p-3"><p className="flex items-start gap-2 text-sm font-semibold text-[#F5F7FB]"><FilePenLine className="mt-1 size-4 shrink-0 text-[#a78bfa]" />{message.editableDocument.report.title}</p><p className="mt-1 text-xs leading-5 text-[#a5a0b3]">{message.editableDocument.partial ? "Partial working copy" : "Editable document · Intelligence report format"}</p>{message.editableDocument.report.pictureNotice && <p className="mt-2 text-xs leading-5 text-[#a5a0b3]">{message.editableDocument.report.pictureNotice}</p>}<Button type="button" variant="outline" size="sm" className="mt-3 border-[#a78bfa]/50 text-[#a78bfa]" onClick={() => setActiveDocumentId(message.editableDocument!.id)}><FilePenLine className="size-3.5" />Open document editor</Button></div>}
                          {message.document && <ChatDocumentDownload document={message.document} />}
                          {message.kind === "web-scrape" ? <ChatSourceEvidence sources={message.sources || []} /> : null}
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#a5a0b3]">
                            <span>{message.responseMeta && message.responseMeta.research !== "not-requested" ? `${message.responseMeta.sourceCount} source${message.responseMeta.sourceCount === 1 ? "" : "s"} available · ${formatDateTime(message.responseMeta.generatedAt)}` : ""}</span>
                            <button type="button" aria-label="Copy response" className="inline-flex min-h-8 items-center gap-1.5 hover:text-[#a78bfa]" onClick={() => { void navigator.clipboard.writeText(message.editableDocument?.report.content || message.content).then(() => toast.success("Content copied."), () => toast.error("The response could not be copied.")); }}><Copy className="size-3" />Copy</button>
                          </div>
                        </>}
                    </div>
                  </div>}
                </div>
              ))}
              {isResponding && <div className="flex justify-start"><AgentThinkingIndicator /></div>}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        <div className="relative z-10 px-4 pb-5 sm:px-6">
          {promptReview ? <section aria-label="Prompt review before submission" className="mx-auto mb-4 max-w-3xl rounded-2xl border border-[#332b45] bg-[#15121f] p-4 text-sm leading-6 text-[#CBD5E1]">
            <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs font-semibold text-[#a78bfa]">Prompt Improvement</p><Button type="button" variant="ghost" size="sm" disabled={isResponding} onClick={() => setPromptReview(null)}>Dismiss</Button></div>
            <PromptImprovementReview key={promptReview.improvedPrompt} message={promptReview} onAccept={acceptImprovedPrompt} onSubmit={submitReviewedPrompt} busy={isResponding} maxLength={12000} />
          </section> : null}
          {isResponding && messages.length === 0 ? <div className="mx-auto mb-4 max-w-3xl"><AgentThinkingIndicator /></div> : null}
          <div className="chat-input-glowing-border mx-auto max-w-3xl rounded-2xl border p-2">
            <Textarea ref={inputRef} disabled={isResponding || Boolean(promptReview)} value={input} maxLength={activePromptTool ? 4000 : 12000} aria-label="Chat message" aria-describedby="chat-tool-guidance" onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submitComposer(); } }} placeholder={composerPlaceholder} className="!min-h-20 w-full resize-none !border-0 !bg-transparent px-2 pt-2 text-base shadow-none focus-visible:ring-0" />
            {toolGuidance ? <p id="chat-tool-guidance" className="px-2 pb-2 text-xs leading-5 text-[#a5a0b3]">{toolGuidance}</p> : null}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#a78bfa]/30 px-1 pt-2">
              <div className="flex flex-wrap items-center gap-2" aria-label="Chat tools">
                {chatPromptTools.map((tool) => {
                  const Icon = tool.icon;
                  const selected = activePromptTool === tool.key;
                  return <button key={tool.key} type="button" onClick={() => selectPromptTool(tool.key)} disabled={isResponding || Boolean(promptReview)} aria-pressed={selected} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50", selected ? "border-[#a78bfa]/60 bg-[#a78bfa]/25 text-[#a78bfa]" : "border-[#332b45] bg-[#15121f] text-[#a5a0b3] hover:border-[#a78bfa] hover:text-[#F5F7FB]")}><Icon className="size-3.5" />{tool.label}</button>;
                })}
              </div>
              <Button disabled={!input.trim() || isResponding || Boolean(promptReview)} size="icon" onClick={submitComposer} aria-label={submitLabel} title={submitLabel} className="size-9 shrink-0 rounded-full bg-[#a78bfa] text-white hover:bg-[#c4b5fd]"><Send className="size-4" /></Button>
            </div>
          </div>

          {messages.length === 0 && threads.length > 0 && (
            <div className="mx-auto mt-5 max-w-3xl px-1">
              <p className="pb-2 text-[10px] font-semibold uppercase text-[#a5a0b3]">Continue where you left off</p>
              <div className="divide-y divide-[#332b45]">
                {threads.slice(0, 3).map((thread) => <button key={thread.id} type="button" onClick={() => openThread(thread)} className="flex w-full items-center gap-3 px-2 py-3 text-left text-sm text-[#CBD5E1] hover:bg-[#12101c]"><span className="grid size-8 shrink-0 place-items-center rounded border border-[#332b45] bg-[#15121f]"><MessageCircleMore className="size-3.5 text-[#a78bfa]" /></span><span className="min-w-0 flex-1"><span className="block truncate">{thread.title}</span><span className="mt-0.5 block text-[10px] text-[#a5a0b3]">{chatWorkspaces.find((item) => item.key === thread.workspace)?.label || "General"}</span></span><ArrowRight className="size-4 shrink-0 text-[#a5a0b3]" /></button>)}
              </div>
            </div>
          )}

        </div>
      </div>
      {selectedDocument && <AssistantDocumentStudio document={selectedDocument} open={Boolean(activeDocumentId)} onOpenChange={open => { if (!open) setActiveDocumentId(null); }} messages={messages} persona={documentPersona} busy={isResponding} onSave={saveEditableDocument} onSend={(question, document) => sendMessage(question, documentPersona, document)} onActionComplete={completeWorkspaceAction} onSelectDocument={setActiveDocumentId} />}
    </section>
    </>
  );
}

export function WritingStudioWorkspace({ data, initialTopic = "" }: { data: WritingStudioData; initialTopic?: string }) {
  return <ChatView data={data} writingStudio initialTopic={initialTopic} />;
}
