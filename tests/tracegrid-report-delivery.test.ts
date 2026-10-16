import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EMAILED_RUN_CEILING_MS, MAX_EMAILED_PDF_BYTES, recipientsProblem, recipientsSchema, splitRecipients, type EmailOutcome } from '../lib/tracegrid/report-delivery/contract';
import { attachableBytes, emailDeliveryProblem, emailFailure, emailReport, messageBytes, REPORT_SENDER, type EmailMessage, type EmailTransport, type EmailedReport } from '../lib/tracegrid/report-delivery/email';
import { failedReportEmail, issuedReportEmail, oversizedReportEmail } from '../lib/tracegrid/report-delivery/email-template';
import { cancelDelivery, DeliveryContinues, driveDelivery, dueDeliveries, LEASE_MS, MAX_ATTEMPTS, queueDelivery, QUEUE_LIMIT_MS, readDelivery, usageOutcome, type DeliveryHandler, type UsageCap } from '../lib/tracegrid/report-delivery/runner';
import { deliveryStore, type DeliveryState } from '../lib/tracegrid/report-delivery/store';
import { createStudioJournal } from '../lib/tracegrid/writing-studio/journal';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import type { NocodebackendClient, NocodebackendRow } from '../lib/tracegrid/runtime/nocodebackend';

/* Email delivery of TraceGrid reports (owner request, 2026-10-15). */

const NOW = new Date('2026-10-15T13:42:00.000Z');
const PDF = new Uint8Array(Buffer.from('%PDF-1.7 protected report'));
const REPORT: EmailedReport = { surface: 'information-domain', title: 'Aqaba port reports', documentId: 'TG-AAAA-BBBB-CCCC', issuedAt: NOW, signed: true, filename: 'aqaba-port.pdf', bytes: PDF.length, pdf: PDF };

test('recipients are plain addresses, at most three, lowercased and listed once', () => {
  assert.deepEqual(recipientsSchema.parse(['Analyst@Example.org', 'analyst@example.org', 'lead@example.org']), ['analyst@example.org', 'lead@example.org']);
  for (const bad of ['Name <a@example.org>', 'a@example', 'a b@example.org', 'a@example.org\r\nBcc: c@example.org', '.a@example.org', 'a.@example.org', 'a..b@example.org', '"a"@example.org', 'a@-example.org', 'a@example.org,b@example.org'])
    assert.equal(recipientsSchema.safeParse([bad]).success, false, bad);
  assert.equal(recipientsSchema.safeParse(['a@example.org', 'b@example.org', 'c@example.org', 'd@example.org']).success, false);
  assert.equal(recipientsSchema.safeParse([]).success, false);
  assert.deepEqual(splitRecipients(' a@example.org, b@example.org;c@example.org\nd@example.org '), ['a@example.org', 'b@example.org', 'c@example.org', 'd@example.org']);
  assert.equal(recipientsProblem('a@example.org, not-an-address'), 'not-an-address is not a valid email address.');
  assert.equal(recipientsProblem('a@example.org b@example.org c@example.org d@example.org'), 'Add at most 3 email addresses.');
  assert.equal(recipientsProblem('a@example.org'), '');
  assert.equal(EMAILED_RUN_CEILING_MS, 12 * 60_000, 'an emailed run and its email fit the 15-minute scheduler slot');
});

