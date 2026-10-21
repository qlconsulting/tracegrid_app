const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const output = process.env.STUDIO_OUTPUT_DIR || '/home/agent/workspace/outputs/writing-studio-browser';
fs.mkdirSync(output, { recursive: true });
const origin = 'http://127.0.0.1:3000';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, storageState: '/home/agent/workspace/outputs/writing-studio-session.json', acceptDownloads: true });
  async function useLocalPreviewSession() {
    if (new URL(origin).hostname !== '127.0.0.1') return;
    // Reuse only app-issued Preview cookies when the ingress redirects login to its HTTPS host.
    const cookies = (await context.cookies()).filter(cookie => /^tracegrid_(?:preview|workspace)_session(?:_embedded)?$/.test(cookie.name));
    await context.addCookies(cookies.map(cookie => ({ ...cookie, domain:'127.0.0.1', secure:false, sameSite:'Lax', partitionKey:undefined })));
  }
  await useLocalPreviewSession();
  const page = await context.newPage(), errors = [], calls = [];
  page.on('pageerror', error => errors.push(error.message));
  async function checkDocumentBrand() {
    await page.waitForFunction(() => { const image = document.querySelector('[data-tracegrid-document-signature]'); return image && image.complete && image.naturalWidth > 0; });
    const result = await page.evaluate(() => {
      const signature = document.querySelector('[data-tracegrid-document-signature]');
      const header = signature.closest('header');
      const box = element => { const r = element.getBoundingClientRect(); return { left:r.left, right:r.right, top:r.top, bottom:r.bottom }; };
      return { signature:box(signature), divider:box(header.querySelector('[data-writing-header-meta]')), date:box(header.querySelector('[data-writing-header-date]')), title:box(header.querySelector('h1')), canvas:getComputedStyle(document.querySelector('[data-governed-report-preview]')).backgroundImage, header:getComputedStyle(header).backgroundImage, opacity:getComputedStyle(signature).opacity, source:signature.getAttribute('src') };
    });
    assert(result.canvas.includes('gradient') && result.header.includes('gradient'));
    assert.equal(result.source, '/tracegrid-logo-transparent.svg');
    assert.equal(Number(result.opacity), 0.4);
    assert(result.signature.bottom < result.divider.top, 'signature stays above the header divider');
    assert(Math.abs(result.signature.right-result.date.right) < 2, 'signature aligns with the right-hand date');
    assert(result.title.right < result.signature.left, 'title and logo never overlap');
  }
  let revisionReply, delayRevision = false;
  await page.route('**/analyst/intelligence-report', async route => {
    if (!route.request().headers()['next-action']) return route.continue();
    const body = route.request().postData() || '';
    let args = [];
    try { args = JSON.parse(body); } catch { /* FormData archive */ }
    const input = args[0];
    calls.push({ operation: input?.question ? 'chat' : input?.prompt ? 'improve' : 'archive', input });
    let result = { success: true, status: 'saved', id: 'browser-test-only' };
    if (input?.question) {
      if (input.question.includes('What is')) result = { success: true, content: 'An information cutoff identifies the latest evidence considered.' };
      else {
        result = { success: true, content: 'Your document is ready.', editableDocument: { ...input.activeDocument, updatedAt: new Date().toISOString(), report: { ...input.activeDocument.report, title: 'Information Environment Assessment', content: '# Key judgments\n\nA revised assessment based on the supplied material.\n\n## Evidence\n\nKnown limitations remain explicit.', picturesLocked: true } } };
        if (delayRevision) await new Promise(resolve => { revisionReply = resolve; });
      }
    } else if (input?.prompt) result = { success: true, improvedPrompt: 'Draft an evidence-based information environment assessment with dated sources.', improvements: ['Clarified the assessment scope.'] };
    await route.fulfill({ status: 200, contentType: 'text/x-component', body: `0:{"a":"$@1","f":[],"b":"development"}\n1:${JSON.stringify(result)}\n` });
  });
  try {
    await page.goto(origin + '/analyst/intelligence-report', { timeout: 60000 });
    if (new URL(page.url()).pathname === '/login') {
      await page.getByRole('button', { name: 'Developer bypass', exact: true }).click();
      await page.waitForURL(url => url.pathname !== '/login', { timeout: 90000, waitUntil: 'commit' });
      await useLocalPreviewSession();
      await context.storageState({ path: '/home/agent/workspace/outputs/writing-studio-session.json' });
      await page.goto(origin + '/analyst/intelligence-report', { timeout: 60000 });
    }
    const dialog = page.getByRole('dialog', { name: 'Intelligence Information Report', exact: true });
    await dialog.waitFor();
    await page.waitForFunction(() => { const image = document.querySelector('img[alt="TraceGrid logo"]'); return image && image.complete && image.naturalWidth > 0; });
    assert.equal(await page.getByLabel('Report content', { exact: true }).inputValue(), '');
    assert.equal(await page.getByRole('switch', { name: 'Include pictures', exact: true }).getAttribute('aria-checked'), 'false');
    await page.waitForFunction(() => Math.abs(document.querySelector('[data-governed-report-studio]').getBoundingClientRect().width - (innerWidth - 24)) < 0.1);
    assert.equal(await dialog.boundingBox().then(box => box.width), 1576);
    await checkDocumentBrand();
    await page.screenshot({ path: `${output}/dark-brand-empty.png`, animations: 'disabled' });
    await page.getByLabel('Title', { exact: true }).fill('Information Environment Assessment');
    await page.getByLabel('Executive subtitle', { exact: true }).fill('A dated, source-led analytical document.');
    const text = '# Key judgments\n\nManual analysis stays intact.\n\n## Evidence\n\n| Source | Count |\n| --- | --- |\n| Public reports | 12 |\n| Reviewed reports | 8 |\n\n## Limitations\n\nUnverified claims remain unverified.';
    await page.getByLabel('Report content', { exact: true }).fill(text);
    await page.getByLabel('Source links', { exact: true }).fill('https://archive.dni.gov/files/ODNI/documents/assessments/ATA-2026-Unclassified-Report.pdf');
    assert.equal(await page.getByRole('switch', { name: 'Include pictures', exact: true }).isEnabled(), true, 'typed seed text leaves the initial picture choice available');
    await page.getByRole('tab', { name: 'preview', exact: true }).first().click();
    await checkDocumentBrand();
    await page.screenshot({ path: `${output}/dark-brand-document.png`, animations: 'disabled' });
    await page.getByRole('tab', { name: 'split', exact: true }).first().click();
    await page.getByLabel('Primary color', { exact: true }).fill('#7136ad');
    await page.getByLabel('Accent color', { exact: true }).fill('#9d72e5');
    await page.getByLabel('Paper color', { exact: true }).fill('#fffdf9');
    await page.getByLabel('Text color', { exact: true }).fill('#252033');
    await page.getByRole('switch', { name: 'Include tables', exact: true }).click();
    assert.match(await page.locator('[data-writing-document]').innerText(), /Public reports/);
    await page.getByRole('switch', { name: 'Include tables', exact: true }).click();
    await page.getByRole('tab', { name: 'preview', exact: true }).first().click();
    await page.screenshot({ path: `${output}/desktop-preview.png`, animations: 'disabled' });
    await page.getByRole('tab', { name: 'split', exact: true }).first().click();
    await page.getByRole('button', { name: 'Save document', exact: true }).first().click();
    await page.getByText('Document saved to Assets.', { exact: true }).waitFor();
    const message = page.getByLabel('Message TraceGrid Assistant about this document');
    await message.fill('What is an information cutoff?');
    await page.getByRole('button', { name: 'Send document message' }).click();
    await page.getByRole('log', { name: 'Document conversation' }).getByText('An information cutoff identifies the latest evidence considered.', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Report content', { exact: true }).inputValue(), text, 'a conversational reply preserves the draft');
    delayRevision = true;
    await message.fill('Revise the key judgments.');
    await page.getByRole('button', { name: 'Send document message' }).click();
    while (!revisionReply) await page.waitForTimeout(50);
    await page.getByLabel('Report content', { exact: true }).fill(text + '\n\nA manual edit made during generation.');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await dialog.isVisible(), true, 'an active request cannot disappear through close');
    revisionReply();
    await page.getByText('Review suggested revision', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Keep my edits', exact: true }).click();
    assert.match(await page.getByLabel('Report content', { exact: true }).inputValue(), /manual edit made during generation/);
    delayRevision = false;
    await message.fill('Revise the key judgments again.');
    await page.getByRole('button', { name: 'Send document message' }).click();
    await page.waitForFunction(() => document.querySelector('#governed-report-content')?.value.includes('A revised assessment'));
    assert.equal(await page.getByRole('switch', { name: 'Include pictures', exact: true }).isDisabled(), true, 'the initial generation locks picture choice');
    // Reports export as PDF only: the self-contained HTML download is retired.
    assert.equal(await page.getByRole('button', { name: 'Export self-contained HTML', exact: true }).count(), 0);
    // Exports are protected PDFs the server issues: the browser sends the content and saves the file it gets back.
    let exportBody;
    await page.route('**/api/reports/pdf', async route => { exportBody = route.request().postDataJSON(); return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="report.pdf"', 'X-TraceGrid-Document': 'TG-TEST-0000-0002', 'X-TraceGrid-Signed': '0' }, body: '%PDF-1.7\n%%EOF\n' }); });
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download protected PDF', exact: true }).click();
    assert.match((await download).suggestedFilename(), /\.pdf$/);
    assert.equal(exportBody.kind, 'writing-studio');
    assert.match(exportBody.report.content, /A revised assessment/);
    assert.equal(await page.locator('[data-document-print-root]').count(), 0, 'no print document is built in the browser');
    assert.equal(await dialog.isVisible(), true, 'exporting keeps the editor open');
    await page.getByRole('button', { name: 'Focus on document' }).click();
    assert.equal(await page.getByLabel('Document assistant', { exact: true }).isVisible(), false);
    await page.getByRole('button', { name: 'Exit document focus' }).click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.match(await page.locator('body').innerText(), /Intelligence Information Report/);
    await page.getByRole('button', { name: 'Open document editor', exact: true }).last().click();
    await dialog.waitFor();
    assert.match(await page.getByLabel('Report content', { exact: true }).inputValue(), /A revised assessment/);
    await page.screenshot({ path: `${output}/desktop-editor.png`, animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'New document', exact: true }).click();
    await dialog.waitFor();
    assert.equal(await page.getByRole('tab', { name: 'edit', exact: true }).last().getAttribute('aria-selected'), 'true');
    assert.equal(await page.getByLabel('Report content', { exact: true }).inputValue(), '');
    assert.equal(await page.getByRole('switch', { name: 'Include pictures', exact: true }).isEnabled(), true);
    await page.screenshot({ path: `${output}/mobile-editor.png`, animations: 'disabled' });
    for (const name of ['preview','split','assistant','edit']) {
      await page.getByRole('tab', { name, exact: true }).last().click();
      assert.equal(await page.getByRole('tab', { name, exact: true }).last().getAttribute('aria-selected'), 'true');
      if (name === 'preview') {
        await checkDocumentBrand();
        await page.screenshot({ path: `${output}/dark-brand-mobile.png`, animations: 'disabled' });
      }
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await page.getByRole('tab', { name: 'preview', exact: true }).last().click();
    await checkDocumentBrand();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    assert.deepEqual(errors, []);
    const chatCalls = calls.filter(call => call.operation === 'chat');
    assert.equal(chatCalls.length, 3);
    assert.match(chatCalls[2].input.activeDocument.report.content, /manual edit made during generation/);
    fs.writeFileSync(`${output}/result.json`, JSON.stringify({ status: 'passed', calls: calls.map(call => call.operation), errors, paidProviders: 'mocked; no provider execution in browser regression' }, null, 2));
    console.log('PASS: exact editor dimensions, editing, appearance, reply preservation, revision conflicts, active-request close protection, picture locking, exports, reopening and mobile modes.');
  } catch (error) {
    await page.screenshot({ path: `${output}/failure.png`, animations: 'disabled' }).catch(() => undefined);
    throw error;
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
