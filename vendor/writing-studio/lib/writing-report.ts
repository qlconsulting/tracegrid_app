// Intelligence Information Report / TraceGrid Assistant variant. Business Research retains governed-report.ts.
import { documentAppearance, documentCssText, type DocumentAppearance } from "@/vendor/writing-studio/lib/document-appearance";
import { documentExportHtml } from "@/vendor/writing-studio/lib/document-export";
import { documentPictures, PICTURE_MARKDOWN, type DocumentPicture } from "@/vendor/writing-studio/lib/document-pictures";

export type GovernedReportInput = {
  pictures?: DocumentPicture[];
  picturesLocked?: boolean;
  pictureNotice?: string;
  title: string;
  content: string;
  eyebrow?: string;
  subtitle?: string;
  audience?: string;
  date?: string;
  sources?: string[];
  appearance?: DocumentAppearance;
};

export type GovernedReportBlock =
  | { type: "picture"; picture: DocumentPicture }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; headers: string[]; rows: string[][] };

export type GovernedReportSection = {
  title: string;
  kicker: string;
  kind: "decision" | "context" | "impact" | "risk" | "opportunity" | "recommendation" | "success" | "sources" | "standard";
  blocks: GovernedReportBlock[];
};

export type GovernedReportMetric = {
  label: string;
  value: string;
  detail: string;
  numericValue: number;
  unit: string;
};

export type GovernedReportStatePair = {
  current: string;
  target: string;
};

export type GovernedTimelineItem = {
  period: string;
  title: string;
  detail: string;
};

const KNOWN_HEADINGS = new Set([
  "assessment",
  "bottom line",
  "business impact",
  "claims requiring verification",
  "conclusion",
  "current state",
  "decision",
  "evidence",
  "evidence limitations",
  "evidence snapshot",
  "executive summary",
  "findings",
  "implications",
  "key facts",
  "key metrics",
  "key opportunities",
  "key risks",
  "limitations",
  "method",
  "methodology",
  "next steps",
  "opportunities",
  "potential inconsistencies",
  "recommendation",
  "recommendation and next steps",
  "recommended actions",
  "recommended changes",
  "recommended corrections",
  "recommended next steps",
  "references",
  "recent activity",
  "relevant context",
  "results",
  "risks",
  "risks or uncertainties",
  "scale / success gate",
  "situation",
  "sources",
  "sources to confirm",
  "strengths",
  "success criteria",
  "supported claims",
  "target state",
  "tensions",
  "timeline",
  "what is happening",
  "why it matters",
]);

