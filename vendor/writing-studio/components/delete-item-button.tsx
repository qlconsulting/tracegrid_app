"use client";

import { useRef, useState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

export type DeleteResult = { success: boolean; message?: string };
export function DeleteItemButton({ name, noun = "item", detail, onConfirm, disabled = false, iconOnly = true }: {
  name: string; noun?: string; detail?: string; onConfirm: () => Promise<DeleteResult>; disabled?: boolean; iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function confirm() {
    if (running.current) return;
    running.current = true; setBusy(true); setError("");
    try {
      const result = await onConfirm();
      if (!result.success) { setError(result.message || "Deletion could not be completed. Please try again."); return; }
      setOpen(false); toast.success(`${noun.charAt(0).toUpperCase() + noun.slice(1)} deleted.`);
    } catch { setError("Deletion could not be confirmed. Refresh this view before trying again."); }
    finally { running.current = false; setBusy(false); }
  }
  return <AlertDialog open={open} onOpenChange={(next) => { if (!busy) { setOpen(next); setError(""); } }}>
    <AlertDialogTrigger asChild><Button type="button" variant="ghost" size={iconOnly ? "icon" : "sm"} disabled={disabled || busy} aria-label={`Delete ${noun}: ${name}`} title={`Delete ${noun}`} className="shrink-0 text-[#a5a0b3] hover:bg-[#C70036]/15 hover:text-[#FFD7DE]"><Trash2 className="size-4" />{!iconOnly && "Delete"}</Button></AlertDialogTrigger>
    <AlertDialogContent className="max-h-[90dvh] overflow-y-auto border-[#332b45] bg-[#15121f]">
      <AlertDialogHeader><AlertDialogTitle className="text-[#F5F7FB]">Permanently delete this {noun}?</AlertDialogTitle><AlertDialogDescription className="break-words text-[#CBD5E1]">“{name}” will be permanently deleted from your workspace. This cannot be undone here.{detail ? ` ${detail}` : ""}</AlertDialogDescription></AlertDialogHeader>
      {error && <p role="alert" className="text-sm leading-6 text-[#FFD7DE]">{error}</p>}
      <AlertDialogFooter><AlertDialogCancel disabled={busy} autoFocus>Cancel</AlertDialogCancel><Button type="button" variant="destructive" onClick={confirm} disabled={busy} className="bg-[#C70036] text-white hover:bg-[#A5002D]">{busy ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}{busy ? "Deleting…" : "Permanently delete"}</Button></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
