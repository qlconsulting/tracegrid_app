"use client";

import type { CSSProperties, ReactNode, RefObject } from "react";
import Image from "next/image";
import { documentPictures, pictureMarkdown, picturesAreLocked, MAX_DOCUMENT_PICTURES } from "@/vendor/writing-studio/lib/document-pictures";
import { pastedDocumentPicture } from "@/vendor/writing-studio/lib/document-picture-clipboard";
import { composeReportPdf, saveReportPdf, type ReportPdf } from "@/lib/tracegrid/report-file";
import { archiveBrowserReport, archiveExport, useArchiveReportOnOpen } from "@/vendor/writing-studio/lib/document-asset-client";
import { EmailReport } from "@/components/tracegrid/EmailReport";
import { DocumentBrandingControls } from "@/vendor/writing-studio/components/document-branding-controls";
import { documentAppearance, documentCssVariables, type DocumentAppearance } from "@/vendor/writing-studio/lib/document-appearance";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Expand,
  Minimize2,
  Printer,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  comparableReportMetrics,
  parseGovernedReport,
  reportMetrics,
  reportRiskLevel,
  reportStatePair,
  reportTimeline,
  safeExternalReportUrl,
  type GovernedReportBlock,
  type GovernedReportInput,
  type GovernedReportMetric,
  type GovernedReportSection,
} from "@/vendor/writing-studio/lib/writing-report";
import { cn } from "@/lib/utils";

type ReportStudioMode = "edit" | "split" | "preview" | "assistant";
export type ReportAssistantContext = { report: GovernedReportInput; applyReport: (report: GovernedReportInput) => void };

type GovernedReportStudioProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  report: GovernedReportInput;
  onSave?: (report: GovernedReportInput) => void | boolean | Promise<void | boolean>;
  saveLabel?: string;
  editableFields?: ReadonlyArray<keyof GovernedReportInput>;
  contentMaxLength?: number;
  sessionKey?: string;
  generationBusy?: boolean;
  assistant?: (context: ReportAssistantContext) => ReactNode;
};

const linkPattern = /(\[([^\]]+)\]\(([^)]+)\)|https?:\/\/[^\s<]+)/g;
const WHITE_PAGE_KEY = "tracegrid-iir-white-page";

function storedWhitePage() {
  try { return window.sessionStorage.getItem(WHITE_PAGE_KEY) === "white"; }
  catch { return false; }
}

function BoldText({ value }: { value: string }) {
  return value.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) => (
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={`${part}-${index}`}>{part.slice(2, -2)}</strong>
      : <span key={`${part}-${index}`}>{part}</span>
  ));
}

function InlineText({ value }: { value: string }) {
  const content: ReactNode[] = [];
  let cursor = 0;
  for (const match of value.matchAll(linkPattern)) {
    const index = match.index ?? 0;
    if (index > cursor) content.push(<BoldText key={`text-${cursor}`} value={value.slice(cursor, index)} />);
    const label = match[2];
    const candidate = (label ? match[3] : match[0]).replace(/[),.;]+$/, "");
    const safeUrl = safeExternalReportUrl(candidate);
    content.push(safeUrl
      ? <a key={`link-${index}`} href={safeUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="break-all font-semibold text-[#205A87] underline underline-offset-2">{label || candidate}</a>
      : <span key={`invalid-${index}`} className="inline-flex rounded-[3px] border border-[#D6A3A3] bg-[#FFF0F0] px-1.5 py-0.5 text-[9px] font-bold text-[#8E3434]">Source unavailable</span>);
    cursor = index + match[0].length;
  }
  if (cursor < value.length) content.push(<BoldText key={`text-${cursor}`} value={value.slice(cursor)} />);
  return content;
}

function MetricBlocks({ metrics, includeGraphs }: { metrics: GovernedReportMetric[]; includeGraphs: boolean }) {
  const comparable = comparableReportMetrics(metrics);
  const maximum = Math.max(1, ...comparable.map((metric) => metric.numericValue));
  return <>
    <div className="mt-4 grid grid-cols-1 gap-2.5 min-[701px]:grid-cols-3">
      {metrics.map((metric) => <div key={`${metric.label}-${metric.value}`} className="min-h-0 rounded-[5px] border border-[#DCE3EB] bg-[#F6F8FB] p-4 min-[701px]:min-h-28">
        <div data-writing-metric-value className="break-words text-[25px] font-bold leading-[1.15] text-[#0C3156]">{metric.value}</div>
        <div className="mt-1.5 text-[11px] font-bold text-[#263E57]">{metric.label}</div>
        {metric.detail && <p className="mt-1.5 text-[10px] leading-[1.45] text-[#66768A]"><InlineText value={metric.detail} /></p>}
      </div>)}
    </div>
    {includeGraphs && comparable.length >= 2 && <figure className="my-5 rounded-[5px] border border-[#E0E6ED] bg-[#FBFCFD] p-[18px]">
      <figcaption className="mb-3 text-[10px] font-bold uppercase text-[#2B4560]">Evidence snapshot</figcaption>
      <div className="grid gap-2.5">
        {comparable.map((metric) => <div key={`${metric.label}-chart`} className="grid grid-cols-[minmax(80px,1fr)_minmax(90px,1.5fr)_52px] items-center gap-2 text-[10px] min-[701px]:grid-cols-[minmax(100px,.9fr)_minmax(130px,2fr)_64px] min-[701px]:gap-2.5">
          <span className="text-[#53667A]">{metric.label}</span>
          <span className="h-[9px] overflow-hidden rounded-[2px] bg-[#E4E9EF]"><span className="writing-chart-fill block h-full rounded-[2px] bg-[#356589]" style={{ width: `${metric.numericValue === 0 ? 0 : Math.max(4, metric.numericValue / maximum * 100)}%` }} /></span>
          <strong className="break-words text-right text-[#173D62]">{metric.value}</strong>
        </div>)}
      </div>
    </figure>}
  </>;
}