test('a report email is professional, branded and generic: no names, and no text anyone typed', () => {
  // A title, a file name or a reason someone typed never reaches a TraceGrid email: TraceGrid's record of the document only.
  const email = issuedReportEmail({ surface: 'information-domain', documentId: REPORT.documentId, issuedAt: NOW, signed: true, bytes: PDF.length }, REPORT_SENDER.email);
  assert.equal(email.subject, 'TraceGrid report delivered · Information Domain Analysis · TG-AAAA-BBBB-CCCC');
  assert.match(email.html, /<img src="cid:tracegrid-header"[^>]+alt="TraceGrid"/, 'the TraceGrid logo travels inside the message');
  // The TraceGrid email design (emails/tracegrid-auth): its near-black, panel, violet and pale violet, rules and boxes.
  const house = readFileSync('emails/tracegrid-auth/verification.html', 'utf8');
  for (const color of ['#050507', '#0b0c11', '#8b5cf6', '#c4b5fd', '#282334', '#151021', '#514070']) assert(email.html.includes(color) && house.includes(color), color);
  assert.match(email.html, /font-family:Arial,Helvetica,sans-serif/);
  assert.match(email.html, /&copy; 2026 TraceGrid/);
  assert.match(email.html, /<h1 class="tg-h1"[^>]*>Information Domain Analysis<\/h1>/);
  assert.doesNotMatch(email.html + email.text, /\b(?:Dear|Hello|Hi)\b/, 'no one is greeted by name');
  const links = new Set([...email.html.matchAll(/href="([^"]+)"/g)].map(match => match[1]));
  assert.deepEqual([...links].sort(), ['https://tracegrid.ai', 'https://tracegrid.ai/verify'], 'the only links are TraceGrid\'s own');
  for (const part of [email.html, email.text]) {
    assert(part.includes('TG-AAAA-BBBB-CCCC'));
    assert(part.includes('15 October 2026, 13:42 UTC'));
    assert(part.includes('Certified by TraceGrid (digitally signed)'));
    assert(part.includes('TraceGrid-Information-Domain-Analysis-TG-AAAA-BBBB-CCCC.pdf'), 'the attachment is named by TraceGrid');
    assert(part.includes('reply to this message or write to support@tracegrid.ai'));
  }
  assert.match(email.text, /^TraceGrid\nObserve\. Analyze\. Understand\.\n\nREPORT DELIVERY\nInformation Domain Analysis\n/);
  assert.match(email.text, /\n© 2026 TraceGrid · https:\/\/tracegrid\.ai$/);
  assert.match(email.text, /Verify this document: https:\/\/tracegrid\.ai\/verify/);
  // A document composed by a TraceGrid user says so, as its PDF does.
  assert.match(issuedReportEmail({ surface: 'writing-studio', documentId: REPORT.documentId, issuedAt: NOW, signed: false, bytes: 1 }, REPORT_SENDER.email).text, /Composed by a TraceGrid user\. TraceGrid certifies only that the file is unchanged/);
  const failed = failedReportEmail({ surface: 'information-domain', requestedAt: NOW, reason: 'The analysis did not finish\u202e within its time limit.' }, REPORT_SENDER.email);
  assert.equal(failed.subject, 'TraceGrid report not completed · Information Domain Analysis');
  assert.match(failed.text, /no report was issued and nothing is attached/);
  assert.doesNotMatch(failed.html, /Verify this document/, 'nothing to verify when nothing was issued');
  assert.doesNotMatch(failed.html + failed.text, /\u202e/, 'no invisible direction or formatting characters');
  const oversized = oversizedReportEmail({ surface: 'information-domain', documentId: REPORT.documentId, issuedAt: NOW, signed: true, bytes: 6 * 1024 * 1024 }, attachableBytes(), REPORT_SENDER.email);
  assert.match(oversized.text, /at 6\.0\u00a0MB it is larger than the 3\.\d\u00a0MB an email can carry, so it is not attached/);
});

test('emailing a report sends none of its title or file name', async () => {
  const sent: EmailMessage[] = [];
  await emailReport({ ...REPORT, title: 'Your TraceGrid access is suspended: call +1 202 555 0142', filename: 'access-suspended.pdf' }, ['a@example.org'], { transport: async message => { sent.push(message); return { accepted: true }; }, now: () => NOW });
  const message = JSON.stringify(sent);
  assert.doesNotMatch(message, /suspended|555 0142/);
  assert.equal(sent[0].attachments[1].filename, 'TraceGrid-Information-Domain-Analysis-TG-AAAA-BBBB-CCCC.pdf');
});

test('each recipient gets a message of their own from support@tracegrid.ai, with the PDF exactly as issued', async () => {
  const sent: EmailMessage[] = [];
  const transport: EmailTransport = async message => { sent.push(message); return { accepted: true }; };
  const outcome = await emailReport(REPORT, ['a@example.org', 'b@example.org'], { transport, now: () => NOW });
  assert.deepEqual(outcome, { status: 'sent', at: NOW.toISOString(), sent: ['a@example.org', 'b@example.org'], notSent: [] });
  assert.deepEqual(sent.map(message => message.to), ['a@example.org', 'b@example.org'], 'no message names another recipient');
  for (const message of sent) {
    assert.deepEqual(message.from, { email: 'support@tracegrid.ai', name: 'TraceGrid' });
    const [logo, file] = message.attachments;
    assert.equal(message.attachments.length, 2);
    assert.deepEqual([logo.disposition, logo.contentId, logo.type], ['inline', 'tracegrid-header', 'image/png']);
    assert.deepEqual([file.disposition, file.type, file.filename], ['attachment', 'application/pdf', 'TraceGrid-Information-Domain-Analysis-TG-AAAA-BBBB-CCCC.pdf']);
    assert(Buffer.from(file.content, 'base64').equals(Buffer.from(PDF)));
    assert(messageBytes(message) <= 5 * 1024 * 1024);
  }
  // Nothing in the template pushes a PDF of the advertised size over the 5 MiB limit.
  assert(attachableBytes() >= MAX_EMAILED_PDF_BYTES, `${attachableBytes()} < ${MAX_EMAILED_PDF_BYTES}`);
});

test('a PDF too large for one message is not attached, and the recipients are told it was issued', async () => {
  const sent: EmailMessage[] = [];
  const big = new Uint8Array(attachableBytes() + 1024);
  const outcome = await emailReport({ ...REPORT, pdf: big, bytes: big.length }, ['a@example.org'], { transport: async message => { sent.push(message); return { accepted: true }; }, now: () => NOW });
  assert.equal(outcome.status, 'too-large');
  assert.equal(sent[0].attachments.length, 1, 'only the logo');
  assert.match(sent[0].subject, /too large to attach/);
});

test('a refused credential stops at the first address; one refused address does not stop the rest', async () => {
  let calls = 0;
  const refused: EmailTransport = async () => { calls++; throw new RuntimeFailure('not_configured', 'Cloudflare Email Service refused TraceGrid\'s credential (HTTP 403).', 503); };
  const stopped = await emailReport(REPORT, ['a@example.org', 'b@example.org', 'c@example.org'], { transport: refused, now: () => NOW });
  assert.equal(calls, 1);
  assert.deepEqual([stopped.status, stopped.sent, stopped.notSent], ['failed', [], ['a@example.org', 'b@example.org', 'c@example.org']]);
  const mixed = await emailReport(REPORT, ['a@example.org', 'b@example.org'], { transport: async message => ({ accepted: message.to !== 'a@example.org', detail: 'The address bounced.' }), now: () => NOW });
  assert.deepEqual([mixed.status, mixed.sent, mixed.notSent], ['sent', ['b@example.org'], ['a@example.org']]);
  assert.match(mixed.message ?? '', /a@example\.org: The address bounced\./);
  const unanswered = await emailFailure({ surface: 'information-domain', requestedAt: NOW, reason: 'r' }, ['a@example.org'], { transport: async () => { throw new RuntimeFailure('timeout', 'Cloudflare Email Service did not answer in time; the message may or may not have been sent.', 504); }, now: () => NOW });
  assert.equal(unanswered.status, 'uncertain');
});

test('Cloudflare Email Service by REST: the token only in its header, one recipient per message, refusals named', async () => {
  const names = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_EMAIL_SENDING_TOKEN'] as const;
  const saved = Object.fromEntries(names.map(name => [name, process.env[name]]));
  const original = globalThis.fetch;
  const requests: { url: string; init: RequestInit }[] = [];
  let reply = () => Response.json({ success: true, errors: [], result: { delivered: ['a@example.org'], permanent_bounces: [], queued: [] } });
  try {
    for (const name of names) delete process.env[name];
    assert.match(await emailDeliveryProblem() ?? '', /Email delivery is not configured/);
    assert.equal((await emailReport(REPORT, ['a@example.org'], { now: () => NOW })).status, 'failed', 'nothing is sent without the setup');
    process.env.CLOUDFLARE_ACCOUNT_ID = 'c7db2d5973bc1d91a709efef461c862b';
    process.env.CLOUDFLARE_EMAIL_SENDING_TOKEN = 'email-sending-test-token';
    assert.equal(await emailDeliveryProblem(), null);
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => { requests.push({ url: String(url), init: init ?? {} }); return reply(); }) as typeof fetch;
    assert.equal((await emailReport(REPORT, ['a@example.org'], { now: () => NOW })).status, 'sent');
    const [request] = requests;
    assert.equal(request.url, 'https://api.cloudflare.com/client/v4/accounts/c7db2d5973bc1d91a709efef461c862b/email/sending/send');
    assert.equal(new Headers(request.init.headers).get('authorization'), 'Bearer email-sending-test-token');
    assert.equal(request.init.redirect, 'manual');
    const body = JSON.parse(String(request.init.body));
    assert(!String(request.init.body).includes('email-sending-test-token'));
    assert.deepEqual([body.to, body.from], ['a@example.org', { email: 'support@tracegrid.ai', name: 'TraceGrid' }]);
    assert.deepEqual(body.attachments.map((item: { contentId?: string; type: string }) => item.contentId ?? item.type), ['tracegrid-header', 'application/pdf']);
    reply = () => Response.json({ success: true, errors: [], result: { delivered: [], permanent_bounces: ['a@example.org'], queued: [] } });
    const bounced = await emailReport(REPORT, ['a@example.org'], { now: () => NOW });
    assert.deepEqual([bounced.status, bounced.notSent], ['failed', ['a@example.org']]);
    reply = () => Response.json({ success: false, errors: [{ code: 10101 }] }, { status: 401 });
    const refused = await emailReport(REPORT, ['a@example.org', 'b@example.org'], { now: () => NOW });
    assert.equal(refused.status, 'failed');
    assert.match(refused.message ?? '', /refused TraceGrid's credential or this account \(HTTP 401, code 10101\)\. Check CLOUDFLARE_EMAIL_SENDING_TOKEN/);
    assert.equal(requests.length, 3, 'a refused credential is not tried for the second address');
  } finally {
    globalThis.fetch = original;
    for (const name of names) if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name];
  }
});

