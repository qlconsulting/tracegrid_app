import 'server-only';

/*
 * TraceGrid PDF protection (TraceGrid Report Standard, hard-locked). Server-only; Web Crypto, no packages.
 *
 * Takes the single-revision PDF that Chromium prints (Cloudflare Browser Run) and issues it in one new revision:
 *   - AES-256 encryption with the standard security handler (revision 6), an empty open password and a random owner
 *     password that is never kept. Anyone can open, print and copy text; editing, annotating, form filling and page
 *     assembly are not permitted.
 *   - A certification signature (DocMDP, no changes permitted) with the TraceGrid signing certificate, when one is
 *     configured: a key in the Worker's secrets, or one a remote signing service holds. Any change to the file
 *     afterwards invalidates it. With a time-stamping authority, the signature carries an RFC 3161 time-stamp token.
 *   - TraceGrid document information: title, author, subject and the document ID.
 * Owner direction, 2026-10-14: every TraceGrid document is issued only as a protected PDF, so a rendering cannot be
 * edited and presented as TraceGrid native.
 */

export class PdfProtectionError extends Error {
  override name = 'PdfProtectionError';
}

const subtle = globalThis.crypto.subtle;
/** Bytes on their own ArrayBuffer, as Web Crypto takes them. */
type Bytes = Uint8Array<ArrayBuffer>;
const random = (length: number): Bytes => globalThis.crypto.getRandomValues(new Uint8Array(length));

/* ---------- bytes ---------- */

function concat(parts: readonly Bytes[]): Bytes {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}
const ascii = (text: string) => { const out = new Uint8Array(text.length); for (let index = 0; index < text.length; index++) out[index] = text.charCodeAt(index) & 0xff; return out; };
function latin1(bytes: Bytes, start = 0, end = bytes.length) {
  let text = '';
  for (let index = start; index < end; index += 8192) text += String.fromCharCode(...bytes.subarray(index, Math.min(end, index + 8192)));
  return text;
}
export const toHex = (bytes: Bytes) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
export async function sha256Hex(bytes: Bytes) { return toHex(new Uint8Array(await subtle.digest('SHA-256', bytes))); }

/* ---------- PDF values ---------- */

class Name { constructor(readonly raw: string) {} }
/** A string's bytes. encrypt false: the Encrypt dictionary's own strings, which are never encrypted. */
class Str { constructor(readonly bytes: Bytes, readonly encrypt = true) {} }
class Num { constructor(readonly raw: string) {} }
class Ref { constructor(readonly num: number, readonly gen: number) {} }
class Dict { constructor(readonly entries = new Map<string, Value>()) {} get(key: string) { return this.entries.get(key); } set(key: string, value: Value) { this.entries.set(key, value); return this; } }
type Value = null | boolean | Num | Name | Str | Ref | Dict | Value[];
type PdfObject = { num: number; gen: number; value: Value; stream?: Bytes };

const name = (value: string) => new Name(value);
const int = (value: number) => new Num(String(Math.trunc(value)));
const dict = (entries: Record<string, Value>) => new Dict(new Map(Object.entries(entries)));
/** A text string: PDFDocEncoding-safe ASCII as is, anything else as UTF-16BE with a byte-order mark. */
function textString(value: string, encrypt = true) {
  if (/^[\x20-\x7e]*$/.test(value)) return new Str(ascii(value), encrypt);
  const bytes = [0xfe, 0xff];
  for (let index = 0; index < value.length; index++) { const code = value.charCodeAt(index); bytes.push(code >> 8, code & 0xff); }
  return new Str(Uint8Array.from(bytes), encrypt);
}

/* ---------- parser (the subset Chromium writes: one revision, a classic cross-reference table) ---------- */

const WHITESPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