export const EXECUTIVE_REPORT_CSS = `
:root{color-scheme:light;font-family:Arial,Helvetica,ui-sans-serif,system-ui,sans-serif}
*{box-sizing:border-box}html,body{min-width:320px;margin:0}body{background:#eef2f6;color:#27384a;padding:32px 16px;letter-spacing:0}.export-toolbar{display:flex;justify-content:flex-end;max-width:900px;margin:0 auto 12px}.export-toolbar button{min-height:38px;border:1px solid #123a63;border-radius:5px;background:#123a63;color:#fff;padding:0 16px;font:700 12px Arial,sans-serif;cursor:pointer}.report-document{width:100%;max-width:900px;margin:0 auto;color:#27384a;font-family:Arial,Helvetica,ui-sans-serif,system-ui,sans-serif;font-size:14px;line-height:1.62;letter-spacing:0}.report-header{overflow:hidden;position:relative;border:1px solid #102f50;border-radius:6px;background:linear-gradient(128deg,#061527 0%,#102f50 62%,#081b33 100%);color:#fff;padding:38px 44px 34px;box-shadow:0 8px 24px rgba(8,27,51,.12)}.report-eyebrow{margin-bottom:12px;color:#bed7f1;font-size:11px;font-weight:750;text-transform:uppercase}.report-header h1{max-width:760px;margin:0;color:#fff;font-size:38px;font-weight:720;line-height:1.12;letter-spacing:0;overflow-wrap:anywhere}.report-subtitle{max-width:730px;margin:14px 0 0;color:#e3edf7;font-size:16px;line-height:1.5;white-space:pre-line}.report-meta{display:flex;justify-content:space-between;gap:18px;margin-top:22px;padding-top:14px;border-top:1px solid rgba(190,215,241,.28);color:#bed0e2;font-size:11px}.report-section{margin-top:16px;border:1px solid #e6ebf0;border-radius:6px;background:#fff;padding:30px 34px;box-shadow:0 4px 16px rgba(29,48,69,.05);overflow-wrap:anywhere}.section-kicker{margin-bottom:3px;color:#51708f;font-size:10px;font-weight:750;text-transform:uppercase}.report-section h2{margin:0 0 18px;color:#0b2139;font-size:21px;font-weight:730;line-height:1.25;letter-spacing:0}.report-section h3{margin:16px 0 7px;color:#173651;font-size:14px;line-height:1.4}.report-paragraph{margin:0;white-space:pre-line}.report-paragraph+.report-paragraph{margin-top:12px}.decision-box{border-left:5px solid #123a63;background:#e6edf5;color:#17314c;padding:18px 20px;font-size:15px;line-height:1.6}.decision-box strong{color:#081b33}.metric-grid,.timeline-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:16px}.metric-tile{min-height:112px;border:1px solid #dce3eb;border-radius:5px;background:#f6f8fb;padding:16px}.metric-value{color:#0c3156;font-size:25px;font-weight:760;line-height:1.15;overflow-wrap:anywhere}.metric-label{margin-top:5px;color:#263e57;font-size:11px;font-weight:730}.metric-tile p{margin:5px 0 0;color:#66768a;font-size:10px;line-height:1.45}.state-flow{display:grid;grid-template-columns:minmax(0,1fr) 42px minmax(0,1fr);align-items:stretch;margin:22px 0}.state-block{display:flex;min-height:105px;flex-direction:column;justify-content:center;border:1px solid #dce3eb;border-radius:5px;padding:16px 18px}.current-state{background:#f6f8fb}.target-state{border-color:#c6e3da;background:#e9f6f2}.state-block small{margin-bottom:6px;color:#63758a;font-size:9px;font-weight:750;text-transform:uppercase}.state-block strong{color:#1b344d;font-size:12px;line-height:1.5}.target-state strong{color:#175c4c}.flow-arrow{display:grid;place-items:center;color:#31597f;font-size:22px}.evidence-chart{margin:20px 0;border:1px solid #e0e6ed;border-radius:5px;background:#fbfcfd;padding:18px}.evidence-chart figcaption{margin-bottom:13px;color:#2b4560;font-size:10px;font-weight:750;text-transform:uppercase}.chart-bars{display:grid;gap:9px}.chart-row{display:grid;grid-template-columns:minmax(100px,.9fr) minmax(130px,2fr) 64px;align-items:center;gap:10px;font-size:10px}.chart-row>span{color:#53667a}.chart-row>strong{text-align:right;color:#173d62;overflow-wrap:anywhere}.chart-track{height:9px;overflow:hidden;border-radius:2px;background:#e4e9ef}.chart-fill{height:100%;border-radius:2px;background:#356589}.report-list{display:grid;gap:9px;margin:0;padding-left:20px}.report-list li{padding-left:3px}.interpretive-note,.qualification,.method-note{margin-top:17px;border-left:3px solid #9bafc2;background:#f7f9fb;color:#536579;padding:12px 14px;font-size:12px}.table-scroll{overflow-x:auto;border:1px solid #dce3eb;border-radius:5px}.report-table{width:100%;min-width:650px;border-collapse:collapse;font-size:12px;line-height:1.5}.report-table th{background:#081b33;color:#fff;padding:11px 13px;text-align:left;font-size:10px;font-weight:720}.report-table td{border-top:1px solid #dce3eb;padding:13px;vertical-align:top}.report-table tbody tr:nth-child(even){background:#f7f9fb}.risk-table th:first-child,.risk-table td:first-child{width:92px}.risk-badge{display:inline-flex;min-width:56px;justify-content:center;border:1px solid;border-radius:4px;padding:2px 7px;font-size:9px;font-weight:750;text-transform:capitalize}.risk-high,.risk-critical{border-color:#efc5c5;background:#fff0f0;color:#a43b3b}.risk-medium{border-color:#f0d3a5;background:#fff5e7;color:#a66210}.risk-low{border-color:#cbe2d8;background:#eef7f3;color:#39705e}.opportunity-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.opportunity-item{display:grid;grid-template-columns:34px minmax(0,1fr);gap:10px;min-height:108px;border:1px solid #dce3eb;border-radius:5px;background:#fbfcfd;padding:15px}.opportunity-item>span{color:#315b81;font-size:12px;font-weight:780}.opportunity-item p{margin:0;color:#5c6d80;font-size:11px;line-height:1.5;white-space:pre-line}.recommendation-section{border-color:#c9d9e9;background:linear-gradient(#fff 0%,#f2f7fc 100%)}.recommendation-statement{margin-bottom:14px;color:#0f355a;font-size:17px;font-weight:740;line-height:1.5;white-space:pre-line}.timeline-phase{min-height:150px;border-width:4px 1px 1px;border-style:solid;border-color:#123a63 #d9e2eb #d9e2eb;border-radius:4px;background:#fff;padding:15px}.timeline-phase small{display:block;margin-bottom:6px;color:#617991;font-size:9px;font-weight:750;text-transform:uppercase}.timeline-phase h3{margin:0;color:#173651;font-size:13px;font-weight:730;line-height:1.35}.timeline-phase p{margin:5px 0 0;color:#5c6d80;font-size:11px;line-height:1.5;white-space:pre-line}.success-gate{margin-top:16px;border:1px solid #c5e1d8;border-radius:5px;background:#e9f6f2;color:#285d50;padding:17px 18px}.success-gate strong{color:#175c4c;font-size:11px;text-transform:uppercase}.success-gate p{margin:4px 0 0;font-size:12px;white-space:pre-line}.source-list{margin:0;padding:0;list-style:none;counter-reset:source}.source-list li{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;padding:13px 0 13px 38px;border-top:1px solid #e2e7ec;counter-increment:source}.source-list li:first-child{border-top:0}.source-list li:before{content:counter(source);position:absolute;top:13px;left:0;display:grid;width:24px;height:24px;place-items:center;border-radius:4px;background:#e8edf3;color:#274a6a;font-size:10px;font-weight:750}.source-list a,.inline-link{color:#205a87;font-weight:700;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}.source-list p{margin:0;color:#68788a;font-size:11px;white-space:pre-line}.invalid-source{display:inline-flex;border:1px solid #d6a3a3;border-radius:3px;background:#fff0f0;color:#8e3434;padding:1px 6px;font-size:9px;font-weight:750}.empty-report-state{border:1px dashed #d5dde5;border-radius:5px;color:#7a8794;padding:14px;text-align:center;font-size:12px}
@media(max-width:700px){body{padding:18px 10px}.report-header{border-radius:5px;padding:28px 22px 24px}.report-header h1{font-size:28px;line-height:1.16}.report-subtitle{font-size:14px}.report-meta{flex-direction:column;gap:3px}.report-section{padding:24px 18px}.report-section h2{font-size:20px}.metric-grid,.timeline-grid,.opportunity-grid{grid-template-columns:1fr}.metric-tile,.timeline-phase,.opportunity-item{min-height:0}.state-flow{grid-template-columns:1fr}.flow-arrow{height:40px;transform:rotate(90deg)}.chart-row{grid-template-columns:minmax(80px,1fr) minmax(90px,1.5fr) 52px;gap:7px}.decision-box{padding:15px 16px;font-size:14px}.source-list li{grid-template-columns:1fr;gap:6px}}
@media print{@page{size:auto;margin:14mm 12mm}html,body{background:#fff!important}body{padding:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.export-toolbar{display:none!important}.report-document{max-width:none;font-size:12px}.report-header,.report-section{box-shadow:none}.report-header{break-after:avoid}.report-section{break-inside:avoid;margin-top:10px;padding:20px 22px}.report-table thead{display:table-header-group}.report-table tr,.metric-tile,.opportunity-item,.timeline-phase,.success-gate,.source-list li{break-inside:avoid}.table-scroll{overflow:visible}.report-table{min-width:0}}
`;

