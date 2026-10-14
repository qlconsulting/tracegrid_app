// Exercises the Analyst Workspace tools in an isolated browser session. Set ANALYST_LIVE_AI=1 to send one real IIR chat turn.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const origin = process.env.PREVIEW_URL || 'http://127.0.0.1:3000';
const outputs = process.env.ANALYST_OUTPUT_DIR || '/tmp/analyst-workspace';
const live = process.env.ANALYST_LIVE_AI === '1';

(async () => {
  fs.mkdirSync(outputs, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium' });
  const errors = [], missionRequests = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/login?from=%2Fanalyst%2Fsentiment');
    await page.getByRole('button', { name: 'Developer bypass', exact: true }).click();
    await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 60000 });
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (/^\/api\/(missions|runtime|workspace|intelligence|conductor|agent-configuration)(\/|$)/.test(path)) missionRequests.push(path);
      return route.continue();
    });
    const open = async (path, label, heading) => {
      await page.goto(origin + path);
      await page.getByRole('heading', { name: heading, level: 1 }).waitFor();
      assert.doesNotMatch(await page.locator('main header').innerText(), /\b(?:CIA|Google)\b/i, 'analyst feature copy uses TraceGrid branding');
      const group = page.getByRole('navigation', { name: 'TraceGrid' }).getByRole('group', { name: 'Analyst Workspace' });
      assert.equal(await group.getByRole('link', { name: label, exact: true }).getAttribute('aria-current'), 'page', `${label} is current`);
    };

    await open('/analyst/sentiment', 'Sentiment Analysis', 'Sentiment Analysis');
    await page.getByLabel('Text to measure').fill('The relief convoy arrived safely and residents were grateful. The shelling destroyed the hospital and terrified families.');
    await page.getByRole('button', { name: 'Measure sentiment' }).click();
    await page.getByRole('heading', { name: 'By sentence' }).waitFor();
    assert.equal(await page.getByRole('region', { name: 'Sentiment results' }).locator('ol > li').count(), 2);
    await page.getByRole('region', { name: 'GRIDICON measurement' }).waitFor();
    await page.screenshot({ path: `${outputs}/analyst-sentiment.png`, fullPage: true });
    console.log('PASS sentiment: VADER overall and per sentence, GRIDICON badge');

    await open('/analyst/fact-checker', 'Fact Checker', 'Fact Checker');
    await page.getByLabel('Claim or topic').fill('The bridge closed in 2024');
    await page.getByRole('button', { name: 'Search fact checks' }).click();
    const notice = page.getByRole('alert').filter({ hasText: /fact-check/i });
    const realResult = page.getByRole('region', { name: 'Fact-check results' });
    await Promise.race([notice.waitFor(), realResult.waitFor()]);
    if (await notice.isVisible()) {
      const text = await notice.innerText();
      assert.match(text, /not configured|did not answer|busy|rejected|could not/i);
      console.log('INFO fact checker live service:', text);
    } else console.log('INFO fact checker live service returned results');
    await page.route('**/api/analyst/fact-checker', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ source: 'google-fact-check', notice: 'Ratings come from the publishers listed. TraceGrid shows them as published and does not verify them.', claims: [{ text: 'The bridge closed in 2024.', claimant: 'Social media post', claimDate: '2024-05-01T00:00:00Z', reviews: [{ publisher: 'Example Checks', site: 'checks.example', url: 'https://checks.example/bridge', title: 'No, the bridge did not close', rating: 'False', reviewDate: '2024-05-03T00:00:00Z', languageCode: 'en' }] }] }) }));
    await page.getByRole('button', { name: 'Search fact checks' }).click();
    await page.getByRole('link', { name: /No, the bridge did not close/ }).waitFor();
    assert.equal(await page.getByRole('link', { name: /No, the bridge did not close/ }).getAttribute('rel'), 'noopener noreferrer');
    await page.screenshot({ path: `${outputs}/analyst-fact-checker.png`, fullPage: true });
    await page.unroute('**/api/analyst/fact-checker');
    console.log('PASS fact checker: service state shown, reviewed claims rendered with publisher ratings');

    await open('/analyst/intelligence-report', 'Intelligence Information Report', 'Intelligence Information Report');
    if (!live) await page.route('**/api/analyst/intelligence-report', async route => {
      const body = route.request().postDataJSON();
      assert.deepEqual(body.messages.map(message => message.role), ['user']);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'I filled the subject, country, date of information, source and two paragraphs.', updates: { subject: 'Temporary closure of Aqaba container terminal', country: 'Jordan', dateOfInformation: '2026-09-29', source: 'A public statement by the port operator.', summary: 'The port operator reported a two-day closure for crane repairs.', text: ['The operator stated that the container terminal closed on 29 September for crane repairs.', 'The operator expects operations to resume on 1 October.'] }, questions: ['What are the source reliability and information credibility grades?'] }) });
    });
    await page.getByLabel('Message the report assistant').fill('Draft an IIR: the port operator in Aqaba, Jordan announced on 29 September 2026 that the container terminal closed for two days for crane repairs and should reopen on 1 October. Source: the operator\'s public statement.');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.getByText(/Filled: /).waitFor({ timeout: 90000 });
    const subject = page.getByRole('region', { name: 'Report draft' }).getByLabel(/^Subject/);
    assert((await subject.inputValue()).length > 0, 'the assistant filled the subject');
    if (!live) assert.equal(await subject.inputValue(), 'Temporary closure of Aqaba container terminal');
    await page.getByRole('button', { name: 'Report preview' }).click();
    const preview = await page.getByLabel('Report preview').innerText();
    assert.match(preview, /^UNCLASSIFIED/);
    assert.match(preview, /THIS IS UNEVALUATED INFORMATION/);
    assert.match(preview, /TEXT:\n1\. /);
    await page.screenshot({ path: `${outputs}/analyst-intelligence-report.png`, fullPage: true });
    if (!live) await page.unroute('**/api/analyst/intelligence-report');
    console.log(`PASS IIR: chat filled the TraceGrid report fields (${live ? 'live app-credit AI' : 'controlled reply'}) and the unclassified preview`);

    const fixtures = [
      { path: '/analyst/translator', label: 'Translator', fill: async () => page.getByLabel('Source text').fill('  El puerto reabrirá el 1 de octubre.\n'), button: 'Translate', region: 'Translation', result: { original: '  El puerto reabrirá el 1 de octubre.\n', translatedText: '  The port will reopen on October 1.\n', sourceLanguage: 'auto', detectedSourceLanguage: 'es', targetLanguage: 'en', provider: 'google-translate' } },
      { path: '/analyst/social-research', label: 'Social Research', fill: async () => page.getByLabel('Topic, account or keyword').fill('Aqaba port closure'), button: 'Search posts', region: 'Social posts', result: { posts: [{ platform: 'reddit', author: 'Public reporter', url: 'https://www.reddit.com/r/news/comments/verified/port', publishedAt: new Date().toISOString(), text: 'A public post about the port.', metrics: { likes: 10 } }], unavailablePlatforms: ['x'], notice: 'One page per supported platform; coverage is not exhaustive.' } },
      { path: '/analyst/information-domain', label: 'Information Domain Analysis', fill: async () => { await page.getByLabel('Subject', { exact: true }).fill('Ukraine media environment'); await page.getByLabel('Country', { exact: true }).fill('Ukraine'); await page.getByLabel('Purpose and desired output').fill('Assess the media environment for partner engagement.'); await page.getByLabel('Languages').fill('Ukrainian, English'); }, button: 'Analyze', region: 'Information domain analysis', result: { subject: 'Ukraine media environment', bottomLine: [{ judgment: 'Sources report a public communications update.', confidence: 'low', rationale: 'One headline.', support: 'reporting', sourceUrls: ['https://news.example.org/article'] }], soWhat: 'Coverage is limited.', subEnvironments: [], narratives: [{ title: 'Communications', sponsor: 'Publisher', claim: 'Reported by the publisher.', themes: [], vehicles: [], targetAudiences: [], support: 'reporting', sourceUrls: ['https://news.example.org/article'] }], actors: [], channels: { reception: [{ factor: 'Trust in national media', effect: 'Expert context.', support: 'expert-context', sourceUrls: [] }], control: [], outlets: [], measures: [] }, audiences: [], indicators: [], recommendations: [], gaps: [], limitations: ['Full articles and sentiment were not assessed.'], sources: [{ id: 'S1', title: 'Public communications report', url: 'https://news.example.org/article', publisher: 'Public News', publishedAt: new Date().toISOString(), conduit: 'news-index', provider: 'google-news', edition: 'English' }], coverage: { editions: ['English', 'Ukrainian'], failedEditions: [], unsupportedLanguages: [], conduits: ['browser-collector', 'news-index'], calls: [{ conduit: 'browser-collector', provider: 'notte', operation: '/search', outcome: 'not-configured', returned: 0, kept: 0 }], notes: [] }, analysisModel: 'credit', agent: { scope: { level: 'country', focus: 'Ukraine', within: [], label: 'Country expert: Ukraine' }, generator: 'axiom-forge', model: 'credit', system: '[AGENT SYSTEM ARCHITECTURE]', doctrine: '[AGENT BEHAVIORAL DOCTRINE]', spec: '[AGENT SPECIFICATION SUMMARY]', notice: "Axiom Forge built this run's analyst. Country expert: Ukraine.", generatedAt: new Date().toISOString() }, pmesii: { countries: ['Ukraine'], cells: [{ country: 'Ukraine', variable: 'Information', factor: 'People', guideline: 'Journalists', assessment: '', status: 'unassessed', asOf: '', reviewed: '2026-10-01' }], notice: '36 cells loaded; saved assessments are context, not evidence.', readAt: new Date().toISOString() }, collectedAt: new Date().toISOString() } },
    ];
    for (const fixture of fixtures) {
      await open(fixture.path, fixture.label, fixture.label);
      assert(!await page.getByText(/This workspace is a template/).count());
      await page.route(`**/api${fixture.path}`, async route => {
        const input = route.request().postDataJSON();
        if (fixture.label === 'Translator') assert.equal(input.text, fixture.result.original);
        if (fixture.label === 'Information Domain Analysis') { assert.equal(input.country, 'Ukraine'); assert.deepEqual(input.languages, ['Ukrainian', 'English']); assert.equal(input.actors.mode, 'discover'); }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixture.result) });
      });
      await fixture.fill(); await page.getByRole('button', { name: fixture.button, exact: true }).click();
      await page.getByRole('region', { name: fixture.region, exact: true }).waitFor();
      if (fixture.label === 'Translator') assert.match(await page.getByRole('region', { name: 'Translation', exact: true }).innerText(), /Original · es/i);
      if (fixture.label === 'Social Research') await page.getByText('Not searched: X.').waitFor();
      if (fixture.label === 'Information Domain Analysis') { await page.getByText('Country expert: Ukraine · Built by Axiom Forge').waitFor(); await page.getByText('Expert context', { exact: true }).waitFor(); await page.getByText('[S1]').first().waitFor(); await page.getByText('Collector calls (1)').waitFor(); await page.getByText('Review country cells and source dates').click(); await page.getByText('No assessment recorded.').waitFor(); }
      await page.screenshot({ path: `${outputs}/analyst-${fixture.path.split('/').pop()}.png`, fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      assert(await page.locator('main').evaluate(element => element.scrollWidth <= element.clientWidth + 1));
      await page.screenshot({ path: `${outputs}/analyst-${fixture.path.split('/').pop()}-mobile.png`, fullPage: true });
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.unroute(`**/api${fixture.path}`);
      await page.route(`**/api${fixture.path}`, route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'The service is unavailable. Try again shortly.' } }) }));
      await page.getByRole('button', { name: fixture.button, exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'The service is unavailable' }).waitFor();
      assert.equal(await page.getByRole('region', { name: fixture.region, exact: true }).count(), 0, 'old results are cleared on failure');
      await page.unroute(`**/api${fixture.path}`);
    }
    console.log('PASS live tool interfaces: results, citations, country PMESII context, error states, preserved source text, desktop and mobile');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + '/analyst/intelligence-report');
    await page.getByRole('heading', { name: 'Intelligence Information Report', level: 1 }).waitFor();
    assert(await page.locator('main').evaluate(element => element.scrollWidth <= element.clientWidth + 1));
    assert.deepEqual(errors, []);
    assert.deepEqual(missionRequests, []);
    console.log('PASS mobile layout, no mission requests, no browser errors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