class Lexer {
  constructor(readonly data: Bytes, public pos = 0) {}
  skip() {
    const data = this.data;
    while (this.pos < data.length) {
      const byte = data[this.pos];
      if (WHITESPACE.has(byte)) this.pos++;
      else if (byte === 37) { while (this.pos < data.length && data[this.pos] !== 10 && data[this.pos] !== 13) this.pos++; }
      else break;
    }
  }
  at(text: string) { for (let index = 0; index < text.length; index++) if (this.data[this.pos + index] !== text.charCodeAt(index)) return false; return true; }
  expect(text: string) { this.skip(); if (!this.at(text)) throw new PdfProtectionError(`Expected "${text}" at byte ${this.pos}.`); this.pos += text.length; }
  token() { const start = this.pos; while (this.pos < this.data.length && !WHITESPACE.has(this.data[this.pos]) && !DELIMITER.has(this.data[this.pos])) this.pos++; return latin1(this.data, start, this.pos); }
  value(): Value {
    this.skip();
    const byte = this.data[this.pos];
    if (byte === 60 && this.data[this.pos + 1] === 60) return this.dictionary();
    if (byte === 60) return this.hex();
    if (byte === 40) return this.literal();
    if (byte === 91) {
      this.pos++;
      const items: Value[] = [];
      for (;;) { this.skip(); if (this.data[this.pos] === 93) { this.pos++; return items; } if (this.pos >= this.data.length) throw new PdfProtectionError('Unterminated array.'); items.push(this.value()); }
    }
    if (byte === 47) { this.pos++; return new Name(this.token()); }
    const token = this.token();
    if (token === 'true') return true;
    if (token === 'false') return false;
    if (token === 'null') return null;
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(token)) throw new PdfProtectionError(`Unsupported PDF token at byte ${this.pos}.`);
    if (/^\d+$/.test(token)) {
      const save = this.pos;
      this.skip();
      const generation = this.token();
      if (/^\d+$/.test(generation)) {
        this.skip();
        const after = this.data[this.pos + 1];
        if (this.data[this.pos] === 82 && (after === undefined || WHITESPACE.has(after) || DELIMITER.has(after))) { this.pos++; return new Ref(Number(token), Number(generation)); }
      }
      this.pos = save;
    }
    return new Num(token);
  }
  dictionary(): Dict {
    this.pos += 2;
    const result = new Dict();
    for (;;) {
      this.skip();
      if (this.data[this.pos] === 62 && this.data[this.pos + 1] === 62) { this.pos += 2; return result; }
      if (this.data[this.pos] !== 47) throw new PdfProtectionError(`Expected a name key at byte ${this.pos}.`);
      this.pos++;
      const key = this.token();
      result.entries.set(key, this.value());
    }
  }
  hex(): Str {
    this.pos++;
    const digits: number[] = [];
    for (;;) {
      const byte = this.data[this.pos++];
      if (byte === undefined) throw new PdfProtectionError('Unterminated hex string.');
      if (byte === 62) break;
      if (WHITESPACE.has(byte)) continue;
      const digit = parseInt(String.fromCharCode(byte), 16);
      if (Number.isNaN(digit)) throw new PdfProtectionError('Invalid hex string.');
      digits.push(digit);
    }
    if (digits.length % 2) digits.push(0);
    const bytes = new Uint8Array(digits.length / 2);
    for (let index = 0; index < bytes.length; index++) bytes[index] = digits[index * 2] * 16 + digits[index * 2 + 1];
    return new Str(bytes);
  }
  literal(): Str {
    this.pos++;
    const data = this.data, out: number[] = [];
    let depth = 1;
    while (this.pos < data.length) {
      const byte = data[this.pos++];
      if (byte === 92) {
        const next = data[this.pos++];
        if (next === 110) out.push(10); else if (next === 114) out.push(13); else if (next === 116) out.push(9);
        else if (next === 98) out.push(8); else if (next === 102) out.push(12);
        else if (next >= 48 && next <= 55) {
          let code = next - 48;
          for (let count = 0; count < 2 && data[this.pos] >= 48 && data[this.pos] <= 55; count++) code = code * 8 + data[this.pos++] - 48;
          out.push(code & 0xff);
        } else if (next === 13) { if (data[this.pos] === 10) this.pos++; }
        else if (next !== 10) out.push(next);
      } else if (byte === 40) { depth++; out.push(byte); }
      else if (byte === 41) { if (--depth === 0) return new Str(Uint8Array.from(out)); out.push(byte); }
      else if (byte === 13) { out.push(10); if (data[this.pos] === 10) this.pos++; }
      else out.push(byte);
    }
    throw new PdfProtectionError('Unterminated string.');
  }
}

type Parsed = { offsets: Map<number, { offset: number; gen: number }>; trailer: Dict; read: (num: number) => PdfObject };

/**
 * Opens a single-revision PDF with a classic cross-reference table, as Chromium writes it: the table, the trailer and a
 * reader for each object. Objects are read when they are needed and not kept, so a document is never held in memory
 * as parsed objects all at once, however many it has.
 */
function parsePdf(data: Bytes): Parsed {
  if (latin1(data, 0, 5) !== '%PDF-') throw new PdfProtectionError('The renderer did not return a PDF.');
  const tail = latin1(data, Math.max(0, data.length - 1024));
  const start = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail);
  if (!start) throw new PdfProtectionError('The PDF has no cross-reference position.');
  const lexer = new Lexer(data, Number(start[1]));
  lexer.skip();
  if (!lexer.at('xref')) throw new PdfProtectionError('Only a classic cross-reference table is supported.');
  lexer.pos += 4;
  const offsets = new Map<number, { offset: number; gen: number }>();
  for (;;) {
    lexer.skip();
    if (lexer.at('trailer')) break;
    // Every token must be what a cross-reference table holds, so malformed input fails instead of looping.
    const first = lexer.token(); lexer.skip();
    const count = lexer.token();
    if (!/^\d{1,10}$/.test(first) || !/^\d{1,8}$/.test(count)) throw new PdfProtectionError('Invalid cross-reference section.');
    for (let index = 0; index < Number(count); index++) {
      lexer.skip(); const offset = lexer.token();
      lexer.skip(); const gen = lexer.token();
      lexer.skip(); const type = lexer.token();
      if (!/^\d{1,10}$/.test(offset) || !/^\d{1,5}$/.test(gen) || (type !== 'n' && type !== 'f')) throw new PdfProtectionError('Invalid cross-reference entry.');
      if (type === 'n' && Number(offset) > 0) offsets.set(Number(first) + index, { offset: Number(offset), gen: Number(gen) });
    }
  }
  lexer.expect('trailer');
  const trailer = lexer.value();
  if (!(trailer instanceof Dict)) throw new PdfProtectionError('Invalid trailer.');
  if (trailer.get('Prev') !== undefined) throw new PdfProtectionError('A PDF with incremental updates is not supported.');
  if (trailer.get('Encrypt') !== undefined) throw new PdfProtectionError('The PDF is already encrypted.');

  const directLength = (value: Value | undefined): number => {
    if (value instanceof Num) return Number(value.raw);
    if (value instanceof Ref) { const target = read(value.num); if (target.value instanceof Num) return Number(target.value.raw); }
    throw new PdfProtectionError('A stream has no usable length.');
  };
  function read(num: number): PdfObject {
    const entry = offsets.get(num);
    if (!entry) throw new PdfProtectionError(`Object ${num} is missing.`);
    const object = new Lexer(data, entry.offset);
    object.skip();
    const found = Number(object.token()); object.skip();
    const gen = Number(object.token());
    if (found !== num) throw new PdfProtectionError(`Object ${num} is not where the cross-reference table says.`);
    object.expect('obj');
    const value = object.value();
    object.skip();
    let stream: Bytes | undefined;
    if (object.at('stream')) {
      object.pos += 6;
      if (data[object.pos] === 13) object.pos++;
      if (data[object.pos] === 10) object.pos++;
      if (!(value instanceof Dict)) throw new PdfProtectionError('A stream without a dictionary.');
      const length = directLength(value.get('Length'));
      // A view, not a copy: the printed file stays in memory once while it is protected.
      stream = data.subarray(object.pos, object.pos + length);
      object.pos += length;
      object.expect('endstream');
    }
    object.expect('endobj');
    return { num, gen, value, stream };
  }
  return { offsets, trailer, read };
}