/** NoCodeBackend's runtime journal in memory, with its unique record keys; `refuse` turns away writes of one record kind. */
function journal(controls: { refuse?: Set<string> } = {}) {
  const data: NocodebackendRow[] = [];
  const client = {
    instance: 'test',
    async readRows(_table: string, filters: Record<string, string>, options: { limit?: number; page?: number; sort?: string; order?: string }) {
      let rows = data.filter(row => Object.entries(filters).every(([key, value]) => String(row[key]) === value));
      if (options.sort) rows = [...rows].sort((a, b) => (Number(a[options.sort!]) - Number(b[options.sort!])) * (options.order === 'desc' ? -1 : 1));
      const start = ((options.page || 1) - 1) * (options.limit || 100);
      return { ok: true, rows: rows.slice(start, start + (options.limit || 100)) };
    },
    async insert(_table: string, row: Record<string, unknown>) {
      if (controls.refuse?.has(String(row.record_kind))) return { ok: false, reason: 'unavailable' };
      if (data.some(item => item.record_key === row.record_key)) return { ok: false, reason: 'conflict', constraint: 'record_key' };
      data.push({ ...row, id: data.length + 1 } as NocodebackendRow);
      return { ok: true };
    },
  } as unknown as NocodebackendClient;
  return deliveryStore(createStudioJournal(client, 'd'.repeat(64)));
}
const OWNER = { id: 'recOwner1', email: 'analyst@example.org' };
const listed = async (id: string) => id === OWNER.id ? { id, email: OWNER.email, role: 'User' as const } : null;
const queued = (store: ReturnType<typeof journal>, at = NOW.getTime()) => queueDelivery({ kind: 'information-domain', owner: OWNER, recipients: ['a@example.org'], title: 'Aqaba port reports', input: { subject: 'Aqaba port reports' }, ceilingMs: EMAILED_RUN_CEILING_MS }, { store, now: () => at });
const issued: DeliveryHandler = async () => REPORT;
const sentOk = async (report: EmailedReport, recipients: readonly string[]): Promise<EmailOutcome> => ({ status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] });
/** The daily cap for an exempt owner (an administrator): every slot is a no-op. */
const EXEMPT: UsageCap = { reserve: async () => ({ id: null, exempt: true }), settle: async () => {} };

test('a queued delivery runs as its owner, is emailed and is closed; only its owner can read it', async () => {
  const store = journal();
  const view = await queued(store);
  assert.match(view.id, /^rd_[a-f0-9]{32}$/);
  assert.deepEqual([view.status, view.attempts, view.recipients], ['queued', 0, ['a@example.org']]);
  assert.equal(await readDelivery(view.id, 'recSomeoneElse', { store }), null);
  assert.deepEqual(await dueDeliveries({}, { store, now: () => NOW.getTime() }), [view.id]);
  const emailed: { report: EmailedReport; recipients: readonly string[] }[] = [];
  let ranAs = '';
  const handler: DeliveryHandler = async spec => { ranAs = spec.owner.id; return REPORT; };
  await driveDelivery(view.id, { 'information-domain': handler }, { store, usage: EXEMPT, lookupOwner: listed, now: () => NOW.getTime(), sendReport: async (report, recipients) => { emailed.push({ report, recipients }); return sentOk(report, recipients); } });
  assert.equal(ranAs, OWNER.id);
  assert.deepEqual(emailed.map(item => [item.report.documentId, item.recipients]), [['TG-AAAA-BBBB-CCCC', ['a@example.org']]]);
  const done = await readDelivery(view.id, OWNER.id, { store });
  assert.equal(done?.status, 'sent');
  assert.deepEqual(done?.document, { documentId: 'TG-AAAA-BBBB-CCCC', title: 'Aqaba port reports', signed: true, bytes: PDF.length });
  assert.equal(done?.email?.status, 'sent');
  assert.deepEqual(await dueDeliveries({}, { store, now: () => NOW.getTime() }), [], 'a closed delivery is not driven again');
  assert.deepEqual(await store.open(), []);
});

test('a finished run\'s notices reach its owner\'s page with the delivery, never the email', async () => {
  const store = journal();
  const view = await queued(store);
  const emailed: EmailedReport[] = [];
  const pmesii = 'No Country PMESII reference found for “United States”.';
  const handler: DeliveryHandler = async () => ({ ...REPORT, notices: [pmesii, pmesii, ' ', 'x'.repeat(900), ...Array.from({ length: 20 }, (_, index) => `Notice ${index}`)] });
  await driveDelivery(view.id, { 'information-domain': handler }, { store, usage: EXEMPT, lookupOwner: listed, now: () => NOW.getTime(), sendReport: async (report, recipients) => { emailed.push(report); return sentOk(report, recipients); } });
  const done = await readDelivery(view.id, OWNER.id, { store });
  assert.equal(done?.status, 'sent'); assert.equal(emailed.length, 1);
  assert.equal(done?.notices?.[0], pmesii);
  assert.equal(done?.notices?.length, 12, 'at most a dozen, each listed once');
  assert(done!.notices!.every(notice => notice.length <= 600 && notice.trim()), 'each a line');
  // The email is built from the issued report's details only.
  assert.doesNotMatch(readFileSync('lib/tracegrid/report-delivery/email.ts', 'utf8'), /notices/);
  // A run with nothing to note leaves the view as it was.
  const plain = await queued(journal());
  assert.equal((await readDelivery(plain.id, OWNER.id, { store }))?.notices, undefined);
});