function TableBlock({ block, risk }: { block: Extract<GovernedReportBlock, { type: "table" }>; risk: boolean }) {
  return <div className="overflow-x-auto rounded-[5px] border border-[#DCE3EB]">
    <table className="w-full min-w-[650px] border-collapse text-left text-xs leading-6">
      <thead><tr>{block.headers.map((header, index) => <th key={`${header}-${index}`} className="bg-[#081B33] px-[13px] py-[11px] text-[10px] font-bold text-white">{header}</th>)}</tr></thead>
      <tbody>{block.rows.map((row, rowIndex) => <tr key={`row-${rowIndex}`} className="even:bg-[#F7F9FB]">{row.map((cell, cellIndex) => {
        const level = risk && cellIndex === 0 ? reportRiskLevel(cell) : "";
        return <td key={`cell-${cellIndex}`} className={cn("border-t border-[#DCE3EB] p-[13px] align-top", risk && cellIndex === 0 && "w-[92px]")}>
          {level ? <span className={cn("inline-flex min-w-14 justify-center rounded-[4px] border px-2 py-0.5 text-[9px] font-bold capitalize", (level === "critical" || level === "high") && "border-[#EFC5C5] bg-[#FFF0F0] text-[#A43B3B]", level === "medium" && "border-[#F0D3A5] bg-[#FFF5E7] text-[#A66210]", level === "low" && "border-[#CBE2D8] bg-[#EEF7F3] text-[#39705E]")}>{level}</span> : <InlineText value={cell} />}{level && cell.trim().toLowerCase() !== level && <span className="ml-1"><InlineText value={cell.replace(/^(critical|high|medium|low)\b[\s:–—-]*/i, "")} /></span>}
        </td>;
      })}</tr>)}</tbody>
    </table>
  </div>;
}

function ReportBlock({ section, block, index, appearance }: { section: GovernedReportSection; block: GovernedReportBlock; index: number; appearance: DocumentAppearance }) {
  if (block.type === "picture") return <figure className="my-5 break-inside-avoid"><Image src={block.picture.dataUrl} alt={block.picture.caption} width={1200} height={675} unoptimized className="max-h-[360px] w-full rounded-[5px] object-contain" /><figcaption className="mt-2 text-[11px] leading-5 text-[#617389]">{block.picture.origin === "generated" ? "AI-generated illustration · " : ""}{block.picture.caption}</figcaption></figure>;
  const metrics = reportMetrics(section, block);
  if (metrics.length) return <MetricBlocks metrics={metrics} includeGraphs={appearance.includeGraphs} />;
  const state = reportStatePair(block);
  if (state && appearance.includeGraphs) return <div className="my-[22px] grid grid-cols-1 items-stretch min-[701px]:grid-cols-[minmax(0,1fr)_42px_minmax(0,1fr)]">
    <div className="flex min-h-[105px] flex-col justify-center rounded-[5px] border border-[#DCE3EB] bg-[#F6F8FB] px-[18px] py-4"><small className="mb-1.5 text-[9px] font-bold uppercase text-[#63758A]">Current state</small><strong className="text-xs leading-6 text-[#1B344D]"><InlineText value={state.current} /></strong></div>
    <span className="grid h-10 place-items-center text-[#31597F] min-[701px]:h-auto"><ArrowRight className="hidden size-5 min-[701px]:block" /><ArrowDown className="size-5 min-[701px]:hidden" /></span>
    <div className="flex min-h-[105px] flex-col justify-center rounded-[5px] border border-[#C6E3DA] bg-[#E9F6F2] px-[18px] py-4"><small className="mb-1.5 text-[9px] font-bold uppercase text-[#63758A]">Target state</small><strong className="text-xs leading-6 text-[#175C4C]"><InlineText value={state.target} /></strong></div>
  </div>;
  const timeline = reportTimeline(block);
  if (timeline.length && appearance.includeGraphs) return <div className="mt-4 grid grid-cols-1 gap-2.5 min-[701px]:grid-cols-3">{timeline.map((item) => <div key={`${item.period}-${item.title}`} className="min-h-0 rounded-[4px] border border-[#D9E2EB] border-t-4 border-t-[#5b21b6] bg-white p-[15px] min-[701px]:min-h-[150px]"><small className="mb-1.5 block text-[9px] font-bold uppercase text-[#617991]">{item.period}</small><h3 style={{ textShadow: "none" }} className="!m-0 text-[13px] font-bold leading-[1.35] text-[#173651]">{item.title}</h3>{item.detail && <p className="mt-1.5 whitespace-pre-line text-[11px] leading-[1.5] text-[#5C6D80]"><InlineText value={item.detail} /></p>}</div>)}</div>;

  if (block.type === "paragraph") {
    if (section.kind === "decision" && index === 0) return <div data-writing-prose className="border-l-[5px] border-[#5b21b6] bg-[#E6EDF5] px-5 py-[18px] text-[15px] leading-[1.6] text-[#17314C]"><InlineText value={block.text} /></div>;
    if (section.kind === "recommendation" && index === 0) return <div data-writing-prose className="mb-3.5 whitespace-pre-line text-[17px] font-bold leading-[1.5] text-[#0F355A]"><InlineText value={block.text} /></div>;
    if (section.kind === "success") return <div className="mt-4 rounded-[5px] border border-[#C5E1D8] bg-[#E9F6F2] px-[18px] py-[17px] text-[#285D50]"><strong className="text-[11px] uppercase text-[#175C4C]">{section.title}</strong><p className="mt-1 whitespace-pre-line text-xs"><InlineText value={block.text} /></p></div>;
    return <p data-writing-prose className={cn("whitespace-pre-line text-sm leading-[1.62] text-[#27384A]", index > 0 && "mt-3")}><InlineText value={block.text} /></p>;
  }

  if (block.type === "table") return appearance.includeTables ? <TableBlock block={block} risk={section.kind === "risk"} /> : <div className="space-y-3">{block.rows.map((row, rowIndex) => <p key={rowIndex} className="text-sm leading-6">{row.map((cell, index) => <span key={index}>{index > 0 ? " · " : ""}<strong>{block.headers[index]}: </strong><InlineText value={cell} /></span>)}</p>)}</div>;
  if (!appearance.includeBullets) return <div className="space-y-3">{block.items.map((item, itemIndex) => <p key={itemIndex} className="text-sm leading-6"><InlineText value={item} /></p>)}</div>;

  if (section.kind === "opportunity") return <div className="grid grid-cols-1 gap-2.5 min-[701px]:grid-cols-2">{block.items.map((item, itemIndex) => <div key={`${item}-${itemIndex}`} className="grid min-h-0 grid-cols-[34px_minmax(0,1fr)] gap-2.5 rounded-[5px] border border-[#DCE3EB] bg-[#FBFCFD] p-[15px] min-[701px]:min-h-[108px]"><span className="text-xs font-bold text-[#315B81]">{String(itemIndex + 1).padStart(2, "0")}</span><p className="whitespace-pre-line text-[11px] leading-[1.5] text-[#5C6D80]"><InlineText value={item} /></p></div>)}</div>;
  if (section.kind === "sources") return <ol className="m-0 list-none p-0 [counter-reset:source]">{block.items.map((item, itemIndex) => <li key={`${item}-${itemIndex}`} className="relative grid grid-cols-1 gap-1.5 border-t border-[#E2E7EC] py-[13px] pl-[38px] first:border-t-0 min-[701px]:grid-cols-[minmax(0,1fr)_auto] before:absolute before:left-0 before:top-[13px] before:grid before:size-6 before:place-items-center before:rounded-[4px] before:bg-[#E8EDF3] before:text-[10px] before:font-bold before:text-[#274A6A] before:[content:counter(source)] [counter-increment:source]"><p className="whitespace-pre-line text-[11px] text-[#68788A]"><InlineText value={item} /></p></li>)}</ol>;
  const ListTag = block.ordered ? "ol" : "ul";
  return <ListTag className="m-0 grid gap-2.5 pl-5 text-sm leading-6 text-[#27384A]">{block.items.map((item, itemIndex) => <li key={`${item}-${itemIndex}`} className="pl-1"><InlineText value={item} /></li>)}</ListTag>;
}