/* ---------- AES-256 (standard security handler, revision 6) ---------- */

/** AES-CBC without padding, for inputs that are a whole number of blocks: Web Crypto pads, so the extra block is dropped. */
async function aesCbcNoPad(key: Bytes, iv: Bytes, data: Bytes) {
  const imported = await subtle.importKey('raw', key, 'AES-CBC', false, ['encrypt']);
  return new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv }, imported, data)).slice(0, data.length);
}

/** ISO 32000-2 algorithm 2.B: the revision 6 password hash. */
async function hash2B(password: Bytes, salt: Bytes, userKey: Bytes) {
  let key = new Uint8Array(await subtle.digest('SHA-256', concat([password, salt, userKey])));
  let encrypted = new Uint8Array(0);
  for (let round = 0; round < 64 || encrypted[encrypted.length - 1] > round - 32; round++) {
    const block = concat([password, key, userKey]);
    const repeated = new Uint8Array(block.length * 64);
    for (let index = 0; index < 64; index++) repeated.set(block, index * block.length);
    encrypted = await aesCbcNoPad(key.slice(0, 16), key.slice(16, 32), repeated);
    let sum = 0;
    for (let index = 0; index < 16; index++) sum += encrypted[index];
    key = new Uint8Array(await subtle.digest((['SHA-256', 'SHA-384', 'SHA-512'] as const)[sum % 3], encrypted));
  }
  return key.slice(0, 32);
}

/**
 * Print (bit 3) and high-quality print (bit 12), copy (bit 5) and accessibility extraction (bit 10) allowed; modify
 * (bit 4), annotate (bit 6), fill forms (bit 9) and assemble (bit 11) not; reserved bits 7, 8 and 13–32 set.
 */
export const REPORT_PERMISSIONS = (0xfffff000 | 0x80 | 0x40 | 0x800 | 0x200 | 0x10 | 0x4) | 0;

type Security = { fileKey: Bytes; encrypt: Dict };
async function security(): Promise<Security> {
  const fileKey = random(32), user = new Uint8Array(0), owner = random(32);
  const userValidation = random(8), userKeySalt = random(8), ownerValidation = random(8), ownerKeySalt = random(8);
  const U = concat([await hash2B(user, userValidation, new Uint8Array(0)), userValidation, userKeySalt]);
  const UE = await aesCbcNoPad(await hash2B(user, userKeySalt, new Uint8Array(0)), new Uint8Array(16), fileKey);
  const O = concat([await hash2B(owner, ownerValidation, U), ownerValidation, ownerKeySalt]);
  const OE = await aesCbcNoPad(await hash2B(owner, ownerKeySalt, U), new Uint8Array(16), fileKey);
  const perms = new Uint8Array(16);
  new DataView(perms.buffer).setInt32(0, REPORT_PERMISSIONS, true);
  perms.set([0xff, 0xff, 0xff, 0xff, 0x54, 0x61, 0x64, 0x62], 4);
  perms.set(random(4), 12);
  const Perms = await aesCbcNoPad(fileKey, new Uint8Array(16), perms);
  const encrypt = dict({
    Filter: name('Standard'), V: int(5), R: int(6), Length: int(256),
    CF: dict({ StdCF: dict({ AuthEvent: name('DocOpen'), CFM: name('AESV3'), Length: int(32) }) }),
    StmF: name('StdCF'), StrF: name('StdCF'),
    O: new Str(O, false), U: new Str(U, false), OE: new Str(OE, false), UE: new Str(UE, false),
    P: int(REPORT_PERMISSIONS), Perms: new Str(Perms, false), EncryptMetadata: true,
  });
  return { fileKey, encrypt };
}

/* ---------- writer ---------- */

async function encryptBytes(key: CryptoKey, data: Bytes) {
  const iv = random(16);
  return concat([iv, new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv }, key, data))]);
}

async function serialize(value: Value, key: CryptoKey): Promise<string> {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof Num) return value.raw;
  if (value instanceof Name) return `/${value.raw}`;
  if (value instanceof Ref) return `${value.num} ${value.gen} R`;
  if (value instanceof Str) return `<${toHex(value.encrypt ? await encryptBytes(key, value.bytes) : value.bytes)}>`;
  if (Array.isArray(value)) { const items: string[] = []; for (const item of value) items.push(await serialize(item, key)); return `[${items.join(' ')}]`; }
  const entries: string[] = [];
  for (const [entryKey, entry] of value.entries) entries.push(`/${entryKey} ${await serialize(entry, key)}`);
  return `<<${entries.join('\n')}>>`;
}

/* ---------- DER and CMS ---------- */

function tlv(tag: number, content: Bytes) {
  const length = content.length;
  const head: number[] = [tag];
  if (length < 0x80) head.push(length);
  else { const bytes: number[] = []; for (let value = length; value > 0; value = Math.floor(value / 256)) bytes.unshift(value & 0xff); head.push(0x80 | bytes.length, ...bytes); }
  return concat([Uint8Array.from(head), content]);
}
const seq = (...parts: Bytes[]) => tlv(0x30, concat(parts));
function compareDer(a: Bytes, b: Bytes) {
  for (let index = 0; index < Math.max(a.length, b.length); index++) { const x = a[index] ?? 0, y = b[index] ?? 0; if (x !== y) return x - y; }
  return 0;
}
/** DER SET OF: elements sorted by their encodings. */
const setOf = (...parts: Bytes[]) => tlv(0x31, concat([...parts].sort(compareDer)));
function oid(dotted: string) {
  const arcs = dotted.split('.').map(Number), bytes: number[] = [arcs[0] * 40 + arcs[1]];
  for (const arc of arcs.slice(2)) { const chunk: number[] = [arc & 0x7f]; for (let value = Math.floor(arc / 128); value > 0; value = Math.floor(value / 128)) chunk.unshift((value & 0x7f) | 0x80); bytes.push(...chunk); }
  return tlv(0x06, Uint8Array.from(bytes));
}
function integer(bytes: Bytes) {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0 && bytes[start + 1] < 0x80) start++;
  const value = bytes.slice(start);
  return tlv(0x02, value[0] >= 0x80 ? concat([Uint8Array.of(0), value]) : value);
}
const small = (value: number) => integer(Uint8Array.of(value));
const octets = (bytes: Bytes) => tlv(0x04, bytes);
const NULL = Uint8Array.of(0x05, 0x00);
function utcTime(date: Date) {
  const two = (value: number) => String(value).padStart(2, '0');
  return tlv(0x17, ascii(`${two(date.getUTCFullYear() % 100)}${two(date.getUTCMonth() + 1)}${two(date.getUTCDate())}${two(date.getUTCHours())}${two(date.getUTCMinutes())}${two(date.getUTCSeconds())}Z`));
}