export const WRITING_REPORT_CSS = `
.writing-document{color:var(--writing-text)}.writing-document .report-header{background:linear-gradient(135deg,var(--writing-header-dark),var(--writing-primary));border-color:var(--writing-primary);border-radius:14px;color:var(--writing-header-ink)}.writing-document .report-header h1,.writing-document .report-eyebrow,.writing-document .report-subtitle,.writing-document .report-meta{color:var(--writing-header-ink)}.writing-document .report-section{background:var(--writing-paper);color:var(--writing-text);border-radius:14px}.writing-document .report-section h2,.writing-document .report-section h3,.writing-document .metric-value{color:var(--writing-primary)}.writing-document .decision-box,.writing-document .recommendation-statement,.writing-document .success-gate p,.writing-document .report-paragraph,.writing-document .report-list,.writing-document .report-table td{color:var(--writing-text)}.writing-document .report-table th{background:var(--writing-primary);color:var(--writing-header-ink)}.writing-document .inline-link,.writing-document .source-list a{color:var(--writing-accent)}.writing-document .chart-fill{background:var(--writing-accent)}.writing-document .report-header:has(.document-logo){padding-left:168px}.writing-document .document-logo{position:absolute;left:40px;top:38px;width:96px;height:96px;object-fit:contain}
@media(max-width:700px){.writing-document .report-header:has(.document-logo){padding-left:22px;padding-top:112px}.writing-document .document-logo{left:22px;top:24px;width:72px;height:72px}}
`;