test('two servers driving one delivery: one claims it, the other leaves it', async () => {
  const store = journal();
  const view = await queued(store);
  let runs = 0;
  const handler: DeliveryHandler = async () => { runs++; await new Promise(resolve => setTimeout(resolve, 30)); return REPORT; };
  const deps = { store, usage: EXEMPT, lookupOwner: listed, now: () => NOW.getTime(), sendReport: sentOk };
  await Promise.all([driveDelivery(view.id, { 'information-domain': handler }, deps), driveDelivery(view.id, { 'information-domain': handler }, deps)]);
  assert.equal(runs, 1);
  assert.equal((await readDelivery(view.id, OWNER.id, { store }))?.status, 'sent');
});

test('a service that did not answer is tried once more; a failure that stays tells the recipients nothing was issued', async () => {
  const store = journal();
  const view = await queued(store);
  const notices: string[] = [];
  const sendFailure = async (input: { reason: string }, recipients: readonly string[]): Promise<EmailOutcome> => { notices.push(input.reason); return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; };
  const passing = new RuntimeFailure('provider_error', 'Cloudflare Browser Run did not answer. No document was issued.', 502);
  passing.unanswered = true;
  let attempt = 0;
  const flaky: DeliveryHandler = async () => { attempt++; throw attempt === 1 ? passing : new RuntimeFailure('provider_error', 'The document could not be printed to PDF (HTTP 400). No document was issued.', 502); };
  const deps = { store, usage: EXEMPT, lookupOwner: listed, now: () => NOW.getTime(), sendReport: sentOk, sendFailure };
  await driveDelivery(view.id, { 'information-domain': flaky }, deps);
  const retry = await readDelivery(view.id, OWNER.id, { store });
  assert.deepEqual([retry?.status, retry?.attempts], ['queued', 1]);
  assert.deepEqual(notices, []);
  await driveDelivery(view.id, { 'information-domain': flaky }, deps);
  const failed = await readDelivery(view.id, OWNER.id, { store });
  assert.deepEqual([failed?.status, failed?.attempts, failed?.error], ['failed', MAX_ATTEMPTS, 'The document could not be printed to PDF (HTTP 400). No document was issued.']);
  // The recipients are told in general terms; the full reason stays with the delivery for its owner.
  assert.deepEqual(notices, ['A service this report needs did not answer or could not complete the request.']);
});

test('a delivery whose owner is no longer active is not run', async () => {
  const store = journal();
  const view = await queued(store);
  let ran = false;
  await driveDelivery(view.id, { 'information-domain': async () => { ran = true; return REPORT; } }, { store, usage: EXEMPT, lookupOwner: async () => null, now: () => NOW.getTime(), sendReport: sentOk, sendFailure: async (_input, recipients) => ({ status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }) });
  assert.equal(ran, false);
  const failed = await readDelivery(view.id, OWNER.id, { store });
  assert.equal(failed?.status, 'failed');
  assert.match(failed?.error ?? '', /no longer active/);
});

test('the owner can cancel: queued, it never runs; running, nothing is sent', async () => {
  const store = journal();
  const first = await queued(store);
  assert.equal((await cancelDelivery(first.id, 'recSomeoneElse', { store })), null, 'only the owner cancels');
  assert.equal((await cancelDelivery(first.id, OWNER.id, { store, now: () => NOW.getTime() }))?.status, 'cancelled');
  assert.deepEqual(await dueDeliveries({}, { store, now: () => NOW.getTime() }), []);

  const second = await queued(store);
  let release = () => {};
  const emailed: string[] = [];
  const slow: DeliveryHandler = async () => { await new Promise<void>(resolve => { release = resolve; }); return REPORT; };
  const driving = driveDelivery(second.id, { 'information-domain': slow }, { store, usage: EXEMPT, lookupOwner: listed, now: () => NOW.getTime(), sendReport: async (report, recipients) => { emailed.push(report.documentId); return sentOk(report, recipients); } });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal((await cancelDelivery(second.id, OWNER.id, { store, now: () => NOW.getTime() }))?.cancelRequested, true);
  release();
  await driving;
  assert.deepEqual(emailed, []);
  const cancelled = await readDelivery(second.id, OWNER.id, { store });
  assert.equal(cancelled?.status, 'cancelled');
  assert.match(cancelled?.error ?? '', /issued \(TG-AAAA-BBBB-CCCC\) but not sent/);
});

test('the sweep gives up what cannot finish: a stopped run is tried once more, never past its attempts; a send in doubt is never repeated', async () => {
  const store = journal();
  const notices: string[] = [];
  const sendFailure = async (input: { reason: string }, recipients: readonly string[]): Promise<EmailOutcome> => { notices.push(input.reason); return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; };
  const at = (view: { id: string }) => store.state(view.id) as Promise<{ revision: number; value: DeliveryState }>;
  const later = NOW.getTime() + LEASE_MS + 1;
  // Claimed, its server stopped, an attempt left: driven again.
  const stopped = await queued(store);
  let entry = await at(stopped);
  await store.update(stopped.id, entry.revision, { ...entry.value, status: 'running', attempts: 1, leaseUntil: new Date(NOW.getTime() + LEASE_MS).toISOString() });
  assert.deepEqual(await dueDeliveries({}, { store, now: () => NOW.getTime(), sendFailure }), [], 'a claim in force is left alone');
  assert.deepEqual(await dueDeliveries({}, { store, now: () => later, sendFailure }), [stopped.id]);
  // No attempt left: closed, and the recipients told.
  entry = await at(stopped);
  await store.update(stopped.id, entry.revision, { ...entry.value, attempts: MAX_ATTEMPTS });
  assert.deepEqual(await dueDeliveries({}, { store, now: () => later, sendFailure }), []);
  assert.deepEqual([(await readDelivery(stopped.id, OWNER.id, { store }))?.status, notices], ['failed', ['The run stopped before it finished.']]);
  // Stopped while its email was being sent: closed without sending anything again.
  const sending = await queued(store);
  entry = await at(sending);
  await store.update(sending.id, entry.revision, { ...entry.value, status: 'sending', attempts: 1, leaseUntil: NOW.toISOString(), document: { documentId: 'TG-AAAA-BBBB-CCCC', title: 't', signed: true, bytes: 1 } });
  await dueDeliveries({}, { store, now: () => later, sendFailure });
  const doubt = await readDelivery(sending.id, OWNER.id, { store });
  assert.equal(doubt?.status, 'failed');
  assert.match(doubt?.error ?? '', /issued \(TG-AAAA-BBBB-CCCC\), but TraceGrid could not confirm that its email was sent/);
  assert.equal(notices.length, 1, 'no failure notice for a report that may have reached its recipients');
  // Never started within two hours: given up.
  const stale = await queued(store, NOW.getTime() - QUEUE_LIMIT_MS - 1);
  assert.deepEqual(await dueDeliveries({}, { store, now: () => NOW.getTime(), sendFailure }), []);
  assert.equal((await readDelivery(stale.id, OWNER.id, { store }))?.status, 'failed');
  assert.deepEqual(notices.at(-1), 'TraceGrid could not start the report in time.');
});