/** One DER element: offset is where its header begins, start and end bound its content. */
type Tlv = { tag: number; offset: number; start: number; end: number; next: number };
function readTlv(data: Bytes, offset: number): Tlv {
  const tag = data[offset];
  let length = data[offset + 1], start = offset + 2;
  if (length & 0x80) { const count = length & 0x7f; length = 0; for (let index = 0; index < count; index++) length = length * 256 + data[start + index]; start += count; }
  if (tag === undefined || start + length > data.length) throw new PdfProtectionError('Malformed DER.');
  return { tag, offset, start, end: start + length, next: start + length };
}
const raw = (data: Bytes, item: Tlv) => data.slice(item.offset, item.end);
function children(data: Bytes, parent: Tlv) {
  const items: Tlv[] = [];
  for (let offset = parent.start; offset < parent.end;) { const item = readTlv(data, offset); items.push(item); offset = item.next; }
  return items;
}
function decodeOid(data: Bytes, item: Tlv) {
  const bytes = data.subarray(item.start, item.end), arcs = [Math.floor(bytes[0] / 40), bytes[0] % 40];
  let value = 0;
  for (const byte of bytes.subarray(1)) { value = value * 128 + (byte & 0x7f); if (!(byte & 0x80)) { arcs.push(value); value = 0; } }
  return arcs.join('.');
}
function pemBlocks(pem: string, label: string) {
  const blocks: Bytes[] = [];
  for (const match of pem.matchAll(new RegExp(`-----BEGIN ${label}-----([\\s\\S]*?)-----END ${label}-----`, 'g'))) {
    let binary: string;
    try { binary = atob(match[1].replace(/\s+/g, '')); } catch { throw new PdfProtectionError(`The signing ${label === 'CERTIFICATE' ? 'certificate' : 'key'} is not valid PEM.`); }
    blocks.push(ascii(binary));
  }
  return blocks;
}

const OID = {
  data: '1.2.840.113549.1.7.1', signedData: '1.2.840.113549.1.7.2', sha256: '2.16.840.1.101.3.4.2.1',
  rsa: '1.2.840.113549.1.1.1', ecPublicKey: '1.2.840.10045.2.1', ecdsaSha256: '1.2.840.10045.4.3.2', p256: '1.2.840.10045.3.1.7', p384: '1.3.132.0.34',
  contentType: '1.2.840.113549.1.9.3', messageDigest: '1.2.840.113549.1.9.4', signingTime: '1.2.840.113549.1.9.5', signingCertificateV2: '1.2.840.113549.1.9.16.2.47',
  timeStampToken: '1.2.840.113549.1.9.16.2.14', tstInfo: '1.2.840.113549.1.9.16.1.4',
};

/**
 * A signing certificate, its chain, and the key that signs with it: one from the Worker's secrets (loadReportSigner)
 * or one a remote signing service holds (signerFromChain). `sign` returns the signature of the DER-encoded signed
 * attributes: SHA-256 with RSA (PKCS#1 v1.5), or ECDSA with SHA-256 as a DER sequence.
 */
export type ReportSigner = { certificates: Bytes[]; algorithm: 'rsa' | 'ecdsa'; issuer: Bytes; serial: Bytes; subject: string; notBefore: Date; notAfter: Date; sign: (signedAttributes: Bytes, signal?: AbortSignal) => Promise<Bytes> };
/** An RFC 3161 time-stamp token for a signature value, from a time-stamping authority. */
export type Timestamp = (signature: Bytes, signal?: AbortSignal) => Promise<Bytes>;
type Certificate = { der: Bytes; serial: Bytes; issuer: Bytes; subject: string; spki: Bytes; notBefore: Date; notAfter: Date; keyUsage: number | null };

function certificateTime(data: Bytes, item: Tlv): Date {
  const text = latin1(data, item.start, item.end);
  const match = item.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(text) : item.tag === 0x18 ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(text) : null;
  if (!match) throw new PdfProtectionError('The signing certificate has an unreadable validity period.');
  const year = item.tag === 0x17 ? (Number(match[1]) >= 50 ? 1900 : 2000) + Number(match[1]) : Number(match[1]);
  return new Date(Date.UTC(year, Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6])));
}
/** The fields of an X.509 certificate that signing needs: serial, issuer, subject, public key, validity and key usage. */
function parseCertificate(der: Bytes): Certificate {
  try {
    // TBSCertificate: [0] version (optional), serialNumber, signature, issuer, validity, subject, subjectPublicKeyInfo, … [3] extensions
    const fields = children(der, children(der, readTlv(der, 0))[0]);
    const at = fields[0].tag === 0xa0 ? 1 : 0;
    if ([0x02, 0x30, 0x30, 0x30, 0x30, 0x30].some((tag, index) => fields[at + index]?.tag !== tag)) throw new PdfProtectionError('The signing certificate is malformed.');
    const [notBefore, notAfter] = children(der, fields[at + 3]).map(item => certificateTime(der, item));
    let keyUsage: number | null = null;
    const extensions = fields.find(item => item.tag === 0xa3);
    if (extensions) for (const extension of children(der, children(der, extensions)[0])) {
      const parts = children(der, extension);
      if (decodeOid(der, parts[0]) !== '2.5.29.15') continue;
      // keyUsage: an OCTET STRING holding a BIT STRING; its first byte after the unused-bit count holds digitalSignature (0x80) and nonRepudiation (0x40).
      const bits = readTlv(der, parts[parts.length - 1].start);
      keyUsage = der[bits.start + 1] ?? 0;
    }
    return { der, serial: raw(der, fields[at]), issuer: raw(der, fields[at + 2]), subject: commonName(der, fields[at + 4]) ?? 'TraceGrid', spki: raw(der, fields[at + 5]), notBefore, notAfter, keyUsage };
  } catch (error) {
    if (error instanceof PdfProtectionError) throw error;
    throw new PdfProtectionError('The signing certificate is malformed.');
  }
}