function cleanHeading(value: string): string {
  return value
    .trim()
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/[:：]\s*$/, "")
    .trim();
}

function headingFromLine(line: string): string {
  const markdown = line.trim().match(/^#{1,6}\s+(.+)$/);
  if (markdown) return cleanHeading(markdown[1]);
  const candidate = cleanHeading(line);
  return KNOWN_HEADINGS.has(candidate.toLowerCase()) ? candidate : "";
}

function sectionKind(title: string): GovernedReportSection["kind"] {
  const value = title.toLowerCase();
  if (/summary|assessment|bottom line|decision/.test(value)) return "decision";
  if (/risk|uncertaint|inconsisten|limitation|tension|verification/.test(value)) return "risk";
  if (/opportunit|strength|value/.test(value)) return "opportunity";
  if (/recommend|next step|action|correction/.test(value)) return "recommendation";
  if (/success|target state|scale \/ success/.test(value)) return "success";
  if (/source|reference|method/.test(value)) return "sources";
  if (/impact|implication|why it matters|consequence/.test(value)) return "impact";
  if (/context|situation|what is happening|fact|finding|evidence|result|current state/.test(value)) return "context";
  return "standard";
}

function sectionKicker(kind: GovernedReportSection["kind"]): string {
  if (kind === "decision") return "Decision";
  if (kind === "context") return "Context";
  if (kind === "impact") return "Consequence";
  if (kind === "risk") return "Control";
  if (kind === "opportunity") return "Value";
  if (kind === "recommendation") return "Action";
  if (kind === "success") return "Success";
  if (kind === "sources") return "Evidence";
  return "Brief";
}

function tableCells(line: string): string[] {
  const source = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cell = "";
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\\" && source[index + 1] === "|") {
      cell += "|";
      index += 1;
    } else if (source[index] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += source[index];
    }
  }
  cells.push(cell.trim());
  return cells;
}

