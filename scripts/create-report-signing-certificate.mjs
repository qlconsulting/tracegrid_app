#!/usr/bin/env node
/*
 * Creates the TraceGrid report signing certificate: an ECDSA P-256 key and a self-signed X.509 certificate for
 * document signing (TraceGrid Report Standard, owner approval 2026-10-14). TraceGrid certifies every issued PDF with it,
 * so any change to a file afterwards shows in Acrobat and other signature-aware readers. A self-signed certificate is
 * not trusted by readers until they add it. A trusted signer identity comes from a CA on the Adobe Approved Trust List,
 * whose keys never leave the CA's hardware, so it cannot be put in these secrets: TraceGrid signs through the CA's
 * remote signing service instead (docs/integrations/report-protection.md).
 *
 * Usage: node scripts/create-report-signing-certificate.mjs --out <folder outside the repository> [--days 1095] [--name "TraceGrid Report Signing"]
 * Then add the two files as Worker secrets (the private key never goes in the repository or a chat):
 *   npx wrangler secret put TRACEGRID_REPORT_SIGNING_CERTIFICATE --config wrangler.worker.toml < <folder>/report-signing-certificate.pem
 *   npx wrangler secret put TRACEGRID_REPORT_SIGNING_KEY --config wrangler.worker.toml < <folder>/report-signing-key.pem
 */
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const subtle = globalThis.crypto.subtle;