/**
 * The TraceGrid signing certificate (PEM; its chain may follow in any order) and its unencrypted PKCS#8 private key (RSA,
 * or ECDSA P-256 or P-384). The certificate used is the one whose public key matches the private key, and it must allow
 * signing; the caller checks its validity period at the time of each issue.
 */
export async function loadReportSigner(certificatePem: string, privateKeyPem: string): Promise<ReportSigner> {
  if (/-----BEGIN (?:EC|RSA|ENCRYPTED) PRIVATE KEY-----/.test(privateKeyPem)) throw new PdfProtectionError('The signing key must be an unencrypted PKCS#8 PEM ("BEGIN PRIVATE KEY"). Convert it with: openssl pkcs8 -topk8 -nocrypt -in <key file>.');
  const certificates = pemBlocks(certificatePem, 'CERTIFICATE').map(parseCertificate);
  const [keyDer] = pemBlocks(privateKeyPem, 'PRIVATE KEY');
  if (!certificates.length || !keyDer) throw new PdfProtectionError('The signing certificate or its PKCS#8 private key is missing.');
  let keyOid = '', curve = '';
  try {
    const algorithm = children(keyDer, children(keyDer, readTlv(keyDer, 0))[1]);
    keyOid = decodeOid(keyDer, algorithm[0]);
    curve = algorithm[1] && algorithm[1].tag === 0x06 ? decodeOid(keyDer, algorithm[1]) : '';
  } catch { throw new PdfProtectionError('The signing key must be an unencrypted PKCS#8 PEM ("BEGIN PRIVATE KEY").'); }
  let kind: 'rsa' | 'ecdsa', importAs: RsaHashedImportParams | EcKeyImportParams, signAs: AlgorithmIdentifier | EcdsaParams;
  if (keyOid === OID.rsa) { kind = 'rsa'; importAs = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }; signAs = { name: 'RSASSA-PKCS1-v1_5' }; }
  else if (keyOid === OID.ecPublicKey) {
    const namedCurve = curve === OID.p256 ? 'P-256' : curve === OID.p384 ? 'P-384' : '';
    if (!namedCurve) throw new PdfProtectionError('The signing key uses an unsupported curve; use P-256 or P-384.');
    kind = 'ecdsa'; importAs = { name: 'ECDSA', namedCurve }; signAs = { name: 'ECDSA', hash: 'SHA-256' };
  } else throw new PdfProtectionError('The signing key must be RSA or ECDSA.');
  const key = await subtle.importKey('pkcs8', keyDer, importAs, false, ['sign']);
  // The certificate that belongs to this key verifies what the key signs.
  const probe = ascii('TraceGrid signing certificate check');
  const signature = new Uint8Array(await subtle.sign(signAs, key, probe));
  let leaf: Certificate | undefined;
  for (const certificate of certificates) {
    try {
      const publicKey = await subtle.importKey('spki', certificate.spki, importAs, false, ['verify']);
      if (await subtle.verify(signAs, publicKey, signature, probe)) { leaf = certificate; break; }
    } catch { /* a certificate for another key type or curve */ }
  }
  if (!leaf) throw new PdfProtectionError('The signing certificate does not match its private key.');
  if (leaf.keyUsage !== null && !(leaf.keyUsage & 0xc0)) throw new PdfProtectionError('The signing certificate does not allow document signing (key usage).');
  const sign = async (data: Bytes) => { const value = new Uint8Array(await subtle.sign(signAs, key, data)); return kind === 'rsa' ? value : ecdsaDer(value); };
  return { certificates: [leaf.der, ...certificates.filter(certificate => certificate !== leaf).map(certificate => certificate.der)], algorithm: kind, issuer: leaf.issuer, serial: leaf.serial, subject: leaf.subject, notBefore: leaf.notBefore, notAfter: leaf.notAfter, sign };
}

/** The key a certificate carries, as Web Crypto imports it to verify: RSA, or ECDSA on P-256 or P-384. */
function certificateKey(spki: Bytes): { kind: 'rsa'; importAs: RsaHashedImportParams } | { kind: 'ecdsa'; importAs: EcKeyImportParams; size: number } {
  try {
    const [algorithm] = children(spki, readTlv(spki, 0));
    const [id, parameters] = children(spki, algorithm);
    const type = decodeOid(spki, id), curve = parameters?.tag === 0x06 ? decodeOid(spki, parameters) : '';
    if (type === OID.rsa) return { kind: 'rsa', importAs: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } };
    if (type === OID.ecPublicKey && curve === OID.p256) return { kind: 'ecdsa', importAs: { name: 'ECDSA', namedCurve: 'P-256' }, size: 32 };
    if (type === OID.ecPublicKey && curve === OID.p384) return { kind: 'ecdsa', importAs: { name: 'ECDSA', namedCurve: 'P-384' }, size: 48 };
  } catch { /* reported below */ }
  throw new PdfProtectionError('The signing certificate must carry an RSA key or an ECDSA key on P-256 or P-384.');
}
/** An ECDSA signature as CMS carries it, a DER sequence of r and s, whether it came as DER or as r and s side by side. */
function ecdsaDer(signature: Bytes): Bytes {
  try {
    const sequence = readTlv(signature, 0), parts = children(signature, sequence);
    if (sequence.tag === 0x30 && sequence.end === signature.length && parts.length === 2 && parts.every(part => part.tag === 0x02)) return signature;
  } catch { /* not DER: r and s side by side */ }
  if (signature.length !== 64 && signature.length !== 96) throw new PdfProtectionError('The signing service returned an ECDSA signature in an unknown form.');
  const half = signature.length / 2;
  return seq(integer(signature.slice(0, half)), integer(signature.slice(half)));
}
/** r and s side by side, each `size` bytes, as Web Crypto verifies an ECDSA signature. */
function ecdsaPlain(der: Bytes, size: number): Bytes {
  const out = new Uint8Array(size * 2);
  children(der, readTlv(der, 0)).forEach((part, index) => {
    const value = der.subarray(part.start, part.end).subarray(Math.max(0, part.end - part.start - size));
    out.set(value, index * size + size - value.length);
  });
  return out;
}