function isTableDivider(line: string): boolean {
  const cells = tableCells(line);
  return cells.length > 1 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseBlocks(lines: string[], pictures: DocumentPicture[] = []): GovernedReportBlock[] {
  const blocks: GovernedReportBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    if (!lines[index].trim()) {
      index += 1;
      continue;
    }

    const image = lines[index].trim().match(PICTURE_MARKDOWN);
    const picture = image && pictures.find(item => item.id === image[2]);
    if (picture) { blocks.push({ type: "picture", picture: { ...picture, caption: image![1] || picture.caption } }); index++; continue; }
    if (index + 1 < lines.length && lines[index].includes("|") && isTableDivider(lines[index + 1])) {
      const headers = tableCells(lines[index]);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        const row = tableCells(lines[index]);
        rows.push(headers.map((_, cellIndex) => row[cellIndex] ?? ""));
        index += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    const listMatch = lines[index].match(/^\s*(?:(\d+)[.)]|[-*+])\s+(.+)$/);
    if (listMatch) {
      const ordered = Boolean(listMatch[1]);
      const items: string[] = [];
      while (index < lines.length) {
        const match = lines[index].match(/^\s*(?:(\d+)[.)]|[-*+])\s+(.+)$/);
        if (!match || Boolean(match[1]) !== ordered) break;
        items.push(match[2].trim());
        index += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim()) {
      if (paragraph.length && PICTURE_MARKDOWN.test(lines[index].trim())) break;
      if (paragraph.length && lines[index].match(/^\s*(?:(\d+)[.)]|[-*+])\s+(.+)$/)) break;
      if (paragraph.length && index + 1 < lines.length && lines[index].includes("|") && isTableDivider(lines[index + 1])) break;
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ type: "paragraph", text: paragraph.join("\n") });
  }
  return blocks;
}

