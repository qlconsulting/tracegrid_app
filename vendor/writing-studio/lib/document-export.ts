import MarkdownIt from "markdown-it";
import { documentAppearance, documentCssVariables } from "@/vendor/writing-studio/lib/document-appearance";
import { documentPictures } from "@/vendor/writing-studio/lib/document-pictures";
import { QL_DOCUMENT_LOGO } from "@/vendor/writing-studio/lib/document-export-logo";
import type { GovernedReportInput } from "@/vendor/writing-studio/lib/writing-report";

type Token = ReturnType<typeof markdown.parse>[number];
function publicResearchUrl(value: string): string {
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port || !host.includes(".") || host.includes(":") || /^\d+(?:\.\d+){3}$/.test(host) || /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|lan|corp|home)$/.test(host) || [...url.searchParams.keys()].some(key => /token|secret|password|api.?key|signature|credential|auth/i.test(key))) return "";
    return url.href;
  } catch { return ""; }
}
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cssString = (value: string) => JSON.stringify(value).replace(/</g, "\\3c ").replace(/>/g, "\\3e ");
const markdown = new MarkdownIt({ html: false, linkify: false, typographer: false });
markdown.validateLink = value => Boolean(publicResearchUrl(value)) || /^document-picture:[a-zA-Z0-9_-]{1,80}$/.test(value);
markdown.renderer.rules.image = (tokens, index, _options, env) => {
  const token = tokens[index], src = token.attrGet("src"), id = typeof src === "string" ? src.replace(/^document-picture:/, "") : undefined;
  const picture = documentPictures(env?.pictures).find(item => item.id === id);
  const caption = token.content || picture?.caption || "Image";
  return picture ? `<span class="export-picture"><img src="${escape(picture.dataUrl)}" alt="${escape(caption)}"><span class="export-picture-caption">${picture.origin === "generated" ? "AI-generated illustration · " : ""}${escape(caption)}</span></span>` : `<span>${escape(token.content || "Image")}</span>`;
};
const inline = (value: string) => markdown.renderInline(value);
const plain = (value: string) => value.replace(/\*\*|__/g, "");
const KNOWN_HEADING = /^(?:executive summary|summary|recommendations?|recommended actions|next steps|key facts|key metrics|evidence snapshot|current state|target state|timeline|risks|sources|references|conclusion|evidence limitations|findings|business impact)$/i;
function sourceMarkdown(content: string): string {
  // Preserve unmarked legacy headings without touching fenced code or list text.
  let fence = false;
  return content.replace(/\r\n?/g, "\n").split("\n").map(line => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const title = line.trim().replace(/^\*\*(.+)\*\*$/, "$1").replace(/:$/, "");
    return !fence && KNOWN_HEADING.test(title) ? `## ${title}` : line;
  }).join("\n");
}
function textTable(tokens: Token[], env: Record<string, unknown>): string {
  const rows: string[][] = []; let row: string[] = [];
  for (const token of tokens) {
    if (token.type === "tr_open") row = [];
    if (token.type === "inline") row.push(markdown.renderer.renderInline(token.children || [], markdown.options, env));
    if (token.type === "tr_close") rows.push(row);
  }
  const [headers = [], ...body] = rows;
  return `<div class="export-table-text">${body.length ? body.map(cells => `<div class="export-record">${cells.map((cell, i) => `<p><strong>${headers[i] || `Column ${i + 1}`}:</strong> ${cell}</p>`).join("")}</div>`).join("") : `<p>${headers.join(" · ")}</p>`}</div>`;
}
function listGraphic(tokens: Token[], heading: string): string {
  if (tokens.filter(t => t.type === "bullet_list_open" || t.type === "ordered_list_open").length !== 1) return "";
  const items = tokens.filter(t => t.type === "inline").map(t => t.content);
  if (items.length < 2 || items.length !== tokens.filter(t => t.type === "list_item_open").length) return "";
  const pairs = items.map(item => plain(item).match(/^([^:]{1,90}):\s*(.+)$/));
  if (pairs.some(p => !p)) return "";
  if (items.length === 2 && /^current(?: state| model)?$/i.test(pairs[0]![1]) && /^(?:target|future)(?: state| model)?$/i.test(pairs[1]![1])) {
    return `<figure class="export-flow" data-export-graph="states">${pairs.map(p => `<div><strong>${escape(p![1])}</strong><p>${inline(p![2])}</p></div>`).join('<span class="export-arrow" aria-hidden="true">→</span>')}</figure>`;
  }
  if (pairs.every(p => /^(?:days?|weeks?|months?|phase)\s+/i.test(p![1]))) {
    return `<figure class="export-timeline" data-export-graph="timeline">${pairs.map(p => `<div><strong>${escape(p![1])}</strong><p>${inline(p![2])}</p></div>`).join("")}</figure>`;
  }
  if (!/(metric|fact|evidence|snapshot|performance|overview|summary)/i.test(heading)) return "";
  const metrics = pairs.map(p => { const m = p![2].match(/^([$€£¥]?)(\d[\d,]*(?:\.\d+)?)\s*(%|days?|weeks?|months?|hours?|k|m|b)?(?=\s|$)/i); return m ? { label: p![1], description: p![2], value: Number(m[2].replaceAll(",", "")), unit: `${m[1]}:${(m[3] || "").toLowerCase()}` } : null; });
  if (metrics.some(m => !m) || !metrics.every(m => m!.unit === metrics[0]!.unit)) return "";
  const max = Math.max(1, ...metrics.map(m => m!.value));
  return `<figure class="export-metrics" data-export-graph="metrics">${metrics.map(m => `<div class="export-metric"><p><strong>${escape(m!.label)}:</strong> ${inline(m!.description)}</p><div class="export-track"><div style="width:${(m!.value / max * 100).toFixed(3)}%"></div></div></div>`).join("")}</figure>`;
}
function reportBody(input: GovernedReportInput): string {
  const appearance = documentAppearance(input.appearance), env = { pictures: documentPictures(input.pictures) };
  const tokens = markdown.parse(sourceMarkdown(input.content), env);
  let html = "", section = 0, currentHeading = "", callout = false, listDepth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "heading_open") {
      const content = tokens[i + 1];
      if (i === 0 && plain(content.content).trim().toLowerCase() === input.title.trim().toLowerCase()) { i += 2; continue; }
      const main = token.tag === "h1" || token.tag === "h2";
      const tag = main ? "h2" : token.tag;
      currentHeading = plain(content.content);
      const number = main ? ++section : 0;
      html += `<${tag}>${main && !/^\d+[.)]\s/.test(currentHeading) ? `<span class="export-section-number">${number}. </span>` : ""}${markdown.renderer.renderInline(content.children || [], markdown.options, env)}</${tag}>`;
      callout = main && /summary|conclusion|decision|recommendation/i.test(currentHeading);
      i += 2; continue;
    }
    if (token.type === "table_open" && !appearance.includeTables) {
      let end = i; while (end < tokens.length && tokens[end].type !== "table_close") end++;
      html += textTable(tokens.slice(i, end + 1), env); i = end; callout = false; continue;
    }
    if ((token.type === "bullet_list_open" || token.type === "ordered_list_open") && appearance.includeGraphs) {
      let nesting = 0, end = i;
      for (; end < tokens.length; end++) { if (tokens[end].type === token.type) nesting++;
        if (tokens[end].type === token.type.replace("_open", "_close")) { nesting--; if (!nesting) break; }
      }
      const graphic = listGraphic(tokens.slice(i, end + 1), currentHeading);
      if (graphic) { html += graphic; i = end; callout = false; continue; }
    }
    if (token.type === "bullet_list_open" || token.type === "ordered_list_open") { listDepth++; if (!appearance.includeBullets) { html += '<div class="export-list-plain">'; continue; } }
    if (token.type === "bullet_list_close" || token.type === "ordered_list_close") { listDepth--; if (!appearance.includeBullets) { html += "</div>"; continue; } }
    if (!appearance.includeBullets && token.type === "list_item_open") { html += '<div class="export-list-item">'; continue; }
    if (!appearance.includeBullets && token.type === "list_item_close") { html += "</div>"; continue; }
    if (!appearance.includeBullets && listDepth && (token.type === "paragraph_open" || token.type === "paragraph_close")) token.hidden = false;
    if (callout && token.type === "paragraph_open" && !listDepth) token.attrJoin("class", "export-callout");
    if (callout && token.type === "paragraph_close") callout = false;
    if (token.type === "inline") html += markdown.renderer.renderInline(token.children || [], markdown.options, env);
    else if (markdown.renderer.rules[token.type]) html += markdown.renderer.rules[token.type]!(tokens, i, markdown.options, env, markdown.renderer);
    else html += markdown.renderer.renderToken(tokens, i, markdown.options);
  }
  const sources = [...new Set((input.sources || []).map(publicResearchUrl).filter(Boolean))];
  if (sources.length) html += `<section class="export-sources"><h2>${++section}. Sources</h2>${appearance.includeBullets ? `<ol>${sources.map(url => `<li><a href="${escape(url)}">${escape(url)}</a></li>`).join("")}</ol>` : sources.map(url => `<p><a href="${escape(url)}">${escape(url)}</a></p>`).join("")}</section>`;
  return html;
}

export function documentExportHtml(input: GovernedReportInput, options: { toolbar?: boolean } = {}): string {
  const appearance = documentAppearance(input.appearance), colors = documentCssVariables(appearance);
  const title = input.title.trim() || "Executive document";
  const label = input.eyebrow?.trim() || "Executive document";
  const audience = input.audience?.trim() || "";
  const date = input.date?.trim() || new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" }).format(new Date());
  const variables = Object.entries(colors).map(([k, v]) => `${k}:${v}`).join(";");
  const logo = appearance.logoDataUrl || QL_DOCUMENT_LOGO;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src ${options.toolbar === false ? "'none'" : "'unsafe-inline'"}; base-uri 'none'; form-action 'none'"><title>${escape(title)}</title><style>
:root{color-scheme:light;${variables};--export-tint:color-mix(in srgb,var(--writing-accent) 5%,var(--writing-paper));--export-rule:color-mix(in srgb,var(--writing-primary) 20%,var(--writing-paper))}
*{box-sizing:border-box}html,body{margin:0;padding:0}body{background:#e9edf1;color:var(--writing-text);font-family:Arial,Helvetica,sans-serif;font-size:9.2pt;line-height:1.36;-webkit-print-color-adjust:exact;print-color-adjust:exact}.export-toolbar{max-width:8.5in;margin:16px auto;display:flex;justify-content:flex-end}.export-toolbar button{background:var(--writing-primary);color:var(--writing-header-ink);border:0;padding:10px 18px;border-radius:4px;font:700 12px Arial;cursor:pointer}.export-cover,.export-body{width:8.5in;margin:0 auto 20px;background:var(--writing-paper)}.export-cover{page:cover;min-height:11in;padding:1.1in .52in .65in;break-after:page;display:flex;align-items:center;flex-direction:column}.export-logo{width:1.45in;height:1.45in;object-fit:contain;margin:.04in 0 .42in}.export-title-panel{background:var(--writing-primary);color:var(--writing-header-ink);border:1.5pt solid var(--writing-accent);width:6.65in;padding:22pt 24pt 18pt;text-align:center;min-height:2.9in;display:flex;flex-direction:column;justify-content:space-between;gap:22pt}.export-title-panel h1{font-size:27pt;line-height:1.13;margin:0;overflow-wrap:anywhere}.export-title-panel p{font-size:12pt;line-height:1.5;margin:0;white-space:pre-line;overflow-wrap:anywhere}.export-title-panel .export-date{font-size:11pt}.export-cover-note{margin-top:.48in;border:1px solid var(--export-rule);background:var(--export-tint);padding:9pt;width:100%;font-size:10pt;font-weight:700;white-space:pre-line}.export-body{padding:0 .64in .55in;min-height:11in;overflow-wrap:anywhere}.export-running-header{background:var(--writing-primary);color:var(--writing-header-ink);font-size:7.2pt;font-weight:700;margin:0 -.64in .38in;padding:9pt .55in;overflow-wrap:anywhere}.export-content h2{font-size:18pt;line-height:1.15;color:var(--writing-primary);margin:16pt 0 8pt;break-after:avoid;page-break-after:avoid}.export-content h2:first-child{margin-top:0}.export-content h3{font-size:13.5pt;line-height:1.2;color:var(--writing-accent);margin:14pt 0 6pt;break-after:avoid}.export-content h4,.export-content h5,.export-content h6{font-size:11pt;color:var(--writing-accent);margin:11pt 0 5pt;break-after:avoid}.export-content p{margin:0 0 6pt;orphans:3;widows:3}.export-content ul,.export-content ol{margin:5pt 0 12pt;padding-left:15pt}.export-content li{margin:0 0 5pt;padding-left:2pt;orphans:2;widows:2}.export-list-plain,.export-table-text{margin:6pt 0 12pt}.export-list-item{margin-bottom:6pt}.export-record{margin:8pt 0;padding:7pt 0;border-bottom:1px solid var(--export-rule);break-inside:avoid}.export-record p{margin-bottom:4pt}.export-content table{width:100%;table-layout:fixed;border-collapse:collapse;margin:8pt 0 12pt;font-size:7.5pt;line-height:1.3;overflow-wrap:anywhere}.export-content th{background:var(--writing-primary);color:var(--writing-header-ink);font-size:7.5pt;font-weight:700;text-align:left;padding:5pt;border:1px solid var(--export-rule)}.export-content td{vertical-align:top;padding:5pt;border:1px solid var(--export-rule)}.export-content tbody tr:nth-child(even){background:var(--export-tint)}.export-content thead{display:table-header-group}.export-content tr{break-inside:avoid;page-break-inside:avoid}.export-content a{color:var(--writing-accent);overflow-wrap:anywhere}.export-callout,.export-content blockquote{border:1px solid var(--writing-accent);background:var(--export-tint);padding:9pt;font-size:10pt;font-weight:700;margin:8pt -7pt 11pt;break-inside:avoid}.export-content blockquote p:last-child{margin-bottom:0}.export-content pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:8pt;border:1px solid var(--export-rule);padding:9pt}.export-content code{font-size:.95em}.export-content hr{border:0;border-top:1px solid var(--export-rule);margin:12pt 0}.export-metrics,.export-timeline,.export-flow{margin:10pt 0 14pt;break-inside:avoid}.export-metric{margin:8pt 0}.export-track{height:7pt;background:var(--export-tint);border:1px solid var(--export-rule)}.export-track>div{height:100%;background:var(--writing-accent)}.export-flow{display:flex;gap:12pt;align-items:stretch}.export-flow>div{flex:1;border:1px solid var(--export-rule);background:var(--export-tint);padding:10pt}.export-flow strong,.export-timeline strong{color:var(--writing-primary)}.export-arrow{align-self:center;color:var(--writing-accent);font-size:20pt}.export-timeline{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8pt}.export-timeline>div{border:1px solid var(--export-rule);padding:9pt}.export-sources{font-size:8pt}.export-screen-footer{display:flex;justify-content:space-between;color:var(--writing-text);opacity:.7;font-size:7pt;margin-top:24pt;padding-top:9pt;border-top:1px solid var(--export-rule)}
.export-cover,.export-body{font-family:Arial,Helvetica,sans-serif;font-weight:400;letter-spacing:normal;text-shadow:none}.export-title-panel h1,.export-content h2,.export-content h3,.export-content h4,.export-content h5,.export-content h6{font-family:Arial,Helvetica,sans-serif;font-weight:700;letter-spacing:normal;text-shadow:none!important}.export-picture{display:block;margin:12pt 0;break-inside:avoid}.export-picture img{display:block;width:100%;max-height:220pt;object-fit:contain}.export-picture-caption{display:block;font-size:8pt;font-weight:400;line-height:1.4;margin-top:5pt;color:var(--writing-text)}
@page{size:Letter;margin:19mm 16.25mm 17mm;@top-center{content:${cssString(label)};background:${appearance.primaryColor};color:${colors["--writing-header-ink"]};font-family:Arial,Helvetica,sans-serif;font-size:7.2pt;font-weight:bold;vertical-align:middle;width:215.9mm;margin:0 -16.25mm 9mm;padding:0;text-indent:14mm;text-align:left}@bottom-left{content:${cssString(audience || label)};font-family:Arial,Helvetica,sans-serif;font-size:7pt;color:${appearance.textColor}}@bottom-right{content:"Page " counter(page);font-family:Arial,Helvetica,sans-serif;font-size:7pt;color:${appearance.textColor}}}
@page cover{margin:0;@top-center{content:none;background:transparent}@bottom-left{content:none}@bottom-right{content:none}}
@media print{html,body{background:var(--writing-paper);width:auto;min-width:0}.export-toolbar,.export-running-header,.export-screen-footer{display:none!important}.export-cover{width:215.9mm;min-height:279.4mm;margin:0;padding:28mm 13.2mm 17mm}.export-body{width:auto;min-height:0;margin:0;padding:0}.export-title-panel{max-width:100%}.export-content{margin:0}.export-content h2{break-after:avoid}.export-content p{orphans:3;widows:3}}
@media screen and (max-width:840px){.export-toolbar{padding:0 12px}.export-cover,.export-body{margin-left:auto;margin-right:auto;max-width:100%}.export-cover{padding-left:5%;padding-right:5%}.export-title-panel{width:100%}.export-body{padding-left:6%;padding-right:6%}.export-running-header{margin-left:-6.82%;margin-right:-6.82%}}
</style></head><body data-document-export="ql-reference-v1">${options.toolbar === false ? "" : '<div class="export-toolbar"><button type="button" onclick="window.print()">Print / Save PDF</button></div>'}<section class="export-cover"><img class="export-logo" src="${escape(logo)}" alt="Document logo"><div class="export-title-panel"><h1>${escape(title)}</h1>${input.subtitle?.trim() ? `<p>${escape(input.subtitle.trim())}</p>` : ""}<p>${escape(label)}</p><p class="export-date">${escape(date)}</p></div>${audience ? `<div class="export-cover-note">${escape(audience)}</div>` : ""}</section><article class="export-body"><header class="export-running-header">${escape(label)}</header><main class="export-content">${reportBody(input)}</main><footer class="export-screen-footer"><span>${escape(audience || label)}</span><span>${escape(date)}</span></footer></article></body></html>`;
}
