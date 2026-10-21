import assert from 'node:assert/strict';
import { constants, createCipheriv, createDecipheriv, createHash, createHmac, createPrivateKey, privateEncrypt, verify, X509Certificate } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { loadReportSigner, PdfProtectionError, protectPdf, REPORT_PERMISSIONS, type ReportSigner } from '../lib/tracegrid/pdf-protection';
import { configuredReportSigner, configuredTimestamp, documentIdFor, FINGERPRINT_TABLE, issuedStructure, issueReportPdf, MAX_PRINT_BYTES, pageNote, runningFooter, pdfBase64, pdfHeaders, printable, readCapped, renderWithBrowserRun, reportIssuingProblem, verifyReportIssuedTo, verifyReportPdf, type ReportDocumentInput } from '../lib/tracegrid/report-pdf';
import { POST as verifyPost } from '../app/api/reports/verify/route';
import { COMPOSE_SURFACE, composedDocument, composeSchema } from '../lib/tracegrid/report-compose';
import { RuntimeFailure } from '../lib/tracegrid/runtime/contracts';
import { createReportSigningCertificate } from '../scripts/create-report-signing-certificate.mjs';

/*
 * TraceGrid protected PDFs (TraceGrid Report Standard, owner approval 2026-10-14). Every document is printed on the
 * server, encrypted with AES-256 and the report permissions, certified when the signing certificate is configured, and
 * fingerprinted before release. These tests open the output the way a PDF reader does, with Node's own crypto.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-10-14T12:34:56Z');
/** A signal that ends after `ms`, on a timer that keeps the test alive (AbortSignal.timeout's does not). */
const stopAfter = (ms: number) => { const controller = new AbortController(); setTimeout(() => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms); return controller.signal; };
const latin1 = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString('latin1');
const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));