export function parseGovernedReport(input: GovernedReportInput): GovernedReportSection[] {
  const lines = input.content.replace(/\r\n?/g, "\n").split("\n");
  const groups: Array<{ title: string; lines: string[] }> = [];
  let current = { title: "Report", lines: [] as string[] };

  for (const line of lines) {
    const heading = headingFromLine(line);
    const duplicatesTitle = Boolean(heading) && groups.length === 0 && current.lines.length === 0 && heading.toLowerCase() === input.title.trim().toLowerCase();
    if (duplicatesTitle) continue;
    if (heading) {
      if (current.lines.some((item) => item.trim())) groups.push(current);
      current = { title: heading, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.some((item) => item.trim())) groups.push(current);

  if (!groups.length) return [];
  return groups.map((group, index) => {
    const kind = group.title === "Report" && index === 0 ? "decision" : sectionKind(group.title);
    return {
      title: group.title === "Report" ? (index === 0 ? "Executive Summary" : "Report") : group.title,
      kicker: sectionKicker(kind),
      kind,
      blocks: parseBlocks(group.lines, documentPictures(input.pictures)),
    };
  });
}

function metricUnit(value: string): string {
  const normalized = value.toLowerCase();
  const ratio = value.match(/\d\s*\/\s*(\d+)/);
  if (ratio) return `ratio:${ratio[1]}`;
  if (normalized.includes("%")) return "percent";
  const currency = value.match(/([$€£¥]).*?\d[\d,.]*\s*(k|m|b|thousand|million|billion)?\b/i);
  if (currency) return `currency:${currency[1]}:${currency[2]?.toLowerCase() || "base"}`;
  const duration = normalized.match(/\b(day|days|hour|hours|week|weeks|month|months|year|years)\b/);
  if (duration) return duration[1].replace(/s$/, "");
  const scale = normalized.match(/\d[\d,.]*\s*(k|m|b|thousand|million|billion)\b/);
  return scale ? `number:${scale[1]}` : "number";
}

function metricFromItem(item: string): GovernedReportMetric | null {
  const colon = item.match(/^([^:]{1,90}):\s*([^\n]+)$/);
  if (!colon) return null;
  const valueMatch = colon[2].match(/[-+]?\d[\d,]*(?:\.\d+)?/);
  if (!valueMatch) return null;
  const numericValue = Number(valueMatch[0].replaceAll(",", ""));
  if (!Number.isFinite(numericValue) || numericValue < 0) return null;
  const detailParts = colon[2].split(/\s+[–—-]\s+/, 2);
  return {
    label: colon[1].trim(),
    value: detailParts[0].trim(),
    detail: detailParts[1]?.trim() || "",
    numericValue,
    unit: metricUnit(detailParts[0]),
  };
}

export function reportMetrics(section: GovernedReportSection, block: GovernedReportBlock): GovernedReportMetric[] {
  if (block.type !== "list" || !/(metric|fact|evidence|snapshot|performance|overview|summary)/i.test(section.title)) return [];
  const metrics = block.items.map(metricFromItem).filter((item): item is GovernedReportMetric => Boolean(item));
  return metrics.length >= 2 && metrics.length === block.items.length ? metrics : [];
}

export function comparableReportMetrics(metrics: GovernedReportMetric[]): GovernedReportMetric[] {
  if (metrics.length < 2) return [];
  const unit = metrics[0].unit;
  return metrics.every((metric) => metric.unit === unit) ? metrics : [];
}

export function reportStatePair(block: GovernedReportBlock): GovernedReportStatePair | null {
  if (block.type !== "list" || block.items.length !== 2) return null;
  let current = "";
  let target = "";
  for (const item of block.items) {
    const currentMatch = item.match(/^(?:current|current state|current model)\s*:\s*(.+)$/i);
    const targetMatch = item.match(/^(?:target|target state|target model|future state)\s*:\s*(.+)$/i);
    if (currentMatch) current = currentMatch[1].trim();
    if (targetMatch) target = targetMatch[1].trim();
  }
  return current && target ? { current, target } : null;
}

export function reportTimeline(block: GovernedReportBlock): GovernedTimelineItem[] {
  if (block.type !== "list") return [];
  const items = block.items.map((item) => {
    const match = item.match(/^((?:days?|weeks?|months?|phase)\s+[^:]{1,40})\s*:\s*(.+)$/i);
    if (!match) return null;
    const detailParts = match[2].split(/\s+[–—-]\s+/, 2);
    return { period: match[1].trim(), title: detailParts[0].trim(), detail: detailParts[1]?.trim() || "" };
  }).filter((item): item is GovernedTimelineItem => Boolean(item));
  return items.length >= 2 && items.length === block.items.length ? items : [];
}

export function reportRiskLevel(value: string): "critical" | "high" | "medium" | "low" | "" {
  const level = value.trim().toLowerCase().match(/^(critical|high|medium|low)\b/)?.[1] as "critical" | "high" | "medium" | "low" | undefined;
  return level || "";
}

function ipv4IsNonPublic(hostname: string): boolean {
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 0 || parts[0] === 10 || parts[0] === 127 || parts[0] >= 224
    || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)
    || (parts[0] === 169 && parts[1] === 254)
    || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
    || (parts[0] === 192 && (parts[1] === 0 || parts[1] === 168 || (parts[1] === 88 && parts[2] === 99)))
    || (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19 || (parts[1] === 51 && parts[2] === 100)))
    || (parts[0] === 203 && parts[1] === 0 && parts[2] === 113);
}

export function safeExternalReportUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password || url.port) return "";
    const hostname = url.hostname.toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
    const internalName = [".corp", ".home", ".internal", ".intranet", ".lan", ".local", ".localdomain"].some((suffix) => hostname.endsWith(suffix));
    if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || internalName || (!hostname.includes(".") && !hostname.includes(":")) || ipv4IsNonPublic(hostname)) return "";
    if (hostname === "::" || hostname === "::1" || hostname.startsWith("fc") || hostname.startsWith("fd") || /^fe[89ab]/.test(hostname) || hostname.startsWith("::ffff:") || hostname.startsWith("2001:db8:")) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] || character);
}

function inlineHtml(value: string): string {
  const pattern = /(\[([^\]]+)\]\(([^)]+)\)|https?:\/\/[^\s<]+)/g;
  let output = "";
  let cursor = 0;
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0;
    output += escapeHtml(value.slice(cursor, index)).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    const markdownLabel = match[2];
    const candidate = markdownLabel ? match[3] : match[0];
    const safe = safeExternalReportUrl(candidate.replace(/[),.;]+$/, ""));
    if (safe) {
      output += `<a class="inline-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(markdownLabel || candidate)}</a>`;
    } else {
      output += markdownLabel ? `${escapeHtml(markdownLabel)} <span class="invalid-source">Link unavailable</span>` : '<span class="invalid-source">Source unavailable</span>';
    }
    cursor = index + match[0].length;
  }
  output += escapeHtml(value.slice(cursor)).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return output;
}