export function GovernedReportDocument({ report, activeForPrint = false }: { report: GovernedReportInput; activeForPrint?: boolean }) {
  const sections = useMemo(() => parseGovernedReport(report), [report]);
  const appearance = documentAppearance(report.appearance);
  const safeSources = useMemo(() => (report.sources || []).map((source) => safeExternalReportUrl(source)).filter(Boolean), [report.sources]);
  const displayDate = report.date?.trim() || new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" }).format(new Date());
  return <article data-writing-document data-governed-report-document data-governed-report-active={activeForPrint ? "true" : undefined} style={documentCssVariables(appearance) as CSSProperties} className="mx-auto w-full max-w-[900px] font-[Arial,Helvetica,ui-sans-serif,system-ui,sans-serif] text-sm leading-[1.62] tracking-normal text-[var(--writing-text)] [&>section]:!rounded-[14px] [&>section]:!bg-[var(--writing-paper)] [&>section]:!bg-none [&>section_p]:!text-[var(--writing-text)] [&_[data-writing-prose]]:!text-[var(--writing-text)] [&>section_li]:!text-[var(--writing-text)] [&_td]:!text-[var(--writing-text)] [&_[data-writing-metric-value]]:!text-[var(--writing-primary)] [&_h2]:!text-[var(--writing-primary)] [&_h3]:!text-[var(--writing-primary)] [&_th]:!bg-[var(--writing-primary)] [&_th]:!text-[var(--writing-header-ink)] [&_a]:!text-[var(--writing-accent)] [&_.writing-chart-fill]:!bg-[var(--writing-accent)]">
    <header className={cn("relative overflow-hidden rounded-[14px] border border-[var(--writing-primary)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--writing-primary)_22%,#12121a),#0b0b10)] px-[22px] py-7 text-[#F5F3FF] shadow-[0_8px_24px_rgba(8,27,51,.12)] min-[701px]:px-11 min-[701px]:pb-[34px] min-[701px]:pt-[38px] [&_h1]:!text-[#F5F3FF] [&_p]:!text-[#F5F3FF] [&>div]:!text-[#F5F3FF]", appearance.logoDataUrl && "!pt-28 min-[701px]:!pl-[168px] min-[701px]:!pt-[38px]")}>
      {appearance.logoDataUrl && <Image src={appearance.logoDataUrl} alt="Document logo" width={96} height={96} unoptimized className="absolute left-[22px] top-6 size-[72px] object-contain min-[701px]:left-10 min-[701px]:top-[38px] min-[701px]:size-24" />}
      <div data-writing-header-content className="relative min-h-16 pr-[76px] min-[701px]:min-h-24 min-[701px]:pr-[120px]">
      <Image data-tracegrid-document-signature src="/tracegrid-logo-transparent.svg" alt="TraceGrid document signature" width={96} height={96} unoptimized className="pointer-events-none absolute bottom-0 right-0 size-14 select-none object-contain opacity-40 saturate-50 drop-shadow-[0_1px_1px_rgba(0,0,0,0.7)] min-[701px]:size-24" />
      <div className="mb-3 text-[11px] font-bold uppercase text-[#BED7F1]">{report.eyebrow?.trim() || "TraceGrid | Intelligence Information Report"}</div>
      <h1 style={{ textShadow: "none" }} className="max-w-[760px] break-words text-[28px] font-bold leading-[1.16] tracking-normal text-white min-[701px]:text-[38px] min-[701px]:leading-[1.12]">{report.title.trim() || "Untitled report"}</h1>
      {report.subtitle?.trim() && <p className="mt-3.5 max-w-[730px] whitespace-pre-line text-sm leading-[1.5] text-[#E3EDF7] min-[701px]:text-base"><InlineText value={report.subtitle.trim()} /></p>}
      </div>
      <div data-writing-header-meta className="mt-[22px] flex flex-col gap-1 border-t border-[rgba(190,215,241,.28)] pt-3.5 text-[11px] text-[#BED0E2] min-[701px]:flex-row min-[701px]:justify-between min-[701px]:gap-[18px]"><span>{report.audience?.trim() || "Private executive workspace"}</span><span data-writing-header-date className="self-end min-[701px]:self-auto">{displayDate}</span></div>
    </header>

    {sections.length ? sections.map((section, sectionIndex) => <section key={`${section.title}-${sectionIndex}`} className={cn("mt-4 break-words rounded-[6px] border border-[#E6EBF0] bg-white px-[18px] py-6 shadow-[0_4px_16px_rgba(29,48,69,.05)] min-[701px]:px-[34px] min-[701px]:py-[30px]", section.kind === "recommendation" && "border-[#C9D9E9] bg-[linear-gradient(#fff_0%,#f2f7fc_100%)]")}>
      <div className="mb-1 text-[10px] font-bold uppercase text-[#51708F]">{section.kicker}</div>
      <h2 style={{ textShadow: "none" }} className="mb-[18px] text-xl font-bold leading-tight tracking-normal text-[#0B2139] min-[701px]:text-[21px]">{section.title}</h2>
      {section.blocks.map((block, blockIndex) => <ReportBlock key={`${block.type}-${blockIndex}`} section={section} block={block} index={blockIndex} appearance={appearance} />)}
    </section>) : <section className="mt-4 rounded-[6px] border border-[#E6EBF0] bg-white px-[18px] py-6 shadow-[0_4px_16px_rgba(29,48,69,.05)] min-[701px]:px-[34px] min-[701px]:py-[30px]"><div className="rounded-[5px] border border-dashed border-[#D5DDE5] p-3.5 text-center text-xs text-[#7A8794]">Add report content to begin the preview.</div></section>}

    {safeSources.length > 0 && <section className="mt-4 break-words rounded-[6px] border border-[#E6EBF0] bg-white px-[18px] py-6 shadow-[0_4px_16px_rgba(29,48,69,.05)] min-[701px]:px-[34px] min-[701px]:py-[30px]">
      <div className="mb-1 text-[10px] font-bold uppercase text-[#51708F]">Evidence</div><h2 style={{ textShadow: "none" }} className="mb-[18px] text-xl font-bold leading-tight text-[#0B2139] min-[701px]:text-[21px]">Sources</h2>
      <ol className="m-0 list-none p-0 [counter-reset:source]">{safeSources.map((source, index) => <li key={`${source}-${index}`} className="relative border-t border-[#E2E7EC] py-[13px] pl-[38px] first:border-t-0 before:absolute before:left-0 before:top-[13px] before:grid before:size-6 before:place-items-center before:rounded-[4px] before:bg-[#E8EDF3] before:text-[10px] before:font-bold before:text-[#274A6A] before:[content:counter(source)] [counter-increment:source]"><a href={source} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="break-all text-[11px] font-bold text-[#205A87] underline underline-offset-2">{new URL(source).hostname.replace(/^www\./, "")}</a></li>)}</ol>
    </section>}
  </article>;
}

