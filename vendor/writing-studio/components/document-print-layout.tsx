"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { documentExportHtml } from "@/vendor/writing-studio/lib/document-export";
import type { GovernedReportInput } from "@/vendor/writing-studio/lib/writing-report";

/** Separate print tree: the live governed report and all its screen styles stay intact. */
export function DocumentPrintLayout({ report, enabled }: { report: GovernedReportInput; enabled: boolean }) {
  const [mounted, setMounted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!enabled || !mounted) return;
    let hidden: Array<{ element: HTMLElement; display: string; priority: string }> = [];
    const prepare = () => {
      if (!root.current || hidden.length) return;
      // Inline important wins over Tailwind's layered !flex dialog rule. Hiding
      // only with an unlayered print stylesheet cannot override that rule.
      hidden = Array.from(document.body.children).filter((element): element is HTMLElement => element instanceof HTMLElement && element !== root.current).map(element => ({ element, display: element.style.getPropertyValue("display"), priority: element.style.getPropertyPriority("display") }));
      for (const { element } of hidden) element.style.setProperty("display", "none", "important");
    };
    const restore = () => { for (const { element, display, priority } of hidden) { if (display) element.style.setProperty("display", display, priority); else element.style.removeProperty("display"); } hidden = []; };
    window.addEventListener("beforeprint", prepare);
    window.addEventListener("afterprint", restore);
    return () => { restore(); window.removeEventListener("beforeprint", prepare); window.removeEventListener("afterprint", restore); };
  }, [enabled, mounted]);
  const output = useMemo(() => {
    if (!enabled) return null;
    const html = documentExportHtml(report, { toolbar: false });
    return { css: html.match(/<style>([\s\S]*?)<\/style>/)![1], body: html.match(/<body[^>]*>([\s\S]*)<\/body>/)![1] };
  }, [report, enabled]);
  if (!mounted || !output) return null;
  return createPortal(<div ref={root} data-document-print-root className="hidden" aria-hidden="true">
    <style media="print">{`${output.css}\nbody > :not([data-document-print-root]){display:none!important}body > [data-document-print-root]{display:block!important;position:static!important;width:auto!important;height:auto!important;overflow:visible!important}html,body{height:auto!important;overflow:visible!important}`}</style>
    <div dangerouslySetInnerHTML={{ __html: output.body }} />
  </div>, document.body);
}

export async function printDocumentExport(): Promise<void> {
  const root = document.querySelector("[data-document-print-root]");
  if (!root) throw new Error("Print document is not ready");
  await document.fonts.ready;
  await Promise.all(Array.from(root.querySelectorAll("img")).map(image => image.decode().catch(() => undefined)));
  window.print();
}