/**
 * A signer whose key a remote signing service holds, from the certificate chain the service returns (the signing
 * certificate first). Every signature the service returns is checked with that certificate before it is used, so a
 * signature that does not belong to it is never embedded. The certificate's validity is checked at each issue.
 */
export function signerFromChain(chain: readonly Bytes[], sign: ReportSigner['sign']): ReportSigner {
  const certificates = chain.map(parseCertificate);
  const leaf = certificates[0];
  if (!leaf) throw new PdfProtectionError('The signing service returned no certificate.');
  if (leaf.keyUsage !== null && !(leaf.keyUsage & 0xc0)) throw new PdfProtectionError('The signing certificate does not allow document signing (key usage).');
  const key = certificateKey(leaf.spki);
  let verifier: Promise<CryptoKey> | null = null;
  const checked = async (data: Bytes, signal?: AbortSignal) => {
    const returned = await sign(data, signal), signature = key.kind === 'ecdsa' ? ecdsaDer(returned) : returned;
    verifier ??= subtle.importKey('spki', leaf.spki, key.importAs, false, ['verify']);
    const valid = key.kind === 'rsa'
      ? await subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, await verifier, signature, data)
      : await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await verifier, ecdsaPlain(signature, key.size), data);
    if (!valid) throw new PdfProtectionError('The signing service returned a signature that does not verify with its certificate.');
    return signature;
  };
  return { certificates: certificates.map(certificate => certificate.der), algorithm: key.kind, issuer: leaf.issuer, serial: leaf.serial, subject: leaf.subject, notBefore: leaf.notBefore, notAfter: leaf.notAfter, sign: checked };
}

/* ---------- RFC 3161 time-stamps ---------- */

const sameBytes = (a: Bytes, b: Bytes) => a.length === b.length && a.every((value, index) => value === b[index]);
/**
 * An RFC 3161 time-stamp query for a signature value: its SHA-256 imprint, a random nonce, and the authority's
 * certificate asked for. `token` checks the authority's reply (granted, for this imprint and this nonce) and returns
 * the time-stamp token, which the signature carries as an unsigned attribute. A reader verifies the authority's own
 * signature on it.
 */
export async function timestampQuery(signature: Bytes): Promise<{ query: Bytes; token: (reply: Bytes) => Bytes }> {
  const imprint = seq(seq(oid(OID.sha256), NULL), octets(new Uint8Array(await subtle.digest('SHA-256', signature))));
  const value = random(8);
  value[0] = (value[0] & 0x7f) | 0x01;
  const nonce = integer(value);
  return { query: seq(small(1), imprint, nonce, Uint8Array.of(0x01, 0x01, 0xff)), token: reply => timestampToken(reply, imprint, nonce) };
}
function timestampToken(reply: Bytes, imprint: Bytes, nonce: Bytes): Bytes {
  let token: Tlv | undefined, status = -1;
  try {
    const response = readTlv(reply, 0);
    if (response.tag !== 0x30 || response.end !== reply.length) throw new PdfProtectionError('');
    const [info, found] = children(reply, response);
    const [code] = children(reply, info);
    if (code?.tag === 0x02 && code.end - code.start === 1) status = reply[code.start];
    token = found;
  } catch { throw new PdfProtectionError('The time-stamping authority returned an unreadable reply.'); }
  if (status !== 0 && status !== 1) throw new PdfProtectionError(`The time-stamping authority did not grant a time-stamp (status ${status < 0 ? 'unreadable' : status}).`);
  try {
    // TimeStampToken: ContentInfo with SignedData whose content is the TSTInfo: version, policy, messageImprint,
    // serialNumber, genTime, then optional accuracy, ordering and nonce.
    const [type, wrapped] = children(reply, token!);
    if (decodeOid(reply, type) !== OID.signedData) throw new Error();
    const signedData = children(reply, children(reply, wrapped)[0]);
    const [contentType, content] = children(reply, signedData[2]);
    if (decodeOid(reply, contentType) !== OID.tstInfo) throw new Error();
    const octetString = children(reply, content)[0];
    const fields = children(reply, readTlv(reply, octetString.start));
    const matches = sameBytes(raw(reply, fields[2]), imprint) && fields.slice(5).some(field => field.tag === 0x02 && sameBytes(raw(reply, field), nonce));
    if (!matches) throw new PdfProtectionError('The time-stamp token is not for this signature.');
    return raw(reply, token!);
  } catch (error) {
    if (error instanceof PdfProtectionError) throw error;
    throw new PdfProtectionError('The time-stamping authority returned an unreadable time-stamp token.');
  }
}
function commonName(data: Bytes, name: Tlv): string | null {
  for (const rdn of children(data, name)) for (const attribute of children(data, rdn)) {
    const [type, value] = children(data, attribute);
    if (type && value && decodeOid(data, type) === '2.5.4.3') return new TextDecoder().decode(data.subarray(value.start, value.end));
  }
  return null;
}