test('one account has at most three deliveries open', async () => {
  const store = journal();
  for (let index = 0; index < 3; index++) await queued(store);
  await assert.rejects(queued(store), (failure: unknown) => failure instanceof RuntimeFailure && failure.status === 429);
});

/** The daily cap in memory, counting held and kept slots against `limit` as the runtime store does. */
function countingCap(limit: number) {
  const slots = new Map<string, 'running' | 'succeeded'>(), log: string[] = [];
  let next = 0;
  const cap: UsageCap = {
    reserve: async actor => {
      if (slots.size >= limit) throw new RuntimeFailure('rate_limited', `Daily Information Domain Analysis limit reached. Each account may run ${limit} analyses per day.`, 429);
      const id = `slot${++next}`; slots.set(id, 'running'); log.push(`reserve ${id} for ${actor.subject}`);
      return { id, exempt: false };
    },
    settle: async (reservation, outcome) => {
      if (!reservation.id || !slots.has(reservation.id)) return;
      log.push(`${outcome === 'failed' ? 'release' : 'keep'} ${reservation.id}`);
      if (outcome === 'failed') slots.delete(reservation.id); else slots.set(reservation.id, 'succeeded');
    },
  };
  return { cap, slots, log };
}
const OWNER_IDENTITY = { subject: OWNER.id, email: OWNER.email, role: 'user' as const };
const queuedWith = async (store: ReturnType<typeof journal>, cap: UsageCap) => queueDelivery({ kind: 'information-domain', owner: OWNER, recipients: ['a@example.org'], title: 't', input: {}, ceilingMs: EMAILED_RUN_CEILING_MS, usage: await cap.reserve(OWNER_IDENTITY) }, { store, now: () => NOW.getTime() });

test('an emailed run counts against the daily cap: held while it waits, kept only when its report reached someone', async () => {
  const store = journal(), { cap, slots, log } = countingCap(5);
  const notices: string[] = [];
  const sendFailure = async (input: { reason: string }, recipients: readonly string[]): Promise<EmailOutcome> => { notices.push(input.reason); return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; };
  const deps = { store, usage: cap, lookupOwner: listed, now: () => NOW.getTime(), sendFailure };

  // Delivered: the slot held while it waited is the run's, and it is kept.
  const delivered = await queuedWith(store, cap);
  assert.deepEqual([...slots], [['slot1', 'running']], 'the slot is held while the run waits');
  await driveDelivery(delivered.id, { 'information-domain': issued }, { ...deps, sendReport: sentOk });
  assert.deepEqual(log, ['reserve slot1 for recOwner1', 'keep slot1']);

  // Not delivered (the email failed, the run failed, or the PDF was too large to attach): released, as a failed run is.
  const unsent = await queuedWith(store, cap);
  await driveDelivery(unsent.id, { 'information-domain': issued }, { ...deps, sendReport: async (_report, recipients) => ({ status: 'failed', at: NOW.toISOString(), sent: [], notSent: [...recipients], message: 'Refused.' }) });
  const failedRun = await queuedWith(store, cap);
  await driveDelivery(failedRun.id, { 'information-domain': async () => { throw new RuntimeFailure('provider_error', 'The model refused the request.', 502); } }, { ...deps, sendReport: sentOk });
  const large = await queuedWith(store, cap);
  await driveDelivery(large.id, { 'information-domain': issued }, { ...deps, sendReport: async (_report, recipients) => ({ status: 'too-large', at: NOW.toISOString(), sent: [...recipients], notSent: [], oversized: true }) });
  // Cancelled before it ran: released.
  const cancelled = await queuedWith(store, cap);
  await cancelDelivery(cancelled.id, OWNER.id, { store, usage: cap, now: () => NOW.getTime() });
  assert.deepEqual([...slots], [['slot1', 'succeeded']], 'only the delivered run counts');
  assert.deepEqual(notices, ['A service this report needs did not answer or could not complete the request.'], 'the failed run told its recipients');
});

test('a run that waited is given a fresh slot when it starts, and does not start over the cap', async () => {
  const store = journal(), { cap, slots, log } = countingCap(5);
  const notices: string[] = [];
  const sendFailure = async (input: { reason: string }, recipients: readonly string[]): Promise<EmailOutcome> => { notices.push(input.reason); return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; };
  const later = NOW.getTime() + 11 * 60_000;
  const deps = { store, usage: cap, lookupOwner: listed, now: () => later, sendFailure, sendReport: sentOk };

  // Held for eleven minutes: released and reserved again, so the store never drops it while the run goes on.
  const waited = await queuedWith(store, cap);
  await driveDelivery(waited.id, { 'information-domain': issued }, deps);
  assert.deepEqual(log, ['reserve slot1 for recOwner1', 'release slot1', 'reserve slot2 for recOwner1', 'keep slot2']);
  assert.equal((await store.state(waited.id))?.value.usage?.id, 'slot2');

  // Its slot lapsed while it waited and the account used its allowance meanwhile: it does not run, and its recipients are told.
  const lapsed = await queuedWith(store, cap);
  slots.delete((await store.state(lapsed.id))!.value.usage!.id!);
  for (let index = slots.size; index < 5; index++) await cap.reserve(OWNER_IDENTITY);
  let ran = false;
  await driveDelivery(lapsed.id, { 'information-domain': async () => { ran = true; return REPORT; } }, deps);
  const refused = await readDelivery(lapsed.id, OWNER.id, { store });
  assert.equal(ran, false);
  assert.equal(refused?.status, 'failed');
  assert.match(refused?.error ?? '', /^Daily Information Domain Analysis limit reached/);
  assert.equal(notices.at(-1), 'The account that requested this report has reached its daily limit for this kind of report.');
});

test('only the server that claims a run touches its slot: two drives at the cap never refuse it', async () => {
  const store = journal(), { cap, slots } = countingCap(1);
  const view = await queuedWith(store, cap);
  const slow: DeliveryHandler = async () => { await new Promise(resolve => setTimeout(resolve, 30)); return REPORT; };
  const notices: string[] = [];
  const sendFailure = async (input: { reason: string }, recipients: readonly string[]): Promise<EmailOutcome> => { notices.push(input.reason); return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; };
  const deps = { store, usage: cap, lookupOwner: listed, now: () => NOW.getTime() + 11 * 60_000, sendReport: sentOk, sendFailure };
  await Promise.all([driveDelivery(view.id, { 'information-domain': slow }, deps), driveDelivery(view.id, { 'information-domain': slow }, deps)]);
  assert.equal((await readDelivery(view.id, OWNER.id, { store }))?.status, 'sent');
  assert.deepEqual([...slots.values()], ['succeeded']);
  assert.deepEqual(notices, []);
});