function useAutosizeTextarea(ref: RefObject<HTMLTextAreaElement | null>, value: string, minimum: number) {
  useEffect(() => {
    const textarea = ref.current;
    if (!textarea) return;
    textarea.style.height = "0px";
    textarea.style.height = `${Math.max(minimum, textarea.scrollHeight)}px`;
  }, [minimum, ref, value]);
}

export function GovernedReportStudio({ open, onOpenChange, report, onSave, saveLabel = "Save changes", editableFields, contentMaxLength = 60000, sessionKey, assistant, generationBusy }: GovernedReportStudioProps) {
  const [draft, setDraft] = useState<GovernedReportInput>(report);
  const [sourceText, setSourceText] = useState((report.sources || []).join("\n"));
  const [mode, setMode] = useState<ReportStudioMode>("split");
  const [focusMode, setFocusMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [closeWarning, setCloseWarning] = useState(false);
  const [whitePage, setWhitePage] = useState(false);
  useEffect(() => { setWhitePage(storedWhitePage()); }, []);
  function chooseWhitePage(next: boolean) {
    setWhitePage(next);
    try {
      if (next) window.sessionStorage.setItem(WHITE_PAGE_KEY, "white");
      else window.sessionStorage.removeItem(WHITE_PAGE_KEY);
    } catch { /* The choice stays for this view. */ }
  }
  const chrome = whitePage
    ? {
        dialog: "border-[#D6DDE5] bg-[#EEF2F6] text-[#142235]",
        header: "border-[#D6DDE5] bg-white shadow-[0_1px_3px_rgba(9,30,54,.06)]",
        brand: "text-[#0B213A]",
        brandSub: "text-[#778495]",
        chip: "border-[#D8DFE7] bg-[#FBFCFD] text-[#25374A]",
        tabs: "border-[#D8DFE7] bg-[#F7F9FB]",
        tab: "text-[#69788A]",
        icon: "text-[#4E6174] hover:bg-[#F1F4F7]",
        mobileTabs: "border-[#D7DEE6] bg-[#F3F6F8]",
        mobileTabOn: "bg-white text-[#0D2C4B] shadow-[0_1px_3px_rgba(8,27,51,.12)]",
        aside: "border-[#D6DDE5] bg-white",
        rule: "border-[#E6EBF0]",
        heading: "text-[#172A3E]",
        label: "text-[#46586A]",
        meta: "text-[#909AA6]",
        field: "!border-[#D8E0E8] !bg-white !text-[#1B2D40] disabled:!bg-[#F3F6F8]",
        notice: "text-[#617389]",
        footer: "border-[#DFE5EB] bg-white/95",
        toggle: "border-[#D8DFE7] bg-[#F7F9FB] text-[#46586A]",
        switchOff: "data-[state=unchecked]:bg-[#CBD5E1]",
      }
    : {
        dialog: "border-[#252530] !bg-navy-950 text-[#e7e7ef]",
        header: "border-[#252530] bg-navy-950 shadow-none",
        brand: "text-[#e7e7ef]",
        brandSub: "text-[#8d8d9b]",
        chip: "border-[#252530] bg-navy-800 text-[#e7e7ef]",
        tabs: "border-[#252530] bg-navy-800",
        tab: "text-[#8d8d9b]",
        icon: "text-[#8d8d9b] hover:bg-navy-800",
        mobileTabs: "border-[#252530] bg-navy-950",
        mobileTabOn: "bg-navy-800 text-[#e7e7ef]",
        aside: "border-[#252530] bg-navy-950",
        rule: "border-[#252530]",
        heading: "text-[#e7e7ef]",
        label: "text-[#8d8d9b]",
        meta: "text-[#8d8d9b]",
        field: "!border-[#252530] !bg-navy-800 !text-[#f2f2f7] disabled:!bg-navy-900",
        notice: "text-[#8d8d9b]",
        footer: "border-[#252530] bg-navy-950/95",
        toggle: "border-[#252530] bg-navy-800 text-[#e7e7ef]",
        switchOff: "data-[state=unchecked]:bg-[#30303a]",
      };
  const openSession = useRef<string | undefined>(undefined);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const subtitleRef = useRef<HTMLTextAreaElement>(null);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const sourceIdentity = (report.sources || []).join("\u0000");
  const appearanceIdentity = JSON.stringify(documentAppearance(report.appearance));
  const pictureIdentity = useMemo(() => JSON.stringify(documentPictures(report.pictures)), [report.pictures]);
  const initialPicturesLocked = picturesAreLocked(report);

  useEffect(() => {
    if (!open) { openSession.current = undefined; return; }
    if (sessionKey && openSession.current === sessionKey) return;
    openSession.current = sessionKey;
    setDraft({
      pictures: documentPictures(JSON.parse(pictureIdentity)),
      picturesLocked: initialPicturesLocked,
      pictureNotice: report.pictureNotice,
      title: report.title,
      content: report.content,
      eyebrow: report.eyebrow,
      subtitle: report.subtitle,
      audience: report.audience,
      date: report.date,
      sources: sourceIdentity ? sourceIdentity.split("\u0000") : [],
      appearance: documentAppearance(JSON.parse(appearanceIdentity)),
    });
    setSourceText(sourceIdentity.split("\u0000").filter(Boolean).join("\n"));
    setMode(window.matchMedia("(max-width: 900px)").matches ? report.content.trim() ? "preview" : "edit" : "split");
    setFocusMode(false);
    setCloseWarning(false);
  }, [open, report.audience, report.content, report.date, report.eyebrow, report.subtitle, report.title, report.pictureNotice, sourceIdentity, sessionKey, appearanceIdentity, pictureIdentity, initialPicturesLocked]);

  useEffect(() => { if (report.picturesLocked === true) setDraft(current => current.picturesLocked === true ? current : { ...current, picturesLocked: true }); }, [report.picturesLocked]);

  useAutosizeTextarea(contentRef, draft.content, 300);
  useAutosizeTextarea(subtitleRef, draft.subtitle || "", 58);
  useAutosizeTextarea(sourceRef, sourceText, 58);

  useArchiveReportOnOpen(open, report);
  const sourceLines = useMemo(() => sourceText.split("\n").map((source) => source.trim()).filter(Boolean), [sourceText]);
  const invalidSources = useMemo(() => sourceLines.filter((source) => !safeExternalReportUrl(source)), [sourceLines]);
  const preview = useMemo<GovernedReportInput>(() => ({ ...draft, sources: sourceLines.filter((source) => safeExternalReportUrl(source)) }), [draft, sourceLines]);
  const showEditor = !focusMode && (mode === "edit" || mode === "split");
  const showPreview = focusMode || mode === "preview" || mode === "split" || mode === "assistant";
  const viewModes: ReportStudioMode[] = assistant ? ["edit", "split", "preview", "assistant"] : ["edit", "split", "preview"];
  const fieldIsEditable = (field: keyof GovernedReportInput) => !editableFields || editableFields.includes(field);

  function update<K extends keyof GovernedReportInput>(key: K, value: GovernedReportInput[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function pastePicture(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const file = Array.from(event.clipboardData.files).find(item => item.type.startsWith("image/"));
    if (!file) return;
    event.preventDefault();
    if (documentPictures(draft.pictures).length >= MAX_DOCUMENT_PICTURES) { toast.error("A document can contain up to six pictures."); return; }
    const original = draft.content, start = event.currentTarget.selectionStart, end = event.currentTarget.selectionEnd;
    try {
      const picture = await pastedDocumentPicture(file), marker = `\n\n${pictureMarkdown(picture)}\n\n`;
      setDraft(current => {
        const pictures = documentPictures(current.pictures);
        const content = current.content === original ? current.content.slice(0, start) + marker + current.content.slice(end) : current.content + marker;
        if (pictures.length >= MAX_DOCUMENT_PICTURES || content.length > contentMaxLength) { toast.error("The document has reached its picture or content limit."); return current; }
        return { ...current, content, pictures: [...pictures, picture] };
      });
    } catch (error) { toast.error(error instanceof Error ? error.message : "The picture could not be pasted."); }
  }

  // Exports leave TraceGrid as protected PDFs only: the server lays the document out, locks, certifies and fingerprints it.
  // Assets then keep the content and that PDF, exactly as issued.
  const issue = () => composeReportPdf({ kind: "writing-studio", report: preview });
  async function printReport() {
    if (invalidSources.length) {
      toast.error("Remove or correct invalid source URLs before printing.");
      return;
    }
    let pdf: ReportPdf;
    try { pdf = await issue(); }
    catch (failure) { await archiveBrowserReport(preview); toast.error(failure instanceof Error ? failure.message : "The PDF could not be prepared. Please try again."); return; }
    saveReportPdf(pdf);
    await archiveExport(preview, pdf);
  }
  /** Email a copy (owner request, 2026-10-15): the same protected PDF, issued now and kept in Assets like an export. */
  async function emailedCopy(): Promise<ReportPdf> {
    if (invalidSources.length) throw new Error("Remove or correct invalid source URLs before emailing.");
    const pdf = await issue();
    void archiveExport(preview, pdf);
    return pdf;
  }

  async function saveReport() {
    if (!onSave || saving) return;
    if (!draft.title.trim()) {
      toast.error("Enter a report title before saving.");
      return;
    }
    if (invalidSources.length) {
      toast.error("Remove or correct invalid source URLs before saving.");
      return;
    }
    setSaving(true);
    try {
      const result = await onSave(preview);
      const archived = await archiveBrowserReport(preview);
      if (result !== false && archived) toast.success("Document saved to Assets.");
    } catch {
      toast.error("The document could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function closeStudio(next: boolean) {
    if (next) { onOpenChange(next); return; }
    if (saving) return;
    if (invalidSources.length || !draft.title.trim()) { toast.error("Correct the title and source links before closing."); return; }
    setSaving(true);
    try {
      const locallySaved = onSave ? await onSave(preview) : undefined;
      if (onSave && locallySaved === false) return;
      const archived = await archiveBrowserReport(preview);
      if (archived || onSave) onOpenChange(false);
      else setCloseWarning(true);
    }
    catch { toast.error("Your changes could not be saved. Keep the editor open and try again."); }
    finally { setSaving(false); }
  }
  return <Dialog open={open} onOpenChange={next => { void closeStudio(next); }}>
    <DialogContent data-governed-report-studio aria-describedby="governed-report-description" className={cn("!flex h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-none flex-col gap-0 overflow-hidden rounded-[6px] p-0 sm:max-w-none", chrome.dialog)}>
      <DialogTitle className="sr-only">Intelligence Information Report</DialogTitle>
      <DialogDescription id="governed-report-description" className="sr-only">Write, edit, preview, and export a private document with TraceGrid Assistant.</DialogDescription>
      <header className={cn("grid min-h-[58px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b px-3 sm:px-4 lg:grid-cols-[minmax(220px,.7fr)_minmax(260px,1fr)_auto]", chrome.header)}>
        <div className={cn("flex min-w-0 items-center gap-2.5", focusMode && "hidden lg:flex")}>
          <Image src="/tracegrid-document-logo.png" alt="TraceGrid logo" width={30} height={30} unoptimized className="size-[30px] shrink-0 object-contain" />
          <span className="min-w-0"><strong className={cn("block truncate text-[13px] leading-[17px]", chrome.brand)}>TraceGrid</strong><span className={cn("hidden text-[10px] leading-[13px] sm:block", chrome.brandSub)}>Intelligence Information Report</span></span>
        </div>
        <div className="hidden min-w-0 justify-center lg:flex"><span className={cn("max-w-[360px] truncate rounded-[5px] border px-3 py-2 text-xs", chrome.chip)}>{draft.title || "Untitled report"}</span></div>
        <div className="flex items-center justify-end gap-1 pr-8">
          <label className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[5px] border px-2 text-[10px] font-semibold", chrome.toggle)}>White page<Switch size="sm" checked={whitePage} onCheckedChange={chooseWhitePage} aria-label="White page" className={cn("data-[state=checked]:bg-[#5b21b6]", chrome.switchOff)} /></label>
          {!focusMode && <div role="tablist" aria-label="Report view" className={cn("hidden h-9 overflow-hidden rounded-[5px] border md:flex", chrome.tabs)}>{viewModes.map((view) => <button key={view} type="button" role="tab" aria-selected={mode === view} onClick={() => setMode(view)} className={cn("min-w-[62px] px-2 text-[10px] font-semibold capitalize", chrome.tab, mode === view && "bg-[#5b21b6] text-white")}>{view}</button>)}</div>}
          <button type="button" onClick={() => setFocusMode((value) => !value)} aria-label={focusMode ? "Exit document focus" : "Focus on document"} title={focusMode ? "Exit document focus" : "Focus on document"} className={cn("inline-grid size-9 shrink-0 place-items-center rounded-[5px] border-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A7895]", chrome.icon)}>{focusMode ? <Minimize2 className="size-4" /> : <Expand className="size-4" />}</button>
          <button type="button" onClick={printReport} aria-label="Download protected PDF" title="Download protected PDF" className={cn("inline-grid size-9 shrink-0 place-items-center rounded-[5px] border-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A7895]", chrome.icon)}><Printer className="size-4" /></button>
          <EmailReport prepare={emailedCopy} iconOnly align="right" buttonClassName={cn("inline-grid size-9 shrink-0 place-items-center rounded-[5px] border-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A7895]", chrome.icon)} />
          {onSave && <button type="button" onClick={saveReport} disabled={saving || !draft.title.trim() || invalidSources.length > 0} className="hidden h-9 shrink-0 items-center gap-2 rounded-[5px] bg-[#5b21b6] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#6d28d9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A7895] disabled:cursor-not-allowed disabled:bg-[#A5AFBA] sm:inline-flex"><Save className="size-3.5" />{saving ? "Saving" : saveLabel}</button>}
        </div>
      </header>

      {closeWarning && <div role="alert" className="flex shrink-0 flex-wrap items-center gap-3 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950"><span>Your changes could not be saved. Keep this editor open or download a copy before closing.</span><button type="button" className="font-semibold underline" onClick={() => void closeStudio(false)}>Retry save</button><button type="button" className="font-semibold underline" onClick={() => onOpenChange(false)}>Close without saving</button></div>}
      {!focusMode && <div role="tablist" aria-label="Mobile report view" className={cn("grid h-[42px] shrink-0 border-b p-[5px] md:hidden", chrome.mobileTabs, assistant ? "grid-cols-4" : "grid-cols-3")}>{viewModes.map((view) => <button key={view} type="button" role="tab" aria-selected={mode === view} onClick={() => setMode(view)} className={cn("rounded-[4px] text-[11px] font-semibold capitalize", chrome.tab, mode === view && chrome.mobileTabOn)}>{view}</button>)}</div>}

      <div className="flex min-h-0 flex-1 print:block">
      <div data-governed-report-layout className={cn("min-h-0 min-w-0 flex-1", mode === "assistant" && assistant && !focusMode ? "hidden xl:grid" : "grid", showEditor && showPreview ? assistant ? "grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)]" : "grid-cols-1 lg:grid-cols-[370px_minmax(0,1fr)]" : "grid-cols-1")}>
        {showEditor && <aside className={cn("min-h-0 overflow-y-auto border-r px-4 pb-24", chrome.aside)}>
          <section className={cn("border-b py-[18px]", chrome.rule)}><h2 className={cn("mb-3 text-xs font-bold [text-shadow:none]", chrome.heading)}>Report details</h2>
            <div className="grid gap-3">
              <div className="grid gap-1.5"><Label htmlFor="governed-report-title" className={cn("text-[10px] font-semibold", chrome.label)}>Title</Label><Input id="governed-report-title" value={draft.title} disabled={!fieldIsEditable("title")} maxLength={300} onChange={(event) => update("title", event.target.value)} className={cn("h-[34px] !min-h-[34px] !rounded-[5px] text-xs !shadow-none focus-visible:!border-[#6C89A7] focus-visible:ring-2 focus-visible:ring-[#5b21b6]/10", chrome.field)} /></div>
              <div className="grid gap-1.5"><Label htmlFor="governed-report-subtitle" className={cn("text-[10px] font-semibold", chrome.label)}>Executive subtitle</Label><Textarea ref={subtitleRef} id="governed-report-subtitle" value={draft.subtitle || ""} disabled={!fieldIsEditable("subtitle")} maxLength={600} onChange={(event) => update("subtitle", event.target.value)} className={cn("!min-h-[58px] resize-none overflow-hidden !rounded-[5px] text-xs leading-[1.5] !shadow-none focus-visible:!border-[#6C89A7] focus-visible:ring-2 focus-visible:ring-[#5b21b6]/10", chrome.field)} /></div>
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1.5"><Label htmlFor="governed-report-type" className={cn("text-[10px] font-semibold", chrome.label)}>Report type</Label><Input id="governed-report-type" value={draft.eyebrow || ""} disabled={!fieldIsEditable("eyebrow")} maxLength={120} onChange={(event) => update("eyebrow", event.target.value)} className={cn("h-[34px] !min-h-[34px] !rounded-[5px] text-xs !shadow-none", chrome.field)} /></div>
                <div className="grid gap-1.5"><Label htmlFor="governed-report-date" className={cn("text-[10px] font-semibold", chrome.label)}>Date</Label><Input id="governed-report-date" value={draft.date || ""} disabled={!fieldIsEditable("date")} maxLength={80} onChange={(event) => update("date", event.target.value)} className={cn("h-[34px] !min-h-[34px] !rounded-[5px] text-xs !shadow-none", chrome.field)} /></div>
              </div>
              <div className="grid gap-1.5"><Label htmlFor="governed-report-audience" className={cn("text-[10px] font-semibold", chrome.label)}>Audience</Label><Input id="governed-report-audience" value={draft.audience || ""} disabled={!fieldIsEditable("audience")} maxLength={180} onChange={(event) => update("audience", event.target.value)} className={cn("h-[34px] !min-h-[34px] !rounded-[5px] text-xs !shadow-none", chrome.field)} /></div>
            </div>
          </section>
          <DocumentBrandingControls whitePage={whitePage} value={draft.appearance} picturesLocked={Boolean(generationBusy) || picturesAreLocked(report) || draft.picturesLocked === true} onChange={appearance => update("appearance", appearance)} />
          {draft.pictureNotice && <p role="status" className={cn("py-3 text-xs leading-5", chrome.notice)}>{draft.pictureNotice}</p>}
          <section className={cn("border-b py-[18px]", chrome.rule)}><div className="mb-3 flex items-center justify-between"><h2 className={cn("text-xs font-bold [text-shadow:none]", chrome.heading)}>Report content</h2><span className={cn("text-[10px] tabular-nums", chrome.meta)}>{draft.content.length.toLocaleString()} chars</span></div><Label htmlFor="governed-report-content" className="sr-only">Report content</Label><Textarea ref={contentRef} onPaste={pastePicture} id="governed-report-content" value={draft.content} disabled={!fieldIsEditable("content")} maxLength={contentMaxLength} onChange={(event) => update("content", event.target.value)} placeholder="Add the report content. Recognized headings, lists, metrics, tables, risks, opportunities, and timelines are formatted automatically." className={cn("!min-h-[300px] resize-none overflow-hidden !rounded-[5px] text-xs leading-[1.55] !shadow-none focus-visible:!border-[#6C89A7] focus-visible:ring-2 focus-visible:ring-[#5b21b6]/10", chrome.field)} /></section>
          <section className="py-[18px]"><div className="mb-3 flex items-center justify-between"><h2 className={cn("text-xs font-bold [text-shadow:none]", chrome.heading)}>Source links</h2><span className={cn("text-[10px]", chrome.meta)}>One URL per line</span></div><Label htmlFor="governed-report-sources" className="sr-only">Source links</Label><Textarea ref={sourceRef} id="governed-report-sources" value={sourceText} disabled={!fieldIsEditable("sources")} maxLength={10000} onChange={(event) => setSourceText(event.target.value)} placeholder="https://" className={cn("!min-h-[58px] resize-none overflow-hidden !rounded-[5px] text-xs leading-[1.5] !shadow-none focus-visible:!border-[#6C89A7] focus-visible:ring-2 focus-visible:ring-[#5b21b6]/10", chrome.field, invalidSources.length && "!border-[#C66A6A]")} aria-invalid={invalidSources.length > 0} />{invalidSources.length > 0 && <p className="mt-2 text-[10px] leading-4 text-[#9B3B3B]">Use complete public http or https URLs without credentials, custom ports, or private addresses.</p>}</section>
          {onSave && <div className={cn("sticky bottom-0 -mx-4 border-t p-3 backdrop-blur", chrome.footer)}><button type="button" onClick={saveReport} disabled={saving || !draft.title.trim() || invalidSources.length > 0} className="flex h-[38px] w-full items-center justify-center gap-2 rounded-[5px] bg-[#5b21b6] text-xs font-semibold text-white transition-colors hover:bg-[#6d28d9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5A7895] disabled:cursor-not-allowed disabled:bg-[#A5AFBA]"><Save className="size-3.5" />{saving ? "Saving" : saveLabel}</button></div>}
        </aside>}

        {showPreview && <main data-governed-report-preview className="min-h-0 overflow-y-auto bg-[#07070b] bg-[radial-gradient(ellipse_at_top_left,rgba(94,45,180,0.17),transparent_58%),linear-gradient(150deg,#12121a,#0b0b10)] px-3 py-5 min-[701px]:px-[clamp(18px,4vw,58px)] min-[701px]:py-[30px]">
          <div className="governed-report-preview-label mb-3 flex items-center justify-between text-[10px] font-bold uppercase text-[#AAA6B5]"><span>Print preview</span><span>{preview.content.trim() ? "Ready" : "Empty draft"}</span></div>
          <GovernedReportDocument report={preview} activeForPrint />
        </main>}
      </div>
      {assistant && !focusMode && <aside aria-label="Document assistant" className={cn("min-h-0 shrink-0 border-l border-[#332b45] bg-[#09090f] text-[#CBD5E1] print:hidden", mode === "assistant" ? "flex w-full flex-col xl:w-[350px]" : "hidden w-[350px] flex-col xl:flex")}>{assistant({ report: preview, applyReport: next => { setDraft(next); setSourceText((next.sources || []).join("\n")); } })}</aside>}
      </div>
    </DialogContent>
  </Dialog>;
}