/**
 * A detached CMS SignedData over the signed byte ranges, with content type, signing time, digest and the signing
 * certificate, and the time-stamp token for its signature value when a time-stamping authority is given.
 */
async function cmsSignature(signer: ReportSigner, digest: Bytes, signedAt: Date, timestamp?: Timestamp | null, signal?: AbortSignal) {
  const certificateHash = new Uint8Array(await subtle.digest('SHA-256', signer.certificates[0]));
  const attributes = [
    seq(oid(OID.contentType), setOf(oid(OID.data))),
    seq(oid(OID.signingTime), setOf(utcTime(signedAt))),
    seq(oid(OID.messageDigest), setOf(octets(digest))),
    seq(oid(OID.signingCertificateV2), setOf(seq(seq(seq(octets(certificateHash)))))),
  ].sort(compareDer);
  const signedAttributes = concat(attributes);
  const signature = await signer.sign(tlv(0x31, signedAttributes), signal);
  const unsigned = timestamp ? [tlv(0xa1, seq(oid(OID.timeStampToken), setOf(await timestamp(signature, signal))))] : [];
  const digestAlgorithm = seq(oid(OID.sha256), NULL);
  const signatureAlgorithm = signer.algorithm === 'rsa' ? seq(oid(OID.rsa), NULL) : seq(oid(OID.ecdsaSha256));
  const signerInfo = seq(small(1), seq(signer.issuer, signer.serial), digestAlgorithm, tlv(0xa0, signedAttributes), signatureAlgorithm, octets(signature), ...unsigned);
  const signedData = seq(small(1), setOf(digestAlgorithm), seq(oid(OID.data)), tlv(0xa0, concat(signer.certificates)), setOf(signerInfo));
  return seq(oid(OID.signedData), tlv(0xa0, signedData));
}

/* ---------- issue ---------- */

export type DocumentInformation = { title: string; subject?: string; keywords?: string; author?: string };

function firstPage(objects: (num: number) => PdfObject | undefined, node: Value | undefined, depth = 0): PdfObject | null {
  if (!(node instanceof Ref) || depth > 32) return null;
  const object = objects(node.num);
  if (!object || !(object.value instanceof Dict)) return null;
  const type = object.value.get('Type');
  if (type instanceof Name && type.raw === 'Page') return object;
  const kids = object.value.get('Kids');
  return Array.isArray(kids) ? firstPage(objects, kids[0], depth + 1) : null;
}
const pdfDate = (date: Date) => `D:${date.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`;

/**
 * Issues a Chromium-printed PDF as a protected TraceGrid document: encrypted with the report permissions, with
 * TraceGrid document information, and certified when a signer is given, with a time-stamp when an authority is given.
 * `signal` ends a remote signature or time-stamp still being waited for. Returns the final bytes.
 */
