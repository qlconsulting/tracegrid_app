"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CalendarCheck, FileCheck2, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { confirmExecutiveAssistantAction } from "@/vendor/writing-studio/lib/plutusdoc-actions";
import type { ExecutiveAssistantAction } from "@/vendor/writing-studio/lib/plutusdoc-types";
import type { EditableAssistantDocument } from "@/vendor/writing-studio/lib/assistant-document-draft";
import type { GeneralChatPersona } from "@/vendor/writing-studio/lib/general-chat-tools";

function embeddedContext() {
  return typeof window !== "undefined" && /\.sandbox\.teable\.ai$/i.test(window.location.hostname);
}

export function ExecutiveAssistantActionReview({ action, disabled, onComplete, persona = "general", writingStudio = false, onBeforeConfirm }: { action: ExecutiveAssistantAction; disabled?: boolean; persona?: GeneralChatPersona; writingStudio?: boolean; onBeforeConfirm?: () => boolean; onComplete: (content: string, document?: EditableAssistantDocument) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const running = useRef(false);
  const Icon = action.tool.startsWith("calendar_") ? CalendarCheck : FileCheck2;

  useEffect(() => {
    const expiry = Date.parse(action.expiresAt);
    const update = () => setExpired(!Number.isFinite(expiry) || expiry <= Date.now());
    update();
    const delay = Math.max(0, Math.min(10 * 60_000, expiry - Date.now()));
    const timer = window.setTimeout(update, delay + 50);
    return () => window.clearTimeout(timer);
  }, [action.expiresAt]);

  async function confirm() {
    if (running.current || onBeforeConfirm?.() === false) return;
    running.current = true; setBusy(true); setError("");
    try {
      const result = await confirmExecutiveAssistantAction({ token: action.token, confirmed: true, embedded: embeddedContext(), persona, writingStudio, profileContextToken: action.profileContextToken });
      if ("message" in result) { setError(result.message); return; }
      setOpen(false); onComplete(result.content + (result.editableDocument?.assetSaved === false ? " Saving to Assets failed; open the document editor to retry." : ""), result.editableDocument);
    } catch { setError("The action could not be confirmed. Check the destination before preparing another attempt."); }
    finally { running.current = false; setBusy(false); }
  }

  return <div className="mt-4 border-t border-[#332b45] pt-4">
    <div className="flex items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg border border-[#332b45] bg-[#12101c]"><Icon className="size-4 text-[#c4b5fd]" /></span><div className="min-w-0"><p className="text-sm font-semibold text-[#F5F7FB]">{action.title}</p><p className="mt-1 text-xs leading-5 text-[#a5a0b3]">{action.summary}</p></div></div>
    {action.details.length ? <dl className="mt-3 space-y-1.5 border-l-2 border-[#332b45] pl-3 text-xs leading-5 text-[#CBD5E1]">{action.details.map(detail => <div key={detail}>{detail}</div>)}</dl> : null}
    <Button type="button" size="sm" className={action.destructive ? "mt-4 bg-[#C70036] text-white hover:bg-[#A9002D]" : "mt-4 bg-[#a78bfa] text-white hover:bg-[#c4b5fd]"} disabled={disabled || busy || expired} onClick={() => setOpen(true)}>{action.destructive ? <AlertTriangle className="size-3.5" /> : <FileCheck2 className="size-3.5" />}{action.destructive ? "Review cancellation" : "Review action"}</Button>
    <AlertDialog open={open} onOpenChange={next => { if (!busy) { setOpen(next); setError(""); } }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{action.title}?</AlertDialogTitle><AlertDialogDescription>{action.summary} This action affects the connected client workspace and will run once after confirmation.</AlertDialogDescription></AlertDialogHeader>{action.details.length ? <div className="space-y-1.5 rounded-lg border border-[#332b45] bg-[#12101c] p-3 text-sm text-[#CBD5E1]">{action.details.map(detail => <p key={detail}>{detail}</p>)}</div> : null}{error ? <p role="alert" className="text-sm text-[#FFD7DE]">{error}</p> : null}<AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={event => { event.preventDefault(); void confirm(); }} className={action.destructive ? "bg-[#C70036] text-white hover:bg-[#A9002D]" : "bg-[#a78bfa] text-white hover:bg-[#c4b5fd]"}>{busy && <LoaderCircle className="size-4 animate-spin" />}{busy ? "Running…" : action.destructive ? "Confirm cancellation" : "Confirm action"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