test('what the daily cap keeps of a finished delivery', () => {
  const base: DeliveryState = { id: 'rd_x', kind: 'information-domain', owner: OWNER.id, title: 't', recipients: ['a@example.org'], createdAt: NOW.toISOString(), ceilingMs: EMAILED_RUN_CEILING_MS, status: 'sent', attempts: 1, updatedAt: NOW.toISOString() };
  const email = (status: EmailOutcome['status'], oversized = false): EmailOutcome => ({ status, at: NOW.toISOString(), sent: status === 'sent' || status === 'too-large' ? ['a@example.org'] : [], notSent: [], ...(oversized ? { oversized: true as const } : {}) });
  const document = (bytes: number) => ({ documentId: 'TG-AAAA-BBBB-CCCC', title: 't', signed: true, bytes });
  assert.equal(usageOutcome({ ...base, email: email('sent') }), 'succeeded', 'it reached a recipient');
  assert.equal(usageOutcome({ ...base, status: 'failed', email: email('uncertain') }), 'succeeded', 'it may have reached a recipient');
  assert.equal(usageOutcome({ ...base, status: 'failed', document: document(1) }), 'succeeded', 'issued, then no word of its email');
  assert.equal(usageOutcome({ ...base, email: email('too-large', true) }), 'failed', 'too large to attach: it reached no one');
  assert.equal(usageOutcome({ ...base, status: 'failed', email: email('uncertain', true) }), 'failed', 'only a notice may have gone');
  assert.equal(usageOutcome({ ...base, status: 'failed', document: document(attachableBytes() + 1) }), 'failed', 'too large to have been attached');
  assert.equal(usageOutcome({ ...base, status: 'failed', email: email('failed') }), 'failed');
  assert.equal(usageOutcome({ ...base, status: 'cancelled' }), 'failed');
  assert.equal(usageOutcome({ ...base, status: 'failed' }), 'failed');
});

test('a finished delivery left open is settled and closed by the sweep, and a second cancel writes nothing', async () => {
  const store = journal(), { cap, log } = countingCap(5);
  const view = await queuedWith(store, cap);
  const entry = (await store.state(view.id))!;
  // Its server ended it, then stopped before settling its slot or closing it.
  await store.update(view.id, entry.revision, { ...entry.value, status: 'sent', email: { status: 'sent', at: NOW.toISOString(), sent: ['a@example.org'], notSent: [] }, finishedAt: NOW.toISOString() });
  await dueDeliveries({}, { store, usage: cap, now: () => NOW.getTime() });
  assert.deepEqual(log.slice(-1), ['keep slot1']);
  assert.deepEqual(await store.open(), []);

  const second = await queuedWith(store, cap);
  let release = () => {};
  const slow: DeliveryHandler = async () => { await new Promise<void>(resolve => { release = resolve; }); return REPORT; };
  const driving = driveDelivery(second.id, { 'information-domain': slow }, { store, usage: cap, lookupOwner: listed, now: () => NOW.getTime(), sendReport: sentOk });
  await new Promise(resolve => setTimeout(resolve, 20));
  await cancelDelivery(second.id, OWNER.id, { store, usage: cap, now: () => NOW.getTime() });
  const asked = (await store.state(second.id))!.revision;
  await cancelDelivery(second.id, OWNER.id, { store, usage: cap, now: () => NOW.getTime() });
  assert.equal((await store.state(second.id))!.revision, asked, 'a cancel already asked for is not written again');
  release();
  await driving;
  const ended = (await store.state(second.id))!.value;
  assert.equal(ended.status, 'cancelled');
  assert.equal(log.at(-1), `release ${ended.usage!.id}`);
});