export async function protectPdf(input: Bytes, options: { info: DocumentInformation; signer?: ReportSigner | null; timestamp?: Timestamp | null; now?: Date; signal?: AbortSignal }): Promise<Bytes> {
  const now = options.now ?? new Date();
  const { offsets: sourceOffsets, trailer, read } = parsePdf(input);
  // The objects TraceGrid changes or adds are kept; every other object is read, encrypted and written one at a time.
  const kept = new Map<number, PdfObject>();
  const object = (num: number) => kept.get(num) ?? (sourceOffsets.has(num) ? read(num) : undefined);
  const keep = (found: PdfObject) => { kept.set(found.num, found); return found; };
  const rootRef = trailer.get('Root');
  if (!(rootRef instanceof Ref)) throw new PdfProtectionError('The PDF has no catalog.');
  const catalogObject = object(rootRef.num);
  if (!catalogObject || !(catalogObject.value instanceof Dict)) throw new PdfProtectionError('The PDF catalog is invalid.');
  keep(catalogObject);
  const catalog = catalogObject.value;
  if (catalog.get('AcroForm') !== undefined || catalog.get('Perms') !== undefined) throw new PdfProtectionError('The PDF already carries a form or permissions.');
  const page = firstPage(object, catalog.get('Pages'));
  if (!page || !(page.value instanceof Dict)) throw new PdfProtectionError('The PDF has no page.');
  keep(page);

  let next = Number((trailer.get('Size') as Num | undefined)?.raw ?? 0) || 0;
  for (const num of sourceOffsets.keys()) if (num + 1 > next) next = num + 1;
  const allocate = () => next++;

  // Document information: the title and TraceGrid as author and producer; Chromium's dates are kept.
  const infoRef = trailer.get('Info') instanceof Ref ? trailer.get('Info') as Ref : new Ref(allocate(), 0);
  const infoObject = object(infoRef.num);
  const info = infoObject?.value instanceof Dict ? infoObject.value : new Dict();
  info.set('Title', textString(options.info.title)).set('Author', textString(options.info.author ?? 'TraceGrid')).set('Creator', textString('TraceGrid Report Standard')).set('Producer', textString('TraceGrid'));
  if (options.info.subject) info.set('Subject', textString(options.info.subject));
  if (options.info.keywords) info.set('Keywords', textString(options.info.keywords));
  if (!info.get('CreationDate')) info.set('CreationDate', textString(pdfDate(now)));
  info.set('ModDate', textString(pdfDate(now)));
  keep({ num: infoRef.num, gen: infoRef.gen, value: info });

  // AES-256 is an ISO 32000-2 handler; PDF 1.7 readers know it as Adobe extension level 8.
  catalog.set('Extensions', dict({ ADBE: dict({ BaseVersion: name('1.7'), ExtensionLevel: int(8) }) }));

  const { fileKey, encrypt } = await security();
  const encryptRef = new Ref(allocate(), 0);
  keep({ num: encryptRef.num, gen: 0, value: encrypt });

  let signatureNum = 0;
  if (options.signer) {
    signatureNum = allocate();
    // Written by hand below: its Contents and ByteRange are filled in once the file is complete.
    keep({ num: signatureNum, gen: 0, value: null });
    const fieldRef = new Ref(allocate(), 0), signatureRef = new Ref(signatureNum, 0);
    keep({ num: fieldRef.num, gen: 0, value: dict({ Type: name('Annot'), Subtype: name('Widget'), FT: name('Sig'), T: textString('TraceGrid certification'), V: signatureRef, F: int(132), Rect: [int(0), int(0), int(0), int(0)], P: new Ref(page.num, page.gen) }) });
    catalog.set('AcroForm', dict({ Fields: [fieldRef], SigFlags: int(3) }));
    catalog.set('Perms', dict({ DocMDP: signatureRef }));
    const annots = page.value.get('Annots');
    if (annots instanceof Ref) {
      const target = object(annots.num);
      if (!target || !Array.isArray(target.value)) throw new PdfProtectionError('The first page has unreadable annotations.');
      keep(target).value = [...(target.value as Value[]), fieldRef];
    } else if (Array.isArray(annots)) annots.push(fieldRef);
    else page.value.set('Annots', [fieldRef]);
  }

  const key = await subtle.importKey('raw', fileKey, 'AES-CBC', false, ['encrypt']);
  const id = random(16);
  // Output in large pieces: small writes are gathered as text and turned into bytes in batches.
  const parts: Bytes[] = [];
  let length = 0, pending = '';
  const flush = () => { if (pending) { parts.push(ascii(pending)); pending = ''; } };
  const text = (value: string) => { pending += value; length += value.length; if (pending.length >= 65_536) flush(); };
  const bytes = (value: Bytes) => { flush(); parts.push(value); length += value.length; };
  const written = new Map<number, { offset: number; gen: number }>();
  const placeholder = { byteRange: -1, contents: -1, contentsLength: 0 };
  // Room for the signature: its certificates, the signed attributes and value, and a time-stamp token with the authority's chain.
  const contentsBytes = options.signer ? Math.max(8_192, options.signer.certificates.reduce((total, certificate) => total + certificate.length, 0) + 4_096 + (options.timestamp ? 16_384 : 0)) : 0;
  const BYTE_RANGE = '[0 0000000000 0000000000 0000000000]';
  const blank = () => `<${'0'.repeat(contentsBytes * 2)}>`;

  /** One object, encrypted and written; nothing of it is held once it is in the output. */
  const write = async (current: PdfObject) => {
    written.set(current.num, { offset: length, gen: current.gen });
    if (current.num === signatureNum) {
      // The signature value: its Contents are never encrypted, and its ByteRange is filled in once the file is complete.
      text(`${current.num} 0 obj\n<</Type /Sig\n/Filter /Adobe.PPKLite\n/SubFilter /adbe.pkcs7.detached\n/Reference [<</Type /SigRef\n/TransformMethod /DocMDP\n/TransformParams <</Type /TransformParams\n/P 1\n/V /1.2>>>>]\n/ByteRange `);
      placeholder.byteRange = length;
      text(`${BYTE_RANGE}\n/Contents `);
      placeholder.contents = length;
      placeholder.contentsLength = contentsBytes * 2 + 2;
      text(`${blank()}>>\nendobj\n`);
      return;
    }
    if (current.stream) {
      const data = current.value === encrypt ? current.stream : await encryptBytes(key, current.stream);
      (current.value as Dict).set('Length', int(data.length));
      text(`${current.num} ${current.gen} obj\n${await serialize(current.value, key)}\nstream\n`);
      bytes(data);
      text('\nendstream\nendobj\n');
    } else text(`${current.num} ${current.gen} obj\n${await serialize(current.value, key)}\nendobj\n`);
  };

  text('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
  for (const num of [...new Set([...sourceOffsets.keys(), ...kept.keys()])].sort((a, b) => a - b)) await write(kept.get(num) ?? read(num));

  let size = 0;
  for (const num of written.keys()) if (num + 1 > size) size = num + 1;
  const xref = length;
  let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let num = 1; num < size; num++) {
    const entry = written.get(num);
    table += entry ? `${String(entry.offset).padStart(10, '0')} ${String(entry.gen).padStart(5, '0')} n \n` : '0000000000 00000 f \n';
  }
  text(`${table}trailer\n<</Size ${size}\n/Root ${rootRef.num} ${rootRef.gen} R\n/Info ${infoRef.num} ${infoRef.gen} R\n/Encrypt ${encryptRef.num} 0 R\n/ID [<${toHex(id)}> <${toHex(id)}>]>>\nstartxref\n${xref}\n%%EOF\n`);
  flush();
  const output = concat(parts);
  // The encrypted pieces are released before the signature is computed, so a large document is not held twice over.
  parts.length = 0;
  if (!options.signer) return output;

  // Certification: the signature covers every byte but its own Contents. They are hashed in place: the end of the file
  // is moved over the placeholder and back, so the file is never copied for the digest.
  const contentsEnd = placeholder.contents + placeholder.contentsLength;
  const ranges = [0, placeholder.contents, contentsEnd, output.length - contentsEnd];
  const byteRange = `[${ranges.map(value => String(value)).join(' ')}]`.padEnd(BYTE_RANGE.length, ' ');
  if (byteRange.length !== BYTE_RANGE.length) throw new PdfProtectionError('The signature byte range does not fit.');
  output.set(ascii(byteRange), placeholder.byteRange);
  const tail = output.length - contentsEnd;
  output.copyWithin(placeholder.contents, contentsEnd);
  const digest = new Uint8Array(await subtle.digest('SHA-256', output.subarray(0, placeholder.contents + tail)));
  output.copyWithin(contentsEnd, placeholder.contents, placeholder.contents + tail);
  output.set(ascii(blank()), placeholder.contents);
  const signature = await cmsSignature(options.signer, digest, now, options.timestamp, options.signal);
  if (signature.length > contentsBytes) throw new PdfProtectionError('The signature does not fit its reserved space.');
  output.set(ascii(toHex(signature).toUpperCase()), placeholder.contents + 1);
  return output;
}