/** A single-revision PDF with a classic cross-reference table, the form Chromium prints. The last object is the Info dictionary. */
function samplePdf(objects: readonly string[], trailer = '') {
  let body = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => { offsets.push(body.length); body += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<</Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R${trailer}>>\nstartxref\n${xref}\n%%EOF\n`;
  return bytes(body);
}
const CONTENT = 'BT /F1 18 Tf 72 720 Td (Confidential layout) Tj ET';
const sample = (catalog = '') => samplePdf([
  `<</Type /Catalog /Pages 2 0 R${catalog}>>`,
  '<</Type /Pages /Kids [3 0 R] /Count 1>>',
  '<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <</Font <</F1 5 0 R>>>> /Contents 4 0 R /Annots [<</Type /Annot /Subtype /Link /Rect [72 700 200 730] /A <</S /URI /URI (https://example.com/a)>>>>]>>',
  `<</Length ${CONTENT.length}>>\nstream\n${CONTENT}\nendstream`,
  '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
  '<</Producer (Skia/PDF) /Title (Original)>>',
]);
const chromiumPrint = () => new Uint8Array(readFileSync(join(ROOT, 'tests/fixtures/report-pdf-chromium-print.pdf')));

/* ---------- reading the output as a PDF reader would ---------- */

/** The text of indirect object `num`. */
function objectText(pdf: Uint8Array, num: number) {
  const text = latin1(pdf), marker = `\n${num} 0 obj\n`, start = text.indexOf(marker);
  assert(start >= 0, `object ${num}`);
  return text.slice(start + marker.length, text.indexOf('\nendobj\n', start));
}
const hexString = (dictionary: string, key: string) => Buffer.from(new RegExp(`/${key} <([0-9A-Fa-f]*)>`).exec(dictionary)![1], 'hex');
/** Every stream, by object number, exactly as stored in the file. */
function streamsOf(pdf: Uint8Array) {
  const text = latin1(pdf), found = new Map<number, Buffer>();
  for (const header of text.matchAll(/(?:^|\n)(\d+) 0 obj\n/g)) {
    const head = header.index! + header[0].length;
    const open = /^<<(?:(?!endobj)[^])*?>>\s*stream\r?\n/.exec(text.slice(head, head + 8192));
    if (!open) continue;
    const length = Number(/\/Length (\d+)/.exec(open[0])![1]), start = head + open[0].length;
    found.set(Number(header[1]), Buffer.from(pdf.subarray(start, start + length)));
  }
  return found;
}

/** Every in-use cross-reference entry points at its object, and startxref at the table, as a reader resolves them. */
function assertCrossReferences(pdf: Uint8Array) {
  const text = latin1(pdf), xref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
  assert.equal(text.slice(xref, xref + 5), 'xref\n');
  const [, size] = /^xref\n0 (\d+)\n/.exec(text.slice(xref))!;
  const table = text.slice(xref).split('\n').slice(2, 2 + Number(size));
  let inUse = 0;
  table.forEach((entry, num) => {
    const [, offset, gen, kind] = /^(\d{10}) (\d{5}) ([nf]) $/.exec(entry)!;
    if (kind === 'n') { inUse++; assert(text.startsWith(`${num} ${Number(gen)} obj\n`, Number(offset)), `object ${num} is at ${offset}`); }
  });
  assert(inUse > 3);
}

/** ISO 32000-2 algorithm 2.B, written independently of the implementation under test and checked against qpdf below. */
function hash2B(password: Buffer, salt: Buffer, userKey: Buffer) {
  let key = createHash('sha256').update(Buffer.concat([password, salt, userKey])).digest();
  let encrypted = Buffer.alloc(0);
  for (let round = 0; round < 64 || encrypted[encrypted.length - 1] > round - 32; round++) {
    const cipher = createCipheriv('aes-128-cbc', key.subarray(0, 16), key.subarray(16, 32)).setAutoPadding(false);
    encrypted = Buffer.concat([cipher.update(Buffer.concat(Array(64).fill(Buffer.concat([password, key, userKey])))), cipher.final()]);
    const sum = encrypted.subarray(0, 16).reduce((total, byte) => total + byte, 0);
    key = createHash(['sha256', 'sha384', 'sha512'][sum % 3]).update(encrypted).digest();
  }
  return key.subarray(0, 32);
}

/** Opens the revision 6 security handler with the empty user password and returns the file key and the decrypted Perms. */
function openWithEmptyPassword(pdf: Uint8Array) {
  const text = latin1(pdf), trailer = text.slice(text.lastIndexOf('\ntrailer\n'));
  const encrypt = objectText(pdf, Number(/\/Encrypt (\d+) 0 R/.exec(trailer)![1]));
  const U = hexString(encrypt, 'U'), UE = hexString(encrypt, 'UE'), empty = Buffer.alloc(0);
  assert.equal(U.length, 48);
  assert.deepEqual(hash2B(empty, U.subarray(32, 40), empty), U.subarray(0, 32), 'the empty user password opens the document');
  const unwrap = createDecipheriv('aes-256-cbc', hash2B(empty, U.subarray(40, 48), empty), Buffer.alloc(16)).setAutoPadding(false);
  const fileKey = Buffer.concat([unwrap.update(UE), unwrap.final()]);
  const permsCipher = createDecipheriv('aes-256-ecb', fileKey, null).setAutoPadding(false);
  const perms = Buffer.concat([permsCipher.update(hexString(encrypt, 'Perms')), permsCipher.final()]);
  return { encrypt, trailer, fileKey, perms };
}
const decrypt = (fileKey: Buffer, data: Buffer) => { const decipher = createDecipheriv('aes-256-cbc', fileKey, data.subarray(0, 16)); return Buffer.concat([decipher.update(data.subarray(16)), decipher.final()]); };

type Der = { tag: number; head: number; start: number; end: number };
function der(data: Buffer, offset: number): Der {
  let length = data[offset + 1], start = offset + 2;
  if (length & 0x80) { const count = length & 0x7f; length = 0; for (let index = 0; index < count; index++) length = length * 256 + data[start + index]; start += count; }
  return { tag: data[offset], head: offset, start, end: start + length };
}
const derChildren = (data: Buffer, parent: Der) => { const items: Der[] = []; for (let offset = parent.start; offset < parent.end;) { const item = der(data, offset); items.push(item); offset = item.end; } return items; };
/** What a verifier needs from a detached CMS SignedData: the signer's certificate, signed attributes, digest and signature. */
function signedParts(cms: Buffer) {
  const [contentType, wrapped] = derChildren(cms, der(cms, 0));
  assert.equal(cms.subarray(contentType.start, contentType.end).toString('hex'), '2a864886f70d010702', 'signedData');
  const signedData = derChildren(cms, derChildren(cms, wrapped)[0]);
  const [leaf] = derChildren(cms, signedData.find(item => item.tag === 0xa0)!);
  const signerInfo = derChildren(cms, derChildren(cms, signedData.at(-1)!)[0]);
  const attributes = signerInfo.find(item => item.tag === 0xa0)!;
  let messageDigest: Buffer | undefined;
  for (const attribute of derChildren(cms, attributes)) {
    const [type, values] = derChildren(cms, attribute);
    if (cms.subarray(type.start, type.end).toString('hex') === '2a864886f70d010904') { const [value] = derChildren(cms, values); messageDigest = cms.subarray(value.start, value.end); }
  }
  // The signature value is the SignerInfo's one OCTET STRING; a time-stamp token follows it as an unsigned attribute.
  const signature = signerInfo.find(item => item.tag === 0x04)!, unsigned = signerInfo.find(item => item.tag === 0xa1);
  let timestampToken: Buffer | undefined;
  for (const attribute of unsigned ? derChildren(cms, unsigned) : []) {
    const [type, values] = derChildren(cms, attribute);
    if (cms.subarray(type.start, type.end).toString('hex') === '2a864886f70d010910020e') { const [value] = derChildren(cms, values); timestampToken = cms.subarray(value.head, value.end); }
  }
  return {
    certificate: cms.subarray(leaf.head, leaf.end),
    // Signed attributes are signed as a DER SET OF, not with their [0] IMPLICIT tag.
    signedAttributes: Buffer.concat([Buffer.of(0x31), cms.subarray(attributes.head + 1, attributes.end)]),
    messageDigest, signature: cms.subarray(signature.start, signature.end), timestampToken,
  };
}

/** Checks the certification signature as a signature-aware reader does and returns the signed byte ranges. */
function assertCertified(pdf: Uint8Array, certificate: X509Certificate) {
  const text = latin1(pdf);
  const [b, c, d] = /\/ByteRange \[0 (\d+) (\d+) (\d+)\]/.exec(text)!.slice(1).map(Number);
  assert.equal(c + d, pdf.length, 'the signature covers the file to its last byte');
  assert.equal(text[b], '<');
  assert.equal(text[c - 1], '>');
  assert.match(text.slice(b + 1, c - 1), /^[0-9A-F]+$/, 'only the signature value is left out of the signed bytes');
  const parts = signedParts(Buffer.from(text.slice(b + 1, c - 1), 'hex'));
  const digest = createHash('sha256').update(Buffer.concat([pdf.subarray(0, b), pdf.subarray(c)])).digest();
  assert.deepEqual(parts.messageDigest, digest);
  assert(verify('sha256', parts.signedAttributes, certificate.publicKey, parts.signature), 'the signature verifies with the TraceGrid certificate');
  assert.deepEqual(parts.certificate, certificate.raw);
  assert.match(text, /\/SubFilter \/adbe\.pkcs7\.detached/);
  assert.match(text, /\/TransformMethod \/DocMDP\n\/TransformParams <<\/Type \/TransformParams\n\/P 1\n/, 'certified: no changes permitted');
  return { b, c, digest, parts };
}

let signing: Promise<{ signer: ReportSigner; certificate: X509Certificate; certificatePem: string; privateKeyPem: string }> | null = null;
function testSigner() {
  signing ??= (async () => {
    const created = await createReportSigningCertificate({ now: new Date('2026-10-01T00:00:00Z') });
    return { signer: await loadReportSigner(created.certificatePem, created.privateKeyPem), certificate: new X509Certificate(created.certificatePem), certificatePem: created.certificatePem, privateKeyPem: created.privateKeyPem };
  })();
  return signing;
}

/* ---------- protection ---------- */

test('the revision 6 password hash used to check the files agrees with qpdf', () => {
  // U from a file qpdf 11 encrypted with AES-256 (R6) and the user password "TraceGrid": its first 32 bytes are the
  // hash of the password with the 8-byte validation salt that follows them.
  const U = Buffer.from('6f7988ae80bbe19d2bd246eefbd286dd1d1df7c5b855f15a5b4c5c8ec70069a4102a840ececf16f36b1b579b9185cdae', 'hex');
  assert.deepEqual(hash2B(Buffer.from('TraceGrid'), U.subarray(32, 40), Buffer.alloc(0)), U.subarray(0, 32));
  assert.notDeepEqual(hash2B(Buffer.from('tracegrid'), U.subarray(32, 40), Buffer.alloc(0)), U.subarray(0, 32));
});

test('protectPdf encrypts with AES-256 and the report permissions, and the empty password opens it', async () => {
  const input = sample();
  const pdf = await protectPdf(input, { info: { title: 'Gulf shipping — assessment', subject: 'Information Environment Assessment', keywords: 'TG-1234-5678-9ABC' }, now: NOW });
  const text = latin1(pdf);
  assert(text.startsWith('%PDF-1.7\n'));
  assert.deepEqual(input, sample(), 'the printed input is not modified');
  const { encrypt, trailer, fileKey, perms } = openWithEmptyPassword(pdf);
  assert.match(encrypt, /^<<\/Filter \/Standard\n\/V 5\n\/R 6\n\/Length 256\n/);
  assert.match(encrypt, /\/CFM \/AESV3/);
  assert.match(encrypt, /\/StmF \/StdCF\n\/StrF \/StdCF/);
  assert.equal(Number(/\/P (-?\d+)/.exec(encrypt)![1]), REPORT_PERMISSIONS);
  // Print, copy, accessibility and high-quality print allowed; modify, annotate, fill forms and assemble not.
  assert.equal(REPORT_PERMISSIONS, -1324);
  for (const bit of [3, 5, 10, 12]) assert.notEqual(REPORT_PERMISSIONS & (1 << (bit - 1)), 0, `permission bit ${bit} is allowed`);
  for (const bit of [4, 6, 9, 11]) assert.equal(REPORT_PERMISSIONS & (1 << (bit - 1)), 0, `permission bit ${bit} is denied`);
  assert.equal(perms.readInt32LE(0), REPORT_PERMISSIONS, 'Perms repeats the permissions under the file key');
  assert.equal(perms.toString('latin1', 4, 12), '\xff\xff\xff\xffTadb');
  assert.match(objectText(pdf, 1), /\/Extensions <<\/ADBE <<\/BaseVersion \/1\.7\n\/ExtensionLevel 8>>>>/);

  // Strings and streams are encrypted; a reader recovers them with the file key.
  const info = objectText(pdf, Number(/\/Info (\d+) 0 R/.exec(trailer)![1]));
  const title = decrypt(fileKey, hexString(info, 'Title'));
  assert.equal(title.subarray(0, 2).toString('hex'), 'feff');
  assert.equal(Buffer.from(title.subarray(2)).swap16().toString('utf16le'), 'Gulf shipping — assessment');
  assert.equal(decrypt(fileKey, hexString(info, 'Keywords')).toString('latin1'), 'TG-1234-5678-9ABC');
  assert.equal(decrypt(fileKey, hexString(info, 'Producer')).toString('latin1'), 'TraceGrid');
  assert.equal(decrypt(fileKey, streamsOf(pdf).get(4)!).toString('latin1'), CONTENT);
  for (const plain of ['Confidential layout', 'https://example.com/a', 'Original']) assert(!text.includes(plain), `${plain} is not readable without the security handler`);
  assert.doesNotMatch(text, /\/ByteRange|\/AcroForm|\/DocMDP/, 'not certified without a signer');
  assertCrossReferences(pdf);

  // Every issue has its own keys.
  const again = await protectPdf(input, { info: { title: 'Gulf shipping — assessment' }, now: NOW });
  assert.notDeepEqual(openWithEmptyPassword(again).fileKey, fileKey);
});

test('the certification signature covers the whole file and any change breaks it', async () => {
  const { signer, certificate, privateKeyPem } = await testSigner();
  assert.equal(signer.algorithm, 'ecdsa');
  assert.equal(signer.subject, 'TraceGrid Report Signing');
  assert.equal(certificate.ca, false);
  assert.match(certificate.subject, /CN=TraceGrid Report Signing/);
  assert(certificate.keyUsage?.includes('1.3.6.1.5.5.7.3.36'), 'document signing');
  assert(certificate.checkPrivateKey(createPrivateKey(privateKeyPem)));

  const pdf = await protectPdf(sample(), { info: { title: 'Signed' }, signer, now: NOW });
  const { b, c, digest } = assertCertified(pdf, certificate);
  const catalog = objectText(pdf, 1);
  assert.match(catalog, /\/AcroForm <<\/Fields \[\d+ 0 R\]\n\/SigFlags 3>>/);
  assert.match(catalog, /\/Perms <<\/DocMDP \d+ 0 R>>/);
  assert.match(objectText(pdf, 3), /\/Annots \[<<[^]*>> \d+ 0 R\]/, 'the signature field is on the first page, after its link');
  openWithEmptyPassword(pdf);

  assertCrossReferences(pdf);
  // Changing any signed byte, before or after the signature value, fails the signature check.
  for (const at of [Math.floor(b / 2), c + Math.floor((pdf.length - c) / 2)]) {
    const changed = new Uint8Array(pdf);
    changed[at] ^= 0x01;
    assert.throws(() => assertCertified(changed, certificate), `a change at byte ${at} is detected`);
  }
  assert.equal(digest.length, 32);
});

test('a Chromium-printed PDF (tagged, with fonts, links and images) is protected and certified without changing its content', async () => {
  const { signer, certificate } = await testSigner();
  const printed = chromiumPrint();
  const pdf = await protectPdf(printed, { info: { title: 'Fixture', keywords: 'TG-AAAA-BBBB-CCCC' }, signer, now: NOW });
  assertCertified(pdf, certificate);
  assertCrossReferences(pdf);
  const { fileKey } = openWithEmptyPassword(pdf);
  const before = streamsOf(printed), after = streamsOf(pdf);
  assert(before.size > 5, 'the fixture has fonts, images and page content');
  for (const [num, stream] of before) assert.deepEqual(decrypt(fileKey, after.get(num)!), stream, `stream ${num} is unchanged once decrypted`);
  assert.equal((latin1(pdf).match(/\/Type \/Page\n/g) ?? []).length, 2, 'both pages remain');
  assert.match(latin1(pdf), /\/Subtype \/Widget\n\/FT \/Sig/);
  assert(!latin1(pdf).includes('https://example.com/report'), 'link targets are encrypted');
});

test('protectPdf refuses input it cannot issue faithfully', async () => {
  const info = { title: 'Refused' };
  await assert.rejects(protectPdf(bytes('<html>not a pdf</html>'), { info }), (error: unknown) => error instanceof PdfProtectionError && /did not return a PDF/.test(error.message));
  await assert.rejects(protectPdf(await protectPdf(sample(), { info }), { info }), /already encrypted/);
  await assert.rejects(protectPdf(samplePdf(['<</Type /Catalog /Pages 2 0 R>>', '<</Producer (x)>>'], ' /Prev 9'), { info }), /incremental updates/);
  const text = latin1(sample());
  await assert.rejects(protectPdf(bytes(text.replace(/startxref\n\d+/, `startxref\n${text.indexOf('1 0 obj')}`)), { info }), /classic cross-reference table/);
  await assert.rejects(protectPdf(sample(' /AcroForm <</Fields []>>'), { info }), /already carries a form or permissions/);
});

/* ---------- issuing and verification ---------- */

/** `refused`: no answer; `rejected`: the record was refused; 401 or 403: TraceGrid's credential was refused. */
function fingerprintRegistry(record: 'ok' | 'refused' | 'rejected' | 401 | 403 = 'ok') {
  const recorded: Record<string, unknown>[] = [];
  return {
    recorded,
    client: () => ({
      async create(table: string, row: Record<string, unknown>) {
        assert.equal(table, FINGERPRINT_TABLE);
        if (typeof record === 'number') return { ok: false as const, reason: 'unavailable' as const, status: record };
        if (record === 'refused') return { ok: false as const, reason: 'unavailable' as const, status: 0 };
        if (record === 'rejected') return { ok: false as const, reason: 'rejected' as const };
        recorded.push(row);
        return { ok: true as const, id: recorded.length };
      },
      async rows(table: string, filters: Record<string, string>) {
        assert.equal(table, FINGERPRINT_TABLE);
        return recorded.filter(row => row.fingerprint === filters.fingerprint).map((row, index) => ({ ...row, id: index + 1 }));
      },
    }),
  };
}
const DOCUMENT: ReportDocumentInput = { document: '<!doctype html><html><head><title>t</title></head><body><p>Assessment</p></body></html>', filename: 'gulf-shipping.pdf', documentId: 'TG-AAAA-BBBB-CCCC', title: 'Gulf shipping', issuedBy: 'account-1' };
const ACCOUNT_DIGEST = createHash('sha256').update('tracegrid-account:account-1').digest('hex');

test('a document is printed, protected and fingerprinted before it is released, and verifies as issued', async () => {
  const registry = fingerprintRegistry(), printed: string[] = [];
  const issued = await issueReportPdf(DOCUMENT, 'information-domain', { render: async document => { printed.push(document); return sample(); }, signer: async () => null, registry: registry.client, now: () => NOW });
  assert.deepEqual(printed, [printable(DOCUMENT.document.replace('</head>', `${pageNote('information-domain', 'TG-AAAA-BBBB-CCCC')}</head>`))], 'TraceGrid-generated documents are printed as rendered, under the print policy, with the page note');
  assert.match(printed[0], /<style>@page\{@bottom-center\{content:"TraceGrid document TG-AAAA-BBBB-CCCC · Verify at tracegrid\.ai\/verify";/, 'every page carries the document ID and where to check it');
  assert(!printed[0].includes('data-tracegrid-issue'));
  assert.equal(issued.filename, 'gulf-shipping.pdf');
  assert.equal(issued.signed, false);
  assert.equal(issued.fingerprint, createHash('sha256').update(issued.pdf).digest('hex'));
  assert.deepEqual(registry.recorded, [{ fingerprint: issued.fingerprint, document_id: 'TG-AAAA-BBBB-CCCC', surface: 'information-domain', signed: 0, byte_length: issued.pdf.length, issued_at: '2026-10-14 12:34:56', issued_by: ACCOUNT_DIGEST }], 'the account is recorded only as a digest');
  openWithEmptyPassword(issued.pdf);

  assert(issuedStructure(issued.pdf));
  assert.deepEqual(await verifyReportPdf(issued.pdf, { registry: registry.client }), { genuine: true, fingerprint: issued.fingerprint, documentId: 'TG-AAAA-BBBB-CCCC', surface: 'information-domain', issuedAt: '2026-10-14 12:34:56', signed: false, userWritten: false });
  const changed = new Uint8Array(issued.pdf);
  changed[200] ^= 0x01;
  assert.deepEqual(await verifyReportPdf(changed, { registry: registry.client }), { genuine: false, fingerprint: createHash('sha256').update(changed).digest('hex') });

  const { signer, certificate } = await testSigner();
  const certified = await issueReportPdf({ ...DOCUMENT, filename: 'gulf-shipping' }, 'mission-report', { render: async () => sample(), signer: async () => signer, registry: registry.client, now: () => NOW });
  assert.equal(certified.filename, 'gulf-shipping.pdf');
  assert.equal(certified.signed, true);
  assert.equal(registry.recorded.at(-1)!.signed, 1);
  assertCertified(certified.pdf, certificate);
  assert.equal((await verifyReportPdf(certified.pdf, { registry: registry.client })).genuine, true);
});

test('a document whose fingerprint cannot be recorded is not issued', async () => {
  let printed = 0;
  const render = async () => { printed++; return sample(); };
  await assert.rejects(issueReportPdf(DOCUMENT, 'mission-report', { render, signer: async () => null, registry: () => null }), (error: unknown) => error instanceof RuntimeFailure && error.status === 503 && /No document was issued/.test(error.message));
  assert.equal(printed, 0, 'nothing is printed when no fingerprint can be recorded');
  // A registry that did not answer may answer next time; one that refused the record needs its table fixed.
  await assert.rejects(issueReportPdf(DOCUMENT, 'mission-report', { render, signer: async () => null, registry: fingerprintRegistry('refused').client }), (error: unknown) => error instanceof RuntimeFailure && error.status === 503 && error.unanswered === true && /was not issued\. Try again shortly\./.test(error.message));
  await assert.rejects(issueReportPdf(DOCUMENT, 'mission-report', { render, signer: async () => null, registry: fingerprintRegistry('rejected').client }), (error: unknown) => error instanceof RuntimeFailure && error.code === 'not_configured' && !error.unanswered && /report_fingerprints table has the columns fingerprint, document_id, surface, signed, byte_length, issued_at and issued_by/.test(error.message));
  // A refused credential is named as the setting to correct, not as an outage to wait out.
  for (const status of [401, 403] as const) {
    await assert.rejects(issueReportPdf(DOCUMENT, 'mission-report', { render, signer: async () => null, registry: fingerprintRegistry(status).client }), (error: unknown) => error instanceof RuntimeFailure && error.status === 503 && error.unanswered === true && /was not issued\. Try again shortly\./.test(error.message));
  }
  const protectedPdf = await protectPdf(sample(), { info: { title: 'Issued' }, now: NOW });
  await assert.rejects(verifyReportPdf(protectedPdf, { registry: () => ({ create: async () => ({ ok: true as const }), rows: async () => null }) }), (error: unknown) => error instanceof RuntimeFailure && error.status === 503);
  await assert.rejects(verifyReportPdf(protectedPdf, { registry: () => null }), (error: unknown) => error instanceof RuntimeFailure && error.status === 503);
  // A file without the structure every issued PDF has is answered without reading the registry.
  for (const file of [sample(), chromiumPrint()]) {
    assert.equal(issuedStructure(file), false);
    assert.deepEqual(await verifyReportPdf(file, { registry: () => { throw new Error('the registry is not read'); } }), { genuine: false, fingerprint: createHash('sha256').update(file).digest('hex') });
  }
});

test('Cloudflare Browser Run prints the document, and anything but a PDF is refused', async () => {
  const saved = { account: process.env.CLOUDFLARE_ACCOUNT_ID, token: process.env.CLOUDFLARE_BROWSER_RUN_TOKEN, fetch: globalThis.fetch };
  const signal = () => AbortSignal.timeout(5_000);
  try {
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    delete process.env.CLOUDFLARE_BROWSER_RUN_TOKEN;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', signal()), (error: unknown) => error instanceof RuntimeFailure && error.status === 503 && /not configured/.test(error.message));
    process.env.CLOUDFLARE_ACCOUNT_ID = 'account-1';
    process.env.CLOUDFLARE_BROWSER_RUN_TOKEN = 'browser-run-test-token';
    const calls: { url: string; init: RequestInit }[] = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), init: init ?? {} }); return new Response(sample(), { headers: { 'Content-Type': 'application/pdf' } }); }) as typeof fetch;
    const pdf = await renderWithBrowserRun('<p>x</p>', signal());
    assert.equal(latin1(pdf.subarray(0, 5)), '%PDF-');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.cloudflare.com/client/v4/accounts/account-1/browser-run/pdf');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.redirect, 'manual');
    assert.equal(new Headers(calls[0].init.headers).get('Authorization'), 'Bearer browser-run-test-token');
    const body = JSON.parse(String(calls[0].init.body));
    assert.equal(body.html, '<p>x</p>');
    assert.deepEqual(body.pdfOptions, { printBackground: true, preferCSSPageSize: true });
    globalThis.fetch = (async () => new Response('<html>error</html>', { headers: { 'Content-Type': 'text/html' } })) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', signal()), /something other than a PDF/);
    globalThis.fetch = (async () => new Response('{"success":false}', { status: 429 })) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', signal()), (error: unknown) => error instanceof RuntimeFailure && /HTTP 429/.test(error.message) && error.unanswered === true);
    globalThis.fetch = (async () => new Response('{"success":false}', { status: 400 })) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', signal()), (error: unknown) => error instanceof RuntimeFailure && /HTTP 400/.test(error.message) && !error.unanswered);
    // A page that does not settle in time (HTTP 422) is printed once more, without waiting for slow images.
    const waits: string[] = [];
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => { waits.push(JSON.parse(String(init?.body)).gotoOptions.waitUntil); return waits.length === 1 ? new Response('{"success":false}', { status: 422 }) : new Response(sample()); }) as typeof fetch;
    assert.equal(latin1((await renderWithBrowserRun('<p>x</p>', signal())).subarray(0, 5)), '%PDF-');
    assert.deepEqual(waits, ['networkidle2', 'domcontentloaded']);
    waits.length = 0;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => { waits.push(JSON.parse(String(init?.body)).gotoOptions.waitUntil); return new Response('{"success":false}', { status: 422 }); }) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', signal()), /HTTP 422/);
    assert.equal(waits.length, 2, 'printed at most twice');
    // A print stopped while it runs, or whose answer stalls, ends as a timeout: it may still finish, so it is not repeated.
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', stopAfter(50)), (error: unknown) => error instanceof RuntimeFailure && error.code === 'timeout' && error.status === 504);
    globalThis.fetch = (async () => new Response(new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes('%PDF-1.7\n')); } }))) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', stopAfter(50)), (error: unknown) => error instanceof RuntimeFailure && error.code === 'timeout');
    // A stop that comes before the print is sent sends nothing; a printer that does not answer at all may answer next time.
    let sent = 0;
    globalThis.fetch = (async () => { sent++; return new Response(sample()); }) as typeof fetch;
    const already = new AbortController(); already.abort();
    await assert.rejects(renderWithBrowserRun('<p>x</p>', already.signal), (error: unknown) => error instanceof RuntimeFailure && error.code === 'unavailable' && /stopped before the print was sent/.test(error.message));
    assert.equal(sent, 0);
    globalThis.fetch = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', signal()), (error: unknown) => error instanceof RuntimeFailure && error.code === 'provider_error' && error.unanswered === true && /did not answer/.test(error.message));
    // A print larger than TraceGrid protects is refused before it is held in full.
    globalThis.fetch = (async () => new Response(new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes('%PDF-1.7\n')); for (let index = 0; index < 21; index++) controller.enqueue(new Uint8Array(1024 * 1024)); controller.close(); } }))) as typeof fetch;
    await assert.rejects(renderWithBrowserRun('<p>x</p>', signal()), new RegExp(`larger than the ${MAX_PRINT_BYTES / 1024 / 1024} MB TraceGrid issues`));
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.account === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID; else process.env.CLOUDFLARE_ACCOUNT_ID = saved.account;
    if (saved.token === undefined) delete process.env.CLOUDFLARE_BROWSER_RUN_TOKEN; else process.env.CLOUDFLARE_BROWSER_RUN_TOKEN = saved.token;
  }
});

test('CustomJS prints where Browser Run is not configured: the key only in its header, on the page each document is laid out for', async () => {
  const names = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_BROWSER_RUN_TOKEN', 'CUSTOM_JS_API_KEY', 'CUSTOMJS_API_KEY'] as const;
  const saved = Object.fromEntries(names.map(name => [name, process.env[name]]));
  const calls: { url: string; init: RequestInit }[] = [];
  try {
    for (const name of names) delete process.env[name];
    process.env.CUSTOM_JS_API_KEY = 'customjs-test-key';
    const printer = (async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), init: init ?? {} }); return new Response(sample(), { headers: { 'Content-Type': 'application/pdf' } }); }) as typeof fetch;
    const issue = (page?: { widthMm: number; heightMm: number }) => withFetch(printer, () => issueReportPdf({ ...DOCUMENT, ...(page ? { page } : {}) }, 'mission-report', { signer: async () => null, registry: fingerprintRegistry().client, now: () => NOW }));
    assert.equal((await issue()).signed, false);
    await issue({ widthMm: 338.67, heightMm: 196.32 });
    assert.deepEqual(calls.map(call => call.url), ['https://e.customjs.io/html2pdf', 'https://e.customjs.io/html2pdf']);
    for (const call of calls) {
      assert.equal(new Headers(call.init.headers).get('x-api-key'), 'customjs-test-key');
      assert.equal(call.init.redirect, 'manual');
      assert(!call.url.includes('customjs-test-key') && !String(call.init.body).includes('customjs-test-key'), 'the key never travels in the address or body');
    }
    const [a4, deck] = calls.map(call => JSON.parse(String(call.init.body)).input);
    // Owner instruction, 2026-10-15: documents CustomJS prints are formatted for A4. A deck keeps its own slide page.
    assert.deepEqual(a4.config, { pdfWidthMm: 210, pdfHeightMm: 297 }, 'A4 unless the document has a page of its own');
    assert.match(a4.html, /@page\{size:A4\}/, 'the document is laid out for the A4 sheet it is printed on');
    assert.deepEqual(deck.config, { pdfWidthMm: 338.67, pdfHeightMm: 196.32 });
    assert.doesNotMatch(deck.html, /@page\{size:A4\}/);
    assert.match(a4.html, /TraceGrid document TG-AAAA-BBBB-CCCC · Verify at tracegrid\.ai\/verify/);
    assert.equal(a4.data, undefined, 'no template data, so the document is printed as written');
    // Browser Run prints wherever it is configured.
    process.env.CLOUDFLARE_ACCOUNT_ID = 'account-1'; process.env.CLOUDFLARE_BROWSER_RUN_TOKEN = 'browser-run-test-token';
    calls.length = 0;
    await issue();
    assert.deepEqual(calls.map(call => call.url), ['https://api.cloudflare.com/client/v4/accounts/account-1/browser-run/pdf']);
    assert.doesNotMatch(JSON.parse(String(calls[0].init.body)).html, /@page\{size:A4\}/, 'Browser Run keeps US Letter');
  } finally { for (const name of names) if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
});

test('TraceGrid emails a document only for the account it was issued to, and only exactly as issued', async () => {
  const registry = fingerprintRegistry();
  const issued = await issueReportPdf(DOCUMENT, 'mission-report', { render: async () => sample(), signer: async () => null, registry: registry.client, now: () => NOW });
  const mine = await verifyReportIssuedTo(issued.pdf, 'account-1', { registry: registry.client });
  assert.deepEqual(mine, { genuine: true, fingerprint: issued.fingerprint, documentId: 'TG-AAAA-BBBB-CCCC', surface: 'mission-report', issuedAt: '2026-10-14 12:34:56', signed: false, userWritten: false, issuedToAccount: true });
  assert.equal((await verifyReportIssuedTo(issued.pdf, 'account-2', { registry: registry.client })).issuedToAccount, false, 'another account cannot send it');
  const changed = new Uint8Array(issued.pdf);
  changed[200] ^= 0x01;
  assert.deepEqual(await verifyReportIssuedTo(changed, 'account-1', { registry: registry.client }), { genuine: false, fingerprint: createHash('sha256').update(changed).digest('hex'), issuedToAccount: false });
  // The public check never says which account a document was issued to.
  assert.equal('issuedBy' in await verifyReportPdf(issued.pdf, { registry: registry.client }), false);
});

test('the signing certificate comes from the Worker secrets, and one that cannot be used stops issuing', async () => {
  assert.equal(await configuredReportSigner({}), null);
  const { certificatePem, privateKeyPem, certificate } = await testSigner();
  // Secrets pasted with escaped newlines load the same way.
  const signer = await configuredReportSigner({ TRACEGRID_REPORT_SIGNING_CERTIFICATE: certificatePem.replace(/\n/g, '\\n'), TRACEGRID_REPORT_SIGNING_KEY: privateKeyPem.replace(/\n/g, '\\n') });
  assert.equal(signer?.algorithm, 'ecdsa');
  assert.equal(signer?.notBefore.toISOString(), '2026-10-01T00:00:00.000Z');
  const refused = async (env: Record<string, string>, pattern: RegExp) => {
    const logged: unknown[][] = [], error = console.error;
    console.error = (...args: unknown[]) => { logged.push(args); };
    try { await assert.rejects(configuredReportSigner(env), (failure: unknown) => failure instanceof RuntimeFailure && failure.status === 503 && pattern.test(failure.message) && /No document was issued\.$/.test(failure.message)); }
    finally { console.error = error; }
    const log = JSON.stringify(logged), material = [...privateKeyPem.split('\n'), ...certificatePem.split('\n')].filter(text => text.length > 20 && !text.startsWith('-----'));
    assert(material.length > 2 && material.every(text => !log.includes(text)) && !log.includes('AAAA'), 'the log never carries the certificate or key');
  };
  await refused({ TRACEGRID_REPORT_SIGNING_CERTIFICATE: certificatePem }, /Only one of the two TraceGrid signing secrets is set/);
  await refused({ TRACEGRID_REPORT_SIGNING_CERTIFICATE: certificatePem, TRACEGRID_REPORT_SIGNING_KEY: '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----' }, /could not be used/);
  await refused({ TRACEGRID_REPORT_SIGNING_CERTIFICATE: certificatePem, TRACEGRID_REPORT_SIGNING_KEY: '-----BEGIN EC PRIVATE KEY-----\nAAAA\n-----END EC PRIVATE KEY-----' }, /unencrypted PKCS#8 PEM .* openssl pkcs8 -topk8 -nocrypt/);
  // A certificate for another key is refused, and a chain is accepted in any order with the matching certificate used.
  const other = await createReportSigningCertificate({ commonName: 'Another signer', now: new Date('2026-10-01T00:00:00Z') });
  await refused({ TRACEGRID_REPORT_SIGNING_CERTIFICATE: other.certificatePem, TRACEGRID_REPORT_SIGNING_KEY: privateKeyPem }, /does not match its private key/);
  const chained = await loadReportSigner(`${other.certificatePem}${certificatePem}`, privateKeyPem);
  assert.deepEqual(Buffer.from(chained.certificates[0]), certificate.raw);
  assert.equal(chained.certificates.length, 2);
  assertCertified(await protectPdf(sample(), { info: { title: 'Chain' }, signer: chained, now: NOW }), certificate);
  // A certificate outside its validity period stops issuing before anything is printed.
  let printed = 0;
  await assert.rejects(issueReportPdf(DOCUMENT, 'mission-report', { render: async () => { printed++; return sample(); }, signer: async () => chained, registry: fingerprintRegistry().client, now: () => new Date('2030-01-01T00:00:00Z') }), (failure: unknown) => failure instanceof RuntimeFailure && failure.status === 503 && /not valid on 2030-01-01 \(valid from 2026-10-01 to 2029-09-30\)/.test(failure.message));
  assert.equal(printed, 0);
});

/* ---------- a remote signing service (CSC API) and a time-stamping authority ---------- */

const derOf = (tag: number, ...parts: Buffer[]) => {
  const content = Buffer.concat(parts), length: number[] = [];
  if (content.length < 0x80) length.push(content.length);
  else { for (let value = content.length; value > 0; value = Math.floor(value / 256)) length.unshift(value & 0xff); length.unshift(0x80 | length.length); }
  return Buffer.concat([Buffer.from([tag, ...length]), content]);
};
/** An RFC 3161 reply to `query`: granted (status 0), with a token for its imprint and nonce unless told otherwise. */
function timestampReply(query: Buffer, options: { status?: number; nonce?: Buffer } = {}) {
  const [, imprint, nonce] = derChildren(query, der(query, 0)), whole = (item: Der) => query.subarray(item.head, item.end);
  const info = derOf(0x30, Buffer.from('020101', 'hex'), Buffer.from('06032a0304', 'hex'), whole(imprint), Buffer.from('020207e6', 'hex'), derOf(0x18, Buffer.from('20261014123456Z')), options.nonce ?? whole(nonce));
  const token = derOf(0x30, Buffer.from('06092a864886f70d010702', 'hex'), derOf(0xa0, derOf(0x30, Buffer.from('020103', 'hex'), derOf(0x31), derOf(0x30, Buffer.from('060b2a864886f70d0109100104', 'hex'), derOf(0xa0, derOf(0x04, info))), derOf(0x31))));
  const status = options.status ?? 0;
  return { reply: derOf(0x30, derOf(0x30, Buffer.of(0x02, 0x01, status)), ...(status > 1 ? [] : [token])), token, imprint: query.subarray(derChildren(query, imprint)[1].start, derChildren(query, imprint)[1].end) };
}
/** The one-time password an authenticator app shows for a base32 secret, in the 30-second window `step` from now. */
function totp(secret: string, step = 0) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', bits = [...secret].map(char => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + step));
  const mac = createHmac('sha1', key).update(counter).digest(), offset = mac[19] & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
const SERVICE = 'https://cs.example-ca.test/csc/v0', TOKEN_URL = 'https://login.example-ca.test/oauth2/token', OTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const remoteEnv = (credential: string, extra: Record<string, string> = {}) => ({ TRACEGRID_REPORT_SIGNING_SERVICE_URL: `${SERVICE}/`, TRACEGRID_REPORT_SIGNING_TOKEN_URL: TOKEN_URL, TRACEGRID_REPORT_SIGNING_CLIENT_ID: 'client-1', TRACEGRID_REPORT_SIGNING_CLIENT_SECRET: 'client-secret-value', TRACEGRID_REPORT_SIGNING_CREDENTIAL_ID: credential, TRACEGRID_REPORT_SIGNING_USERNAME: 'issuer@tracegrid.test', TRACEGRID_REPORT_SIGNING_PASSWORD: 'account-password-value', ...extra });
let rsaSigning: Promise<{ certificate: X509Certificate; privateKeyPem: string }> | null = null;
const rsaSigner = () => (rsaSigning ??= createReportSigningCertificate({ rsa: true, now: new Date('2026-10-01T00:00:00Z') }).then((created: { certificatePem: string; privateKeyPem: string }) => ({ certificate: new X509Certificate(created.certificatePem), privateKeyPem: created.privateKeyPem })));
/** SHA-256 with RSA (PKCS#1 v1.5) over a hash the service is given, as a CSC service's hardware signs it. */
const signHashWith = (privateKeyPem: string, hash: Buffer) => privateEncrypt({ key: privateKeyPem, padding: constants.RSA_PKCS1_PADDING }, Buffer.concat([Buffer.from('3031300d060960864801650304020105000420', 'hex'), hash]));

/** A CSC API v1 service and its OAuth 2.0 sign-in, as fetch sees them; each answer can be replaced. */
async function signingService(options: { info?: Record<string, unknown>; tokens?: string[]; refuse?: (path: string, token: string) => number | null; sign?: (hash: Buffer) => Buffer } = {}) {
  const { certificate, privateKeyPem } = await rsaSigner();
  const calls: { path: string; body: Record<string, unknown> | URLSearchParams; token?: string }[] = [];
  const tokens = [...(options.tokens ?? ['token-1'])];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const address = String(url), json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    assert.equal(init?.method, 'POST'); assert.equal(init?.redirect, 'manual');
    if (address === TOKEN_URL) {
      const form = new URLSearchParams(String(init?.body));
      calls.push({ path: 'token', body: form });
      return json(200, { access_token: tokens.length > 1 ? tokens.shift() : tokens[0], token_type: 'Bearer', expires_in: 3600 });
    }
    const path = address.slice(SERVICE.length + 1), token = new Headers(init?.headers).get('Authorization')?.replace(/^Bearer /, '') ?? '', body = JSON.parse(String(init?.body));
    calls.push({ path, body, token });
    const refused = options.refuse?.(path, token);
    if (refused) return json(refused, { error: refused === 401 ? 'invalid_token' : 'invalid_request', error_description: 'refused' });
    if (path === 'credentials/info') return json(200, options.info ?? { key: { status: 'enabled', algo: ['1.2.840.113549.1.1.11'], len: 2048 }, cert: { status: 'valid', certificates: [Buffer.from(certificate.raw).toString('base64')] }, authMode: 'explicit', PIN: { presence: 'false' }, OTP: { presence: 'true', type: 'offline' } });
    if (path === 'credentials/authorize') return json(200, { SAD: 'signature-activation-1', expiresIn: 300 });
    if (path === 'signatures/signHash') return json(200, { signatures: (body.hash as string[]).map(hash => (options.sign ?? (value => signHashWith(privateKeyPem, value)))(Buffer.from(hash, 'base64')).toString('base64')) });
    return json(404, { error: 'not_found' });
  }) as typeof globalThis.fetch;
  return { calls, fetch, certificate };
}
async function withFetch<T>(replacement: typeof fetch, run: () => Promise<T>) {
  const saved = globalThis.fetch;
  globalThis.fetch = replacement;
  try { return await run(); } finally { globalThis.fetch = saved; }
}

test('a remote signing service (CSC API) holds the key: TraceGrid signs in, reads the chain and has each signature authorized', async () => {
  const service = await signingService();
  const { certificatePem, privateKeyPem } = await testSigner();
  // The remote service signs even when a certificate is also in the Worker's secrets.
  const env = remoteEnv('credential-explicit', { TRACEGRID_REPORT_SIGNING_OTP_SECRET: OTP_SECRET.toLowerCase().replace(/(.{4})/g, '$1 '), TRACEGRID_REPORT_SIGNING_CERTIFICATE: certificatePem, TRACEGRID_REPORT_SIGNING_KEY: privateKeyPem });
  const registry = fingerprintRegistry();
  const issued = await withFetch(service.fetch, () => issueReportPdf(DOCUMENT, 'mission-report', { render: async () => sample(), signer: () => configuredReportSigner(env), timestamp: null, registry: registry.client, now: () => NOW }));
  assert.equal(issued.signed, true);
  assertCertified(issued.pdf, service.certificate);
  assert.deepEqual(service.calls.map(call => call.path), ['token', 'credentials/info', 'credentials/authorize', 'signatures/signHash']);
  const form = service.calls[0].body as URLSearchParams;
  assert.deepEqual(Object.fromEntries(form), { grant_type: 'password', username: 'issuer@tracegrid.test', password: 'account-password-value', client_id: 'client-1', client_secret: 'client-secret-value', scope: 'service' });
  for (const call of service.calls.slice(1)) assert.equal(call.token, 'token-1');
  assert.deepEqual(service.calls[1].body, { credentialID: 'credential-explicit', certificates: 'chain', certInfo: true, authInfo: true });
  const authorize = service.calls[2].body as Record<string, unknown>, sign = service.calls[3].body as Record<string, unknown>;
  assert.equal(authorize.numSignatures, 1);
  assert([totp(OTP_SECRET, -1), totp(OTP_SECRET), totp(OTP_SECRET, 1)].includes(String(authorize.OTP)), 'the one-time password of the configured secret');
  assert(!('PIN' in authorize));
  assert.deepEqual(sign.hash, authorize.hash);
  assert.equal(sign.SAD, 'signature-activation-1');
  assert.equal(sign.signAlgo, '1.2.840.113549.1.1.11');
  assert(!('hashAlgo' in sign), 'SHA-256 with RSA names its hash');
  // The hash signed is that of the signed attributes the PDF carries.
  const { parts } = assertCertified(issued.pdf, service.certificate);
  assert.deepEqual(Buffer.from((sign.hash as string[])[0], 'base64'), createHash('sha256').update(parts.signedAttributes).digest());

  // The chain is read once; a later document is only authorized and signed.
  service.calls.length = 0;
  const signer = await withFetch(service.fetch, () => configuredReportSigner(env));
  assert.equal(signer?.algorithm, 'rsa');
  assertCertified(await withFetch(service.fetch, () => protectPdf(sample(), { info: { title: 'Again' }, signer, now: NOW })), service.certificate);
  assert.deepEqual(service.calls.map(call => call.path), ['credentials/authorize', 'signatures/signHash']);
});

test('remote signing that cannot be used stops issuing, naming the setting and never its value', async () => {
  const secrets = ['client-secret-value', 'account-password-value', OTP_SECRET];
  const refused = async (run: () => Promise<unknown>, pattern: RegExp, check: (failure: RuntimeFailure) => boolean = failure => failure.code === 'not_configured' && !failure.unanswered) => {
    await assert.rejects(run(), (failure: unknown) => failure instanceof RuntimeFailure && pattern.test(failure.message) && /No document was issued\.$/.test(failure.message) && check(failure) && secrets.every(secret => !failure.message.includes(secret)));
  };
  await refused(() => configuredReportSigner({ TRACEGRID_REPORT_SIGNING_SERVICE_URL: SERVICE, TRACEGRID_REPORT_SIGNING_CLIENT_ID: 'client-1' }), /Remote signing is set up without TRACEGRID_REPORT_SIGNING_TOKEN_URL, TRACEGRID_REPORT_SIGNING_CLIENT_SECRET, TRACEGRID_REPORT_SIGNING_CREDENTIAL_ID\./);
  await refused(() => configuredReportSigner(remoteEnv('c', { TRACEGRID_REPORT_SIGNING_PASSWORD: '' })), /without TRACEGRID_REPORT_SIGNING_PASSWORD\./);
  await refused(() => configuredReportSigner(remoteEnv('c', { TRACEGRID_REPORT_SIGNING_SERVICE_URL: 'http://cs.example-ca.test/csc/v0' })), /must be https addresses/);
  await refused(() => configuredReportSigner(remoteEnv('c', { TRACEGRID_REPORT_SIGNING_OTP_SECRET: 'not base32!' })), /OTP_SECRET must be the base32 secret/);

  // What the credential needs and allows, from the service's own description of it.
  const { certificate } = await rsaSigner(), chain = [Buffer.from(certificate.raw).toString('base64')];
  const described = (credential: string, info: Record<string, unknown>) => signingService({ info: { key: { status: 'enabled' }, cert: { status: 'valid', certificates: chain }, ...info } }).then(service => withFetch(service.fetch, () => configuredReportSigner(remoteEnv(credential))));
  await refused(() => described('needs-otp', { authMode: 'explicit', OTP: { presence: 'true' } }), /needs a one-time password for each signature; set TRACEGRID_REPORT_SIGNING_OTP_SECRET, or use a credential that needs none, such as an eSeal/);
  await refused(() => described('needs-pin', { authMode: 'explicit', PIN: { presence: 'true' } }), /needs its PIN for each signature; set TRACEGRID_REPORT_SIGNING_PIN/);
  await refused(() => described('interactive', { authMode: 'oauth2code' }), /only through an interactive sign-in \(oauth2code\)/);
  await refused(() => described('no-chain', { authMode: 'implicit', cert: { status: 'valid', certificates: [] } }), /no readable certificate chain/);
  await refused(() => described('ecdsa-only', { authMode: 'implicit', key: { status: 'enabled', algo: ['1.2.840.10045.4.3.2'] } }), /does not offer SHA-256 RSA signatures/);
  const eseal = await described('eseal', { authMode: 'implicit' });
  assert.equal(eseal?.subject, 'TraceGrid Report Signing', 'an eSeal needs neither PIN nor one-time password');

  // A refused sign-in names the settings to check; a service that is down may answer later.
  const wrong = await signingService();
  await refused(() => withFetch((async (url: string | URL | Request, init?: RequestInit) => String(url) === TOKEN_URL ? new Response('{"error":"invalid_client"}', { status: 401 }) : wrong.fetch(url, init)) as typeof fetch, () => configuredReportSigner(remoteEnv('bad-client'))), /refused sign-in \(HTTP 401: invalid_client\)\. Check TRACEGRID_REPORT_SIGNING_TOKEN_URL, TRACEGRID_REPORT_SIGNING_CLIENT_ID, TRACEGRID_REPORT_SIGNING_CLIENT_SECRET, TRACEGRID_REPORT_SIGNING_USERNAME, TRACEGRID_REPORT_SIGNING_PASSWORD\./);
  await refused(() => withFetch((async () => new Response('', { status: 503 })) as typeof fetch, () => configuredReportSigner(remoteEnv('down'))), /not available \(sign-in, HTTP 503\)/, failure => failure.unanswered === true);
  await refused(() => withFetch((async () => { throw new TypeError('fetch failed'); }) as typeof fetch, () => configuredReportSigner(remoteEnv('silent'))), /did not answer \(sign-in\)/, failure => failure.unanswered === true);

  // An access token the service no longer accepts is replaced once.
  const stale = await signingService({ tokens: ['token-stale', 'token-fresh'], refuse: (path, token) => (token === 'token-stale' ? 401 : null), info: { key: { status: 'enabled' }, cert: { status: 'valid', certificates: chain }, authMode: 'implicit' } });
  assert.equal((await withFetch(stale.fetch, () => configuredReportSigner(remoteEnv('stale-token'))))?.algorithm, 'rsa');
  assert.deepEqual(stale.calls.map(call => `${call.path}${call.token ? ` ${call.token}` : ''}`), ['token', 'credentials/info token-stale', 'token', 'credentials/info token-fresh']);

  // A signature that does not verify with the credential's certificate is never embedded.
  const { privateKeyPem: other } = await createReportSigningCertificate({ rsa: true, now: new Date('2026-10-01T00:00:00Z') });
  const forged = await signingService({ sign: hash => signHashWith(other, hash), info: { key: { status: 'enabled' }, cert: { status: 'valid', certificates: chain }, authMode: 'implicit' } });
  await refused(() => withFetch(forged.fetch, () => issueReportPdf(DOCUMENT, 'mission-report', { render: async () => sample(), signer: () => configuredReportSigner(remoteEnv('forged')), timestamp: null, registry: fingerprintRegistry().client, now: () => NOW })), /returned a signature that does not verify with its certificate/, failure => failure.code === 'provider_error');
});

test('a time-stamping authority stamps the signature value: the token rides as an unsigned attribute, for this signature and nonce', async () => {
  const { signer, certificate } = await testSigner();
  const queries: Buffer[] = [];
  const authority = (answer: (query: Buffer) => Response) => (async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), 'https://tsa.example-ca.test/tsr');
    assert.equal(new Headers(init?.headers).get('Content-Type'), 'application/timestamp-query');
    const query = Buffer.from(init?.body as Uint8Array);
    queries.push(query);
    return answer(query);
  }) as typeof fetch;
  const timestamp = configuredTimestamp({ TRACEGRID_REPORT_TIMESTAMP_URL: 'https://tsa.example-ca.test/tsr' });
  assert(timestamp);
  let issuedToken: Buffer | undefined, imprint: Buffer | undefined;
  const pdf = await withFetch(authority(query => { const made = timestampReply(query); issuedToken = made.token; imprint = made.imprint; return new Response(made.reply, { headers: { 'Content-Type': 'application/timestamp-reply' } }); }), () => protectPdf(sample(), { info: { title: 'Stamped' }, signer, timestamp, now: NOW }));
  const { parts } = assertCertified(pdf, certificate);
  assert.deepEqual(parts.timestampToken, issuedToken, 'the token is embedded exactly as the authority issued it');
  assert.deepEqual(imprint, createHash('sha256').update(parts.signature).digest(), 'it stamps the signature value');
  const [version, , nonce, certReq] = derChildren(queries[0], der(queries[0], 0));
  assert.equal(queries[0][version.start], 1);
  assert.equal(nonce.tag, 0x02);
  assert.deepEqual(queries[0].subarray(certReq.head, certReq.end), Buffer.of(0x01, 0x01, 0xff), 'the authority is asked for its certificate');

  // Refused, mismatched or unanswered time-stamps stop issuing.
  const stamped = (fetch: typeof globalThis.fetch) => withFetch(fetch, () => issueReportPdf(DOCUMENT, 'mission-report', { render: async () => sample(), signer: async () => signer, timestamp, registry: fingerprintRegistry().client, now: () => NOW }));
  await assert.rejects(stamped(authority(query => new Response(timestampReply(query, { status: 2 }).reply))), (error: unknown) => error instanceof RuntimeFailure && /did not grant a time-stamp \(status 2\)/.test(error.message));
  await assert.rejects(stamped(authority(query => new Response(timestampReply(query, { nonce: Buffer.from('020101', 'hex') }).reply))), (error: unknown) => error instanceof RuntimeFailure && /not for this signature/.test(error.message));
  await assert.rejects(stamped(authority(() => new Response('<html>', { status: 200 }))), (error: unknown) => error instanceof RuntimeFailure && /unreadable reply/.test(error.message));
  await assert.rejects(stamped(authority(() => new Response('', { status: 502 }))), (error: unknown) => error instanceof RuntimeFailure && error.unanswered === true && /not available \(HTTP 502\)/.test(error.message));
  await assert.rejects(stamped(authority(() => new Response('', { status: 403 }))), (error: unknown) => error instanceof RuntimeFailure && error.code === 'not_configured' && /refused the request \(HTTP 403\)\. Check TRACEGRID_REPORT_TIMESTAMP_URL/.test(error.message));
  // A document without a signature has nothing to stamp; a malformed address stops issuing before anything is printed.
  let asked = 0;
  await withFetch((async () => { asked++; return new Response(''); }) as typeof fetch, () => issueReportPdf(DOCUMENT, 'mission-report', { render: async () => sample(), signer: async () => null, timestamp, registry: fingerprintRegistry().client, now: () => NOW }));
  assert.equal(asked, 0);
  assert.throws(() => configuredTimestamp({ TRACEGRID_REPORT_TIMESTAMP_URL: 'ftp://tsa.example-ca.test' }), (error: unknown) => error instanceof RuntimeFailure && error.code === 'not_configured' && /must be the http or https address of an RFC 3161 time-stamping authority/.test(error.message));
  assert.equal(configuredTimestamp({}), null);
});

test('a document composed by its user says so in the PDF, and printing allows no active content', async () => {
  const printed: string[] = [];
  const registry = fingerprintRegistry();
  const issued = await issueReportPdf({ ...DOCUMENT, documentId: 'TG-1111-2222-3333' }, 'writing-studio', { render: async document => { printed.push(document); return sample(); }, signer: async () => null, registry: registry.client, now: () => NOW });
  const notice = /<footer data-tracegrid-issue[^>]*>TraceGrid document TG-1111-2222-3333\. Writing Studio document composed by a TraceGrid user and issued by TraceGrid on 2026-10-14 \(UTC\)\. TraceGrid certifies only that this file is unchanged since it was issued, not its content\. Not an official DoW or IC product\. Verify this file at https:\/\/tracegrid\.ai\/verify\.<\/footer><\/body>/;
  assert.match(printed[0], notice);
  // Its own colors keep it legible on any paper, and a short form sits at the foot of every page, a full-bleed cover included.
  assert.match(printed[0], /<footer data-tracegrid-issue style="[^"]*border:1px solid #8a8a8a;background:#fff;color:#222;/);
  // The cover's note is pinned to the foot of its first page, wherever the cover's own content ends.
  assert.match(printed[0], /<style>@page\{@bottom-center\{content:"TraceGrid document TG-1111-2222-3333 · Composed by a TraceGrid user; TraceGrid certifies only that this file is unchanged · Verify at tracegrid\.ai\/verify";[^}]*background:#fff[^}]*\}\}\.export-cover\{position:relative\}\.export-cover::after\{content:"TraceGrid document TG-1111-2222-3333 · Composed by a TraceGrid user;[^"]*";position:absolute;left:12mm;right:12mm;top:266mm;[^}]*\}<\/style><\/head>/);
  const { fileKey, trailer } = openWithEmptyPassword(issued.pdf);
  const info = objectText(issued.pdf, Number(/\/Info (\d+) 0 R/.exec(trailer)![1]));
  assert.equal(decrypt(fileKey, hexString(info, 'Subject')).toString('latin1'), 'Writing Studio document composed by a TraceGrid user; TraceGrid certifies only that the file is unchanged');
  assert.deepEqual(await verifyReportPdf(issued.pdf, { registry: registry.client }), { genuine: true, fingerprint: issued.fingerprint, documentId: 'TG-1111-2222-3333', surface: 'writing-studio', issuedAt: '2026-10-14 12:34:56', signed: false, userWritten: true });
  assert.equal(printable('<html><HEAD lang="x"><title>t</title></HEAD><body><img loading="lazy" src="https://example.com/a.jpg"><img src="b.png" loading=\'lazy\' alt=""></body></html>'),
    '<html><HEAD lang="x"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https: http:; style-src \'unsafe-inline\'; font-src data:; base-uri \'none\'; form-action \'none\'"><title>t</title></HEAD><body><img src="https://example.com/a.jpg"><img src="b.png" alt=""></body></html>');
  // A TraceGrid-generated document carries the frame's own statement; its pages carry only its ID and where to check it.
  const generated = await (async () => { const seen: string[] = []; await issueReportPdf(DOCUMENT, 'mission-report', { render: async document => { seen.push(document); return sample(); }, signer: async () => null, registry: fingerprintRegistry().client, now: () => NOW }); return seen[0]; })();
  assert.match(generated, /@bottom-center\{content:"TraceGrid document TG-AAAA-BBBB-CCCC · Verify at tracegrid\.ai\/verify";/);
  assert.doesNotMatch(generated, /data-tracegrid-issue|Composed by a TraceGrid user/);
  // The note is a CSS string: nothing in a document ID can end the style element or add markup.
  const hostile = pageNote('mission-report', 'TG-"};</style><script>alert(1)</script>');
  assert.equal(hostile.indexOf('</style>'), hostile.length - '</style>'.length);
  assert.doesNotMatch(hostile, /<script|(?<!\\)"\}/);
});

test('bodies are read with a cap, and malformed cross-reference tables fail instead of hanging', async () => {
  const stream = (...chunks: number[]) => new ReadableStream<Uint8Array>({ start(controller) { for (const size of chunks) controller.enqueue(new Uint8Array(size).fill(7)); controller.close(); } });
  assert.equal((await readCapped(stream(400, 600), 1_000))?.length, 1_000);
  assert.equal(await readCapped(stream(400, 601), 1_000), null);
  assert.equal((await readCapped(null, 10))?.length, 0);
  // A declared length within the cap is read into one buffer; a body that runs past it is still capped.
  assert.equal((await readCapped(stream(400, 600), 1_000, { length: 1_000 }))?.length, 1_000);
  assert.equal((await readCapped(stream(400, 300), 1_000, { length: 1_000 }))?.length, 700);
  assert.equal((await readCapped(stream(400, 600), 1_000, { length: 500 }))?.length, 1_000);
  assert.equal(await readCapped(stream(400, 700), 1_000, { length: 500 }), null);
  // A body that stalls gives its caller back when the signal ends the read.
  const stalled = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(10)); } });
  await assert.rejects(readCapped(stalled, 1_000, { signal: stopAfter(30) }), (error: unknown) => error instanceof Error && error.name === 'TimeoutError');
  const text = latin1(sample());
  await assert.rejects(protectPdf(bytes(text.replace(/xref\n0 7\n/, 'xref\n0 7\n]')), { info: { title: 'Bad' } }), /Invalid cross-reference/);
  await assert.rejects(protectPdf(bytes(text.replace(/xref\n0 7\n/, 'xref\n0 7\n0000000000 65535 f \n)')), { info: { title: 'Bad' } }), /Invalid cross-reference/);
});

test('issued PDFs travel with their identity, shown inline and never cached', async () => {
  const headers = pdfHeaders({ pdf: sample(), filename: 'Gulf shipping — brief.pdf', documentId: 'TG-AAAA-BBBB-CCCC', title: 'Gulf shipping — brief', fingerprint: 'f', signed: true });
  assert.equal(headers['Content-Type'], 'application/pdf');
  assert.equal(headers['Cache-Control'], 'private, no-store');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['Content-Disposition'], 'inline; filename="Gulf-shipping-brief.pdf"; filename*=UTF-8\'\'Gulf%20shipping%20%E2%80%94%20brief.pdf');
  assert.equal(headers['X-TraceGrid-Document'], 'TG-AAAA-BBBB-CCCC');
  assert.equal(decodeURIComponent(headers['X-TraceGrid-Title']), 'Gulf shipping — brief');
  assert.equal(headers['X-TraceGrid-Signed'], '1');
  const id = await documentIdFor({ kind: 'grid-media-review', title: 'Clip' });
  assert.match(id, /^TG-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(await documentIdFor({ kind: 'grid-media-review', title: 'Clip' }), id);
  assert.notEqual(await documentIdFor({ kind: 'grid-media-review', title: 'Clip 2' }), id);
  const large = new Uint8Array(70_000).map((_, index) => index % 251);
  assert.deepEqual(Buffer.from(pdfBase64(large), 'base64'), Buffer.from(large));
});

/* ---------- documents composed in the browser ---------- */

test('documents composed in the browser are laid out on the server from their content only', () => {
  // The retired Intelligence Information Report compose kind is no longer accepted; its surface stays only for verification.
  assert.throws(() => composeSchema.parse({ kind: 'intelligence-information-report', title: 'IIR', text: 'x' }));
  assert.throws(() => composeSchema.parse({ kind: 'grid-media-review', title: 'Review', blocks: [] }));
  assert.throws(() => composeSchema.parse({ kind: 'word', title: 'x', text: 'x' }));

  const review = composedDocument(composeSchema.parse({ kind: 'grid-media-review', title: 'Clip', blocks: [{ label: 'Transcript', text: 'Hello', monospace: true }, { text: 'Note' }] }));
  assert.equal(COMPOSE_SURFACE['grid-media-review'], 'grid-media-review');
  assert(review.document.includes('<h1>Clip</h1><h2>Transcript</h2><pre>Hello</pre><div class="block">Note</div>'));

  const studio = composeSchema.parse({ kind: 'writing-studio', report: { title: 'Board memo', content: '# Heading\n\n<script>alert(1)</script> text', sources: ['https://example.com/a'], unexpected: 'dropped' } });
  assert(studio.kind === 'writing-studio' && !('unexpected' in studio.report));
  assert.equal(COMPOSE_SURFACE['writing-studio'], 'writing-studio');
  const studioDocument = composedDocument(studio);
  assert.equal(studioDocument.filename, 'board-memo');
  assert.equal(studioDocument.title, 'Board memo');
  assert.doesNotMatch(studioDocument.document, /<script|window\.print/i, 'no scripts or print toolbar in an issued document');
  assert(studioDocument.document.includes('<style>.export-cover{page:auto}@page :first{margin:0;@top-center{content:none;background:transparent}@bottom-left{content:none}@bottom-right{content:none}}</style></head>'), 'the cover prints as the first page, without the running header and footer');
  assert(studioDocument.document.includes('&lt;script&gt;'));
});

test('a long run checks before it starts that TraceGrid can issue its report, the certificate still valid when it ends', async () => {
  const names = ['NOCODEBACKEND_API_KEY', 'NCB_SECRET_KEY', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_BROWSER_RUN_TOKEN', 'CUSTOM_JS_API_KEY', 'CUSTOMJS_API_KEY'] as const;
  const saved = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    for (const name of names) delete process.env[name];
    const { setJournalDatabaseForTests } = await import('../lib/tracegrid/runtime/journal-db');
    const { openJournalSqlite } = await import('./journal-sqlite');
    setJournalDatabaseForTests(null);
    assert.match(await reportIssuingProblem() ?? '', /journal database is not configured/);
    process.env.NOCODEBACKEND_API_KEY = 'ncb-test-secret';
    assert.match(await reportIssuingProblem() ?? '', /journal database is not configured/, 'a NoCodeBackend key does not configure the journal');
    delete process.env.NOCODEBACKEND_API_KEY;
    const opened = openJournalSqlite();
    setJournalDatabaseForTests(opened.adapter);
    try {
    assert.match(await reportIssuingProblem() ?? '', /Cloudflare Browser Run, which prints TraceGrid documents, is not configured/);
    process.env.CUSTOM_JS_API_KEY = 'customjs-test-key';
    assert.equal(await reportIssuingProblem(), null, 'CustomJS can print when Browser Run is not configured');
    delete process.env.CUSTOM_JS_API_KEY;
    process.env.CLOUDFLARE_ACCOUNT_ID = 'account-1'; process.env.CLOUDFLARE_BROWSER_RUN_TOKEN = 'browser-run-test-token';
    const { signer } = await testSigner();
    assert.equal(await reportIssuingProblem({ signer: async () => null }), null, 'without a certificate, documents are locked and fingerprinted');
    assert.equal(await reportIssuingProblem({ signer: async () => signer, now: new Date('2026-10-14T00:00:00Z') }), null);
    assert.match(await reportIssuingProblem({ signer: async () => signer, now: new Date('2030-01-01T00:00:00Z') }) ?? '', /^The TraceGrid signing certificate is not valid on 2030-01-01 \(valid from 2026-10-01 to 2029-09-30\)\.$/);
    assert.equal(await reportIssuingProblem({ signer: async () => signer, now: new Date('2029-09-29T23:50:00Z'), until: new Date('2029-09-30T00:05:00Z') }), 'The TraceGrid signing certificate expires at 2029-09-30 00:00 UTC, before a run starting now would issue its report. Renew it first.', 'a run that would end after the certificate expires does not start');
    assert.match(await reportIssuingProblem({ signer: async () => { throw new RuntimeFailure('not_configured', 'The TraceGrid signing certificate is configured but could not be used. No document was issued.', 503); } }) ?? '', /^The TraceGrid signing certificate is configured but could not be used\.$/);
    } finally { setJournalDatabaseForTests(undefined); opened.db.close(); }
  } finally { for (const name of names) if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
});

test('anyone can check a document; each network checks one at a time, and a stalled upload gives its place back', async () => {
  const check = (address: string, body: BodyInit, signal?: AbortSignal) => verifyPost(new Request('https://tracegrid.ai/api/reports/verify', { method: 'POST', headers: { 'cf-connecting-ip': address, 'content-type': 'application/pdf' }, body, signal, duplex: 'half' } as RequestInit));
  const upload = new AbortController();
  const stalled = check('2001:db8:1:2::10', new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes('%PDF-1.7\n')); } }), upload.signal);
  await new Promise(resolve => setTimeout(resolve, 20));
  // Another address in the same IPv6 /64 is the same network, and waits; another network is checked.
  const busy = await check('2001:0db8:0001:0002:0000:0000:0000:0099', sample());
  assert.equal(busy.status, 429);
  assert.match((await busy.json()).error.message, /A document from your network is still being checked/);
  const other = await check('198.51.100.7', sample());
  assert.equal(other.status, 200);
  assert.deepEqual(await other.json(), { genuine: false, fingerprint: createHash('sha256').update(sample()).digest('hex') });
  // The stalled upload ends without an answer and gives the network its place back.
  upload.abort();
  const ended = await stalled;
  assert.equal(ended.status, 408);
  assert.match((await ended.json()).error.message, /did not finish uploading in time/);
  assert.equal((await check('2001:db8:1:2::77', sample())).status, 200);
  const notPdf = await check('198.51.100.8', 'hello');
  assert.equal(notPdf.status, 400);
  // Attempts turned away while the network's check runs do not use up its allowance.
  const holding = new AbortController();
  const held = check('203.0.113.5', new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes('%PDF-1.7\n')); } }), holding.signal);
  await new Promise(resolve => setTimeout(resolve, 20));
  for (let attempt = 0; attempt < 31; attempt++) assert.equal((await check('203.0.113.5', sample())).status, 429);
  holding.abort(); await held;
  assert.equal((await check('203.0.113.5', sample())).status, 200);
});

test('the signing certificate script never pairs a new key with an earlier certificate', () => {
  const script = join(ROOT, 'scripts/create-report-signing-certificate.mjs');
  const taken = mkdtempSync(join(tmpdir(), 'tracegrid-signing-')), fresh = mkdtempSync(join(tmpdir(), 'tracegrid-signing-'));
  try {
    writeFileSync(join(taken, 'report-signing-certificate.pem'), 'an earlier certificate');
    const refused = spawnSync(process.execPath, [script, '--out', taken], { encoding: 'utf8' });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /already exists/);
    assert.deepEqual(readdirSync(taken), ['report-signing-certificate.pem'], 'no key is written beside an earlier certificate');
    const created = spawnSync(process.execPath, [script, '--out', fresh, '--days', '30'], { encoding: 'utf8' });
    assert.equal(created.status, 0, created.stderr);
    assert.deepEqual(readdirSync(fresh).sort(), ['report-signing-certificate.pem', 'report-signing-key.pem']);
    assert.equal(statSync(join(fresh, 'report-signing-key.pem')).mode & 0o777, 0o600);
    assert.doesNotMatch(created.stdout, /BEGIN PRIVATE KEY/, 'the key never reaches the console');
    const inside = spawnSync(process.execPath, [script, '--out', join(ROOT, 'tmp-signing')], { encoding: 'utf8' });
    assert.equal(inside.status, 1);
    assert.match(inside.stderr, /must not be written inside the repository/);
  } finally { rmSync(taken, { recursive: true, force: true }); rmSync(fresh, { recursive: true, force: true }); }
});

test('a report TraceGrid generates carries its footer on every page, with the document ID and where to verify it', () => {
  // Owner direction, 2026-10-15: "ensure that every page has the footer currently only found on the last page".
  const article = '<article class="t0123abcd" lang="en" data-document="TG-AAAA-BBBB-CCCC" data-page-footer="PORT REPORTS • COMMANDER&#39;S EXECUTIVE BRIEF • 15 OCTOBER 2026" data-page-mark="TraceGrid Report Standard © 2026 TraceGrid · Proprietary presentation format">';
  const footer = runningFooter(`<!doctype html><html><head></head><body>${article}<main></main></article></body></html>`);
  assert.deepEqual(footer, { title: 'PORT REPORTS • COMMANDER\'S EXECUTIVE BRIEF • 15 OCTOBER 2026', mark: 'TraceGrid Report Standard © 2026 TraceGrid · Proprietary presentation format' });
  const note = pageNote('information-domain', 'TG-AAAA-BBBB-CCCC', 'letter', footer);
  assert.match(note, /@bottom-center\{content:"PORT REPORTS • COMMANDER'S EXECUTIVE BRIEF • 15 OCTOBER 2026" "\\A " "TraceGrid document TG-AAAA-BBBB-CCCC · Verify at tracegrid\.ai\/verify · TraceGrid Report Standard © 2026 TraceGrid · Proprietary presentation format";[^}]*white-space:pre-wrap/);
  // Without a running footer the note is as before; a document its user composed never takes one; hostile text stays inside its string.
  assert.equal(pageNote('information-domain', 'TG-AAAA-BBBB-CCCC'), pageNote('information-domain', 'TG-AAAA-BBBB-CCCC', 'letter', null));
  assert.doesNotMatch(pageNote('writing-studio', 'TG-AAAA-BBBB-CCCC', 'letter', footer), /PORT REPORTS/);
  assert.equal(runningFooter('<article data-page-footer="X" data-page-mark="Y">'), null, 'only the Report Standard article, with its document ID, carries one');
  const hostile = pageNote('mission-report', 'TG-AAAA-BBBB-CCCC', 'letter', { title: '"};</style><script>alert(1)</script>', mark: 'x' });
  assert.doesNotMatch(hostile, /<\/style><script>/);
});