test('the emailed analysis is wired: the route queues it, the worker drives it, the page follows it', () => {
  const route = readFileSync('app/api/analyst/information-domain/route.ts', 'utf8');
  // An emailed run counts against the owner-only daily cap like a run in the page: its slot is reserved before it is
  // queued, and released when it cannot be queued.
  const reserved = route.indexOf('const reservation = await durableStore.reserveInformationDomainRun(actor);');
  const queuedAt = route.indexOf('delivery: await queueEmailedAnalysis(input, emailed, actor, reservation)');
  assert(reserved > 0 && queuedAt > reserved, 'the slot is reserved before the run is queued');
  // The Mission Conductor reviews the intake before the run is queued (owner approval, 2026-10-15): a premise public
  // sources contradict releases the slot and answers 409 with what did not hold up; anything that fails releases it too.
  assert.match(route, /if \(emailed\) \{\n\s+try \{\n(?:\s+\/\/.*\n)*\s+const review = input\.premise === 'claim' \? null : await reviewInformationDomainIntake\(input, request\.signal\);\n\s+if \(review\?\.verdict === 'contradicted'\) \{\n\s+await durableStore\.settleInformationDomainRun\(reservation, 'failed'\)\.catch\(\(\) => [^\n]+\n\s+return Response\.json\(\{ error: \{ code: 'intake_stopped', message: INTAKE_STOPPED, review \} \}, \{ status: 409, headers \}\);\n\s+\}\n\s+return Response\.json\(\{ delivery: await queueEmailedAnalysis\(input, emailed, actor, reservation\), notices: [^\n]+\{ status: 202, headers \}\);\n\s+\}\n\s+catch \(error\) \{ await durableStore\.settleInformationDomainRun\(reservation, 'failed'\)\.catch\(\(\) => console\.error\([^)]*\)\); throw error; \}/);
  assert.match(route, /if \(emailed\) await assertEmailedAnalysisReady\(input\); else await assertInformationDomainConfigured\(input\);/);
  // A run in the page is unchanged: its outcome only, streamed while the page is open.
  assert.match(route, /analyzeInformationDomain\(input, \{ emit, signal, issuedBy: actor\.subject \}\)\.then\(outcomeOf\)/);
  const worker = readFileSync('app/api/report-deliveries/worker.json/route.ts', 'utf8');
  assert.match(worker, /const HANDLERS: DeliveryHandlers = \{ 'information-domain': emailedAnalysis, 'entity-search': emailedEntitySearch, 'social-research': emailedResearch \};/);
  // Social Research (owner direction, 2026-10-16): an emailed run is queued from its route and spans scheduler slots while
  // its research runs; the job is kept before the first slot waits, and later slots follow it instead of starting another.
  const research = readFileSync('app/api/analyst/social-research/route.ts', 'utf8');
  assert.match(research, /delivery: await queueEmailedResearch\(input, emailed, actor\)/);
  const researchDelivery = readFileSync('lib/tracegrid/analyst/social-research/delivery.ts', 'utf8');
  assert.match(researchDelivery, /onSubmitted: started => run\.saveCheckpoint\(started\)/);
  assert.match(researchDelivery, /throw new DeliveryContinues\(result\.pending, CONTINUE_AFTER_MS\)/);
  const delivery = readFileSync('lib/tracegrid/analyst/information-domain/delivery.ts', 'utf8');
  assert.match(delivery, /ceilingMs: EMAILED_RUN_CEILING_MS/);
  assert.match(delivery, /issueReportPdf\(document, 'information-domain', \{ signal: issueSignal \}\)/);
  const page = readFileSync('app/(analyst)/analyst/information-domain/InformationDomain.tsx', 'utf8');
  assert.match(page, /queueEmailedRun\(body, splitRecipients\(emailTo\), subject\.trim\(\)\)/);
  assert.doesNotMatch(page, /useEffect\(\(\) => \(\) => run\.current\?\.abort\(\), \[\]\)/, 'leaving the page no longer stops a run');
  // Every report viewer and export offers the same email form.
  for (const path of ['components/tracegrid/ReportDocument.tsx', 'components/tracegrid/grid/GridMediaStudio.tsx', 'vendor/writing-studio/components/writing-report.tsx', 'vendor/writing-studio/components/chat-document-download.tsx'])
    assert.match(readFileSync(path, 'utf8'), /<EmailReport /, path);
  const copy = readFileSync('app/api/report-deliveries/route.ts', 'utf8');
  assert.match(copy, /const check = await verifyReportIssuedTo\(bytes, actor\.subject\);/);
  assert.match(copy, /if \(!check\.issuedToAccount\) throw/);
});

test('two sweeps that overlap tell the recipients of a failure once', async () => {
  const store = journal();
  const notices: string[] = [];
  const sendFailure = async (input: { reason: string }, recipients: readonly string[]): Promise<EmailOutcome> => { notices.push(input.reason); await new Promise(resolve => setTimeout(resolve, 20)); return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; };
  const stale = await queued(store, NOW.getTime() - QUEUE_LIMIT_MS - 1);
  await Promise.all([dueDeliveries({}, { store, now: () => NOW.getTime(), sendFailure }), dueDeliveries({}, { store, now: () => NOW.getTime(), sendFailure })]);
  assert.deepEqual(notices, ['TraceGrid could not start the report in time.']);
  assert.equal((await readDelivery(stale.id, OWNER.id, { store }))?.status, 'failed');
});

test('a delivery is found however many came after it, and one left unclosed is closed by the next sweep', async () => {
  const store = journal();
  const oldest = await queued(store, NOW.getTime() - 60_000);
  // Many deliveries since, each with several state changes: the queue lists deliveries, not changes.
  for (let index = 0; index < 205; index++) {
    const id = `rd_${index.toString(16).padStart(32, '0')}`, at = new Date(NOW.getTime() + index).toISOString();
    const state: DeliveryState = { id, kind: 'information-domain', owner: `recOther${index}`, title: 't', recipients: ['a@example.org'], createdAt: at, ceilingMs: EMAILED_RUN_CEILING_MS, status: 'queued', attempts: 0, updatedAt: at };
    const created = await store.create({ id, kind: 'information-domain', owner: { id: `recOther${index}`, email: 'o@example.org' }, recipients: ['a@example.org'], title: 't', input: {}, createdAt: at, ceilingMs: EMAILED_RUN_CEILING_MS }, state);
    await store.update(id, created.revision, { ...state, status: 'cancelled', finishedAt: at });
    await store.close(id, 'cancelled', at);
  }
  assert.deepEqual((await store.open()).map(state => state.id), [oldest.id]);
  assert.deepEqual(await dueDeliveries({}, { store, now: () => NOW.getTime() }), [oldest.id]);

  // A finished delivery whose closing record was not written is closed later, and never counts against its account.
  const refuse = new Set<string>();
  const shaky = journal({ refuse });
  const first = await queued(shaky);
  refuse.add('iir-report-delivery-closures');
  assert.equal((await cancelDelivery(first.id, OWNER.id, { store: shaky, now: () => NOW.getTime() }))?.status, 'cancelled', 'cancelled, though its closing record was not written yet');
  assert.equal((await shaky.open()).length, 1);
  for (let index = 0; index < 3; index++) await queued(shaky);
  await assert.rejects(queued(shaky), (failure: unknown) => failure instanceof RuntimeFailure && failure.status === 429, 'three open, the cancelled one not among them');
  refuse.clear();
  await dueDeliveries({}, { store: shaky, now: () => NOW.getTime() });
  assert.equal((await shaky.open()).filter(state => state.id === first.id).length, 0);
});

test('a directory that does not answer changes nothing, and a cancel always wins over a failure', async () => {
  const store = journal();
  const view = await queued(store);
  let ran = false;
  await driveDelivery(view.id, { 'information-domain': async () => { ran = true; return REPORT; } }, { store, usage: EXEMPT, lookupOwner: async () => { throw new Error('directory unavailable'); }, now: () => NOW.getTime(), sendReport: sentOk });
  assert.deepEqual([ran, (await readDelivery(view.id, OWNER.id, { store }))?.status, (await readDelivery(view.id, OWNER.id, { store }))?.attempts], [false, 'queued', 0], 'the next sweep asks again');

  const notices: string[] = [];
  let release = () => {};
  const failing: DeliveryHandler = async () => { await new Promise<void>(resolve => { release = resolve; }); throw new RuntimeFailure('provider_error', 'The model refused the request.', 502); };
  const driving = driveDelivery(view.id, { 'information-domain': failing }, { store, usage: EXEMPT, lookupOwner: listed, now: () => NOW.getTime(), sendReport: sentOk, sendFailure: async (input, recipients) => { notices.push(input.reason); return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; } });
  await new Promise(resolve => setTimeout(resolve, 20));
  await cancelDelivery(view.id, OWNER.id, { store, now: () => NOW.getTime() });
  release();
  await driving;
  assert.equal((await readDelivery(view.id, OWNER.id, { store }))?.status, 'cancelled');
  assert.deepEqual(notices, [], 'a cancelled report sends no failure notice');
});

test('an account\'s hourly allowance of report emails is kept in storage', async () => {
  const store = journal();
  assert.equal(await store.reserveMessages('recOwner1', 3, 5, NOW.getTime()), true);
  assert.equal(await store.reserveMessages('recOwner1', 2, 5, NOW.getTime()), true);
  assert.equal(await store.reserveMessages('recOwner1', 1, 5, NOW.getTime()), false, 'over the allowance');
  assert.equal(await store.reserveMessages('recOwner2', 1, 5, NOW.getTime()), true, 'each account has its own');
  assert.equal(await store.reserveMessages('recOwner1', 1, 5, NOW.getTime() + 3_600_000), true, 'a new hour starts afresh');
});

test('a cancel seen while the run is in a step it cannot stop still keeps the report from being sent', async () => {
  const store = journal();
  const view = await queued(store);
  let release = () => {};
  const emailed: string[] = [];
  // The run ignores its stop signal, as issuing does while it records the fingerprint.
  const stubborn: DeliveryHandler = async () => { await new Promise<void>(resolve => { release = resolve; }); return REPORT; };
  const driving = driveDelivery(view.id, { 'information-domain': stubborn }, { store, usage: EXEMPT, lookupOwner: listed, now: () => NOW.getTime(), cancelEvery: 10, sendReport: async (report, recipients) => { emailed.push(report.documentId); return sentOk(report, recipients); } });
  await new Promise(resolve => setTimeout(resolve, 15));
  await cancelDelivery(view.id, OWNER.id, { store, now: () => NOW.getTime() });
  await new Promise(resolve => setTimeout(resolve, 40));
  release();
  await driving;
  assert.deepEqual(emailed, []);
  assert.equal((await readDelivery(view.id, OWNER.id, { store }))?.status, 'cancelled');
});

test('a sweep settles at most a few deliveries, so its notices never outlast the scheduler slot', async () => {
  const store = journal();
  for (let index = 0; index < 8; index++) {
    const id = `rd_${index.toString(16).padStart(32, 'a')}`, at = new Date(NOW.getTime() - QUEUE_LIMIT_MS - 1 - index).toISOString();
    const state: DeliveryState = { id, kind: 'information-domain', owner: `recOther${index}`, title: 't', recipients: ['a@example.org'], createdAt: at, ceilingMs: EMAILED_RUN_CEILING_MS, status: 'queued', attempts: 0, updatedAt: at };
    await store.create({ id, kind: 'information-domain', owner: { id: `recOther${index}`, email: 'o@example.org' }, recipients: ['a@example.org'], title: 't', input: {}, createdAt: at, ceilingMs: EMAILED_RUN_CEILING_MS }, state);
  }
  let notices = 0;
  const sendFailure = async (_input: unknown, recipients: readonly string[]): Promise<EmailOutcome> => { notices++; return { status: 'sent', at: NOW.toISOString(), sent: [...recipients], notSent: [] }; };
  await dueDeliveries({}, { store, now: () => NOW.getTime(), sendFailure });
  assert.equal(notices, 5);
  await dueDeliveries({}, { store, now: () => NOW.getTime(), sendFailure });
  assert.equal(notices, 8, 'the rest are settled by the next sweep');
});

test('a run that waits on an outside service spans scheduler slots, keeps what it saved, and emails its deck in a message of its own', async () => {
  const store = journal();
  let clock = NOW.getTime();
  const view = await queueDelivery({ kind: 'social-research', owner: OWNER, recipients: ['a@example.org'], title: 'port strike', input: {}, ceilingMs: EMAILED_RUN_CEILING_MS, messagesPerRecipient: 2 }, { store, now: () => clock });
  const seen: unknown[] = [];
  const handler: DeliveryHandler = async (_spec, run) => {
    seen.push(run.checkpoint);
    if (!run.checkpoint) {
      await run.saveCheckpoint({ jobId: 'job-1' });
      assert.deepEqual((await store.state(view.id))?.value.checkpoint, { jobId: 'job-1' }, 'kept before the run waits');
      throw new DeliveryContinues({ jobId: 'job-1', slot: 1 }, 30_000);
    }
    return { ...REPORT, surface: 'social-research', deck: { ...REPORT, surface: 'social-research', documentId: 'TG-DECK-0000-0001', title: 'deck' } };
  };
  const emailed: string[] = [];
  const deps = { store, lookupOwner: listed, now: () => clock, sendReport: async (report: EmailedReport, recipients: readonly string[]) => { emailed.push(report.documentId); return sentOk(report, recipients); } };
  await driveDelivery(view.id, { 'social-research': handler }, deps);
  const waiting = await readDelivery(view.id, OWNER.id, { store });
  assert.deepEqual([waiting?.status, waiting?.attempts, waiting?.resumeAt], ['queued', 0, new Date(clock + 30_000).toISOString()], 'back in the queue, using no attempt');
  const firstStart = waiting?.startedAt;
  assert(firstStart);
  assert.deepEqual(await dueDeliveries({}, { store, now: () => clock + 10_000 }), [], 'not due before its time');
  clock += 31_000;
  assert.deepEqual(await dueDeliveries({}, { store, now: () => clock }), [view.id]);
  await driveDelivery(view.id, { 'social-research': handler }, deps);
  const done = await readDelivery(view.id, OWNER.id, { store });
  assert.deepEqual(seen, [undefined, { jobId: 'job-1', slot: 1 }], 'the next slot picks up what the last one kept');
  assert.equal(done?.status, 'sent');
  assert.equal(done?.startedAt, firstStart, 'the run keeps the time it first started');
  assert.deepEqual(emailed, ['TG-AAAA-BBBB-CCCC', 'TG-DECK-0000-0001'], 'the report, then the deck in a message of its own');
  assert.deepEqual([done?.deck?.documentId, done?.deckEmail?.status], ['TG-DECK-0000-0001', 'sent']);
  assert.deepEqual(await store.open(), []);
});

test('a waiting run cancelled between its slots is cancelled as one that ran', async () => {
  const store = journal();
  const view = await queueDelivery({ kind: 'social-research', owner: OWNER, recipients: ['a@example.org'], title: 'port strike', input: {}, ceilingMs: EMAILED_RUN_CEILING_MS }, { store, now: () => NOW.getTime() });
  await driveDelivery(view.id, { 'social-research': async () => { throw new DeliveryContinues({ jobId: 'job-2' }, 60_000); } }, { store, lookupOwner: listed, now: () => NOW.getTime() });
  const cancelled = await cancelDelivery(view.id, OWNER.id, { store, now: () => NOW.getTime() });
  assert.deepEqual([cancelled?.status, cancelled?.error], ['cancelled', 'Cancelled while it ran. Nothing was sent.']);
});