function concat(parts) { const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0)); let offset = 0; for (const part of parts) { out.set(part, offset); offset += part.length; } return out; }
function tlv(tag, content) {
  const head = [tag];
  if (content.length < 0x80) head.push(content.length);
  else { const bytes = []; for (let value = content.length; value > 0; value = Math.floor(value / 256)) bytes.unshift(value & 0xff); head.push(0x80 | bytes.length, ...bytes); }
  return concat([Uint8Array.from(head), content]);
}
const seq = (...parts) => tlv(0x30, concat(parts));
const set = (...parts) => tlv(0x31, concat(parts));
const text = value => new TextEncoder().encode(value);
function oid(dotted) {
  const arcs = dotted.split('.').map(Number), bytes = [arcs[0] * 40 + arcs[1]];
  for (const arc of arcs.slice(2)) { const chunk = [arc & 0x7f]; for (let value = Math.floor(arc / 128); value > 0; value = Math.floor(value / 128)) chunk.unshift((value & 0x7f) | 0x80); bytes.push(...chunk); }
  return tlv(0x06, Uint8Array.from(bytes));
}
function integer(bytes) { let start = 0; while (start < bytes.length - 1 && bytes[start] === 0 && bytes[start + 1] < 0x80) start++; const value = bytes.slice(start); return tlv(0x02, value[0] >= 0x80 ? concat([Uint8Array.of(0), value]) : value); }
function time(date) {
  const two = value => String(value).padStart(2, '0'), year = date.getUTCFullYear();
  const body = `${two(date.getUTCMonth() + 1)}${two(date.getUTCDate())}${two(date.getUTCHours())}${two(date.getUTCMinutes())}${two(date.getUTCSeconds())}Z`;
  return year < 2050 ? tlv(0x17, text(`${two(year % 100)}${body}`)) : tlv(0x18, text(`${year}${body}`));
}
const bitString = bytes => tlv(0x03, concat([Uint8Array.of(0), bytes]));
const name = (commonName, organization) => seq(set(seq(oid('2.5.4.3'), tlv(0x0c, text(commonName)))), set(seq(oid('2.5.4.10'), tlv(0x0c, text(organization)))));
const extension = (id, critical, value) => seq(oid(id), ...(critical ? [Uint8Array.of(0x01, 0x01, 0xff)] : []), tlv(0x04, value));
/** ECDSA signatures from Web Crypto are r||s; X.509 carries them as a DER sequence of two integers. */
const derSignature = raw => seq(integer(raw.slice(0, raw.length / 2)), integer(raw.slice(raw.length / 2)));
const pem = (label, bytes) => `-----BEGIN ${label}-----\n${Buffer.from(bytes).toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

/** A document-signing key and self-signed certificate, as PEM: ECDSA P-256, or RSA 2048 when `rsa` is set. */
export async function createReportSigningCertificate({ commonName = 'TraceGrid Report Signing', organization = 'TraceGrid', days = 1095, now = new Date(), rsa = false } = {}) {
  const generate = rsa ? { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256' } : { name: 'ECDSA', namedCurve: 'P-256' };
  const keys = await subtle.generateKey(generate, true, ['sign', 'verify']);
  const spki = new Uint8Array(await subtle.exportKey('spki', keys.publicKey));
  const algorithm = rsa ? seq(oid('1.2.840.113549.1.1.11'), Uint8Array.of(0x05, 0x00)) : seq(oid('1.2.840.10045.4.3.2'));
  const subject = name(commonName, organization);
  const keyId = new Uint8Array(await subtle.digest('SHA-1', rsa ? spki : new Uint8Array(await subtle.exportKey('raw', keys.publicKey))));
  const extensions = tlv(0xa3, seq(
    extension('2.5.29.19', true, seq()), // basicConstraints: not a CA
    extension('2.5.29.15', true, tlv(0x03, Uint8Array.of(0x06, 0xc0))), // keyUsage: digitalSignature, nonRepudiation
    // Document signing (RFC 9336 and Microsoft), and email protection, which NSS-based readers require of a document signer.
    extension('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.36'), oid('1.3.6.1.4.1.311.10.3.12'), oid('1.3.6.1.5.5.7.3.4'))),
    extension('2.5.29.14', false, tlv(0x04, keyId)), // subjectKeyIdentifier
  ));
  const serial = globalThis.crypto.getRandomValues(new Uint8Array(16)); serial[0] &= 0x7f;
  const notAfter = new Date(now.getTime() + days * 86_400_000);
  const tbs = seq(tlv(0xa0, integer(Uint8Array.of(2))), integer(serial), algorithm, subject, seq(time(now), time(notAfter)), subject, spki, extensions);
  const signature = new Uint8Array(await subtle.sign(rsa ? { name: 'RSASSA-PKCS1-v1_5' } : { name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, tbs));
  const certificate = seq(tbs, algorithm, bitString(rsa ? signature : derSignature(signature)));
  const privateKey = new Uint8Array(await subtle.exportKey('pkcs8', keys.privateKey));
  return { certificatePem: pem('CERTIFICATE', certificate), privateKeyPem: pem('PRIVATE KEY', privateKey), notAfter: notAfter.toISOString() };
}

async function main() {
  const args = process.argv.slice(2), option = flag => { const at = args.indexOf(flag); return at >= 0 ? args[at + 1] : undefined; };
  const out = option('--out');
  if (!out) { console.error('Choose a folder outside the repository with --out <folder>.'); process.exit(1); }
  const repository = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  // The nearest existing folder on the path, resolved through any links, decides where the key would really be written.
  let existing = resolve(out);
  while (!existsSync(existing) && dirname(existing) !== existing) existing = dirname(existing);
  const folder = resolve(realpathSync(existing), relative(existing, resolve(out)));
  const within = relative(repository, folder);
  if (within === '' || !(within === '..' || within.startsWith(`..${sep}`) || isAbsolute(within))) { console.error('The signing key must not be written inside the repository. Choose a folder outside it.'); process.exit(1); }
  const days = Number(option('--days') ?? 1095);
  if (!Number.isInteger(days) || days < 30 || days > 3650) { console.error('--days must be a whole number from 30 to 3650.'); process.exit(1); }
  const created = await createReportSigningCertificate({ commonName: option('--name') ?? 'TraceGrid Report Signing', days });
  const keyFile = resolve(folder, 'report-signing-key.pem'), certificateFile = resolve(folder, 'report-signing-certificate.pem');
  const exists = () => { console.error(`A signing key or certificate already exists in ${folder}. Choose an empty folder.`); process.exit(1); };
  // Neither file may exist yet, so a new key is never paired with an earlier certificate.
  if (existsSync(keyFile) || existsSync(certificateFile)) exists();
  mkdirSync(folder, { recursive: true });
  // 'wx' never overwrites: an existing file keeps its content and permissions, and this run stops instead. If the
  // certificate cannot be written, the key this run just wrote is removed, so the folder never holds half a pair.
  try { writeFileSync(keyFile, created.privateKeyPem, { mode: 0o600, flag: 'wx' }); }
  catch (error) { if (error?.code === 'EEXIST') exists(); throw error; }
  try { writeFileSync(certificateFile, created.certificatePem, { flag: 'wx' }); }
  catch (error) { rmSync(keyFile, { force: true }); if (error?.code === 'EEXIST') exists(); throw error; }
  console.log(`Created the TraceGrid report signing certificate (valid until ${created.notAfter}) in ${folder}.`);
  console.log('Add both as Worker secrets, then delete the key file or keep it in a password manager:');
  console.log(`  npx wrangler secret put TRACEGRID_REPORT_SIGNING_CERTIFICATE --config wrangler.worker.toml < "${certificateFile}"`);
  console.log(`  npx wrangler secret put TRACEGRID_REPORT_SIGNING_KEY --config wrangler.worker.toml < "${keyFile}"`);
}

// No top-level await, so tests can import createReportSigningCertificate.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });
