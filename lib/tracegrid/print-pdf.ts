/*
 * The one export path for generated reports: the browser prints a self-contained document and the person saves it
 * with the PDF destination. No HTML, Word or text file is handed out. Browser-only; call from a user action.
 */

const escapeText = (value: string) => value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

/** Wraps markup in a complete print document whose title becomes the PDF's suggested file name. */
export function pdfDocument(body: string, filename: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeText(filename)}</title></head><body style="margin:0;background:#fff">${body}</body></html>`;
}

/** A plain document for text-first reports: a title, then labeled blocks shown exactly as written. */
export function plainPdfDocument(title: string, blocks: readonly { label?: string; text: string; monospace?: boolean }[], filename: string): string {
  const style = '<style>@page{size:Letter;margin:.7in}body{font:12px/1.6 Arial,Helvetica,sans-serif;color:#111}h1{font-size:18px;margin:0 0 14px}h2{font-size:12px;letter-spacing:.06em;text-transform:uppercase;margin:18px 0 6px}pre,.block{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}pre{font:11.5px/1.55 "Courier New",Courier,monospace}</style>';
  const body = blocks.map(block => `${block.label ? `<h2>${escapeText(block.label)}</h2>` : ''}${block.monospace ? `<pre>${escapeText(block.text)}</pre>` : `<div class="block">${escapeText(block.text)}</div>`}`).join('');
  return pdfDocument(`${style}<h1>${escapeText(title)}</h1>${body}`, filename);
}

/** Opens the print dialog for one document in a hidden frame, then removes the frame. */
export function printPdf(documentHtml: string, filename: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('data-print-document', filename);
  frame.tabIndex = -1;
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0', visibility: 'hidden' });
  let removed = false;
  const remove = () => { if (!removed) { removed = true; frame.remove(); } };
  frame.onload = () => {
    const view = frame.contentWindow;
    if (!view) { remove(); return; }
    view.addEventListener('afterprint', () => setTimeout(remove, 2000), { once: true });
    setTimeout(() => { view.focus(); view.print(); }, 120);
    setTimeout(remove, 120000);
  };
  frame.srcdoc = documentHtml;
  document.body.appendChild(frame);
}