function renderMetricHtml(metrics: GovernedReportMetric[], includeGraphs = true): string {
  const comparable = comparableReportMetrics(metrics);
  const max = Math.max(1, ...comparable.map((metric) => metric.numericValue));
  return `<div class="metric-grid">${metrics.map((metric) => `<div class="metric-tile"><div class="metric-value">${inlineHtml(metric.value)}</div><div class="metric-label">${inlineHtml(metric.label)}</div>${metric.detail ? `<p>${inlineHtml(metric.detail)}</p>` : ""}</div>`).join("")}</div>${includeGraphs && comparable.length ? `<figure class="evidence-chart"><figcaption>Evidence snapshot</figcaption><div class="chart-bars">${comparable.map((metric) => `<div class="chart-row"><span>${inlineHtml(metric.label)}</span><div class="chart-track"><div class="chart-fill" style="width:${(metric.numericValue === 0 ? 0 : Math.max(4, metric.numericValue / max * 100)).toFixed(2)}%"></div></div><strong>${inlineHtml(metric.value)}</strong></div>`).join("")}</div></figure>` : ""}`;
}

function renderBlockHtml(section: GovernedReportSection, block: GovernedReportBlock, blockIndex: number, appearance: DocumentAppearance): string {
  if (block.type === "picture") return `<figure class="document-picture"><img src="${escapeHtml(block.picture.dataUrl)}" alt="${escapeHtml(block.picture.caption)}" style="width:100%;max-height:320px;object-fit:contain"><figcaption>${block.picture.origin === "generated" ? "AI-generated illustration · " : ""}${escapeHtml(block.picture.caption)}</figcaption></figure>`;
  const metrics = reportMetrics(section, block);
  if (metrics.length) return renderMetricHtml(metrics, appearance.includeGraphs);
  const statePair = reportStatePair(block);
  if (statePair && appearance.includeGraphs) return `<div class="state-flow"><div class="state-block current-state"><small>Current state</small><strong>${inlineHtml(statePair.current)}</strong></div><div class="flow-arrow" aria-hidden="true">→</div><div class="state-block target-state"><small>Target state</small><strong>${inlineHtml(statePair.target)}</strong></div></div>`;
  const timeline = reportTimeline(block);
  if (timeline.length && appearance.includeGraphs) return `<div class="timeline-grid">${timeline.map((item) => `<div class="timeline-phase"><small>${inlineHtml(item.period)}</small><h3>${inlineHtml(item.title)}</h3>${item.detail ? `<p>${inlineHtml(item.detail)}</p>` : ""}</div>`).join("")}</div>`;

  if (block.type === "paragraph") {
    if (section.kind === "decision" && blockIndex === 0) return `<div class="decision-box">${inlineHtml(block.text)}</div>`;
    if (section.kind === "recommendation" && blockIndex === 0) return `<div class="recommendation-statement">${inlineHtml(block.text)}</div>`;
    if (section.kind === "success") return `<div class="success-gate"><strong>${inlineHtml(section.title)}</strong><p>${inlineHtml(block.text)}</p></div>`;
    return `<p class="report-paragraph">${inlineHtml(block.text)}</p>`;
  }

  if (block.type === "table") {
    if (!appearance.includeTables) return block.rows.map(row => `<p class="report-paragraph">${row.map((cell, index) => `<strong>${inlineHtml(block.headers[index])}:</strong> ${inlineHtml(cell)}`).join(" · ")}</p>`).join("");
    const risk = section.kind === "risk";
    return `<div class="table-scroll"><table class="report-table${risk ? " risk-table" : ""}"><thead><tr>${block.headers.map((header) => `<th>${inlineHtml(header)}</th>`).join("")}</tr></thead><tbody>${block.rows.map((row) => `<tr>${row.map((cell, cellIndex) => {
      const level = risk && cellIndex === 0 ? reportRiskLevel(cell) : "";
      return `<td>${level ? `<span class="risk-badge risk-${level}">${escapeHtml(level)}</span>${cell.trim().toLowerCase() !== level ? ` ${inlineHtml(cell.replace(/^(critical|high|medium|low)\b[\s:–—-]*/i, ""))}` : ""}` : inlineHtml(cell)}</td>`;
    }).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  if (!appearance.includeBullets) return block.items.map(item => `<p class="report-paragraph">${inlineHtml(item)}</p>`).join("");
  if (section.kind === "opportunity") {
    return `<div class="opportunity-grid">${block.items.map((item, index) => `<div class="opportunity-item"><span>${String(index + 1).padStart(2, "0")}</span><p>${inlineHtml(item)}</p></div>`).join("")}</div>`;
  }
  if (section.kind === "sources") {
    return `<ol class="source-list">${block.items.map((item) => `<li><p>${inlineHtml(item)}</p></li>`).join("")}</ol>`;
  }
  return `<${block.ordered ? "ol" : "ul"} class="report-list">${block.items.map((item) => `<li>${inlineHtml(item)}</li>`).join("")}</${block.ordered ? "ol" : "ul"}>`;
}

export function renderGovernedReportHtml(input: GovernedReportInput): string {
  const sections = parseGovernedReport(input);
  const appearance = documentAppearance(input.appearance);
  const safeSources = (input.sources || []).map((source) => safeExternalReportUrl(source)).filter(Boolean);
  const sourceSection = safeSources.length ? `<section class="report-section"><div class="section-kicker">Evidence</div><h2>Sources</h2><ol class="source-list">${safeSources.map((source) => `<li><p><a href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(new URL(source).hostname.replace(/^www\./, ""))}</a></p></li>`).join("")}</ol></section>` : "";
  const body = sections.length
    ? sections.map((section) => `<section class="report-section${section.kind === "recommendation" ? " recommendation-section" : ""}"><div class="section-kicker">${escapeHtml(section.kicker)}</div><h2>${escapeHtml(section.title)}</h2>${section.blocks.map((block, index) => renderBlockHtml(section, block, index, appearance)).join("")}</section>`).join("")
    : '<section class="report-section"><div class="empty-report-state">Add report content to begin the preview.</div></section>';
  return `<article class="report-document writing-document" style="${documentCssText(appearance)}"><header class="report-header">${appearance.logoDataUrl ? `<img class="document-logo" src="${escapeHtml(appearance.logoDataUrl)}" alt="Document logo" width="96" height="96">` : ""}<div class="report-eyebrow">${escapeHtml(input.eyebrow || "TraceGrid | Intelligence Information Report")}</div><h1>${escapeHtml(input.title.trim() || "Untitled report")}</h1>${input.subtitle?.trim() ? `<p class="report-subtitle">${inlineHtml(input.subtitle.trim())}</p>` : ""}<div class="report-meta"><span>${escapeHtml(input.audience?.trim() || "Private executive workspace")}</span><span>${escapeHtml(input.date?.trim() || new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" }).format(new Date()))}</span></div></header>${body}${sourceSection}</article>`;
}

/** The archived copy kept in Assets: the export layout without the print toolbar; documents leave TraceGrid only as protected PDFs. */
export function governedReportDocumentHtml(input: GovernedReportInput): string {
  return documentExportHtml(input, { toolbar: false });
}

export function governedReportFilename(title: string): string {
  return `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 96) || "executive-report"}.html`;
}

/** Reports leave TraceGrid as protected PDFs only: the server lays the document out, locks, certifies and fingerprints it. */
export async function downloadGovernedReport(input: GovernedReportInput): Promise<boolean> {
  const { composeReportPdf, saveReportPdf } = await import("@/lib/tracegrid/report-file");
  saveReportPdf(await composeReportPdf({ kind: "writing-studio", report: input }));
  const { archiveBrowserReport } = await import("@/vendor/writing-studio/lib/document-asset-client");
  return archiveBrowserReport(input, "writing");
}
