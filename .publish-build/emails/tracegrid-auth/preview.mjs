#!/usr/bin/env node
// Design preview only. Does not send email or participate in authentication.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = dirname(fileURLToPath(import.meta.url));
const output = process.argv[2];
if (!output) throw new Error('Usage: node emails/tracegrid-auth/preview.mjs <output-directory>');
const manifest = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'));
const values = manifest.previewOnly;
assert.match(manifest.fromAddress, /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/);
const sender = `${manifest.fromName} <${manifest.fromAddress}>`;
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
assert.match(values.code, /^\d{6}$/);
assert.ok(Number.isInteger(values.expiresInMinutes) && values.expiresInMinutes > 0 && values.expiresInMinutes <= 60);
assert.ok(Number.isInteger(values.year) && values.year >= 2000 && values.year <= 2100);
const render = name => {
  const template = readFileSync(join(directory, name), 'utf8');
  const result = template.replace(/\{\{(code|expiresInMinutes|year)\}\}/g, (_, key) => String(values[key]));
  assert.ok(!/\{\{|\}\}/.test(result), 'Unresolved template variable');
  assert.ok(!/teable/i.test(result), 'Provider branding must not appear in the email');
  return result;
};
let html = render(manifest.htmlTemplate);
const text = render(manifest.textTemplate);
assert.equal((html.match(/<img\b/g) || []).length, 1, 'Only the approved TraceGrid image is used');
assert.ok(!/<script\b|https?:\/\//i.test(html.replace('http://www.w3.org/1999/xhtml', '')), 'Email must not load remote content');
const logo = readFileSync(join(directory, 'logo.png'));
assert.equal(logo.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'Logo must be a real PNG');
html = html.replace('cid:tracegrid-auth-logo', `data:image/png;base64,${logo.toString('base64')}`);
html = html.replace(/(<body\b[^>]*>)/, (_, body) => `${body}\n  <p style="padding:20px 16px 0;margin:0;text-align:center;font:10px/16px Arial,Helvetica,sans-serif;letter-spacing:1.5px;color:#a6adbd;">DESIGN PREVIEW · EXAMPLE CODE · NOT A LIVE EMAIL</p><p style="padding:12px 16px 0;margin:0;text-align:center;font:12px/20px Arial,Helvetica,sans-serif;color:#cbd5e1;">From: ${escapeHtml(sender)}<br>Subject: ${escapeHtml(manifest.subject)}</p>`);
mkdirSync(resolve(output), { recursive: true });
writeFileSync(join(output, 'tracegrid-verification-preview.html'), html);
writeFileSync(join(output, 'tracegrid-verification-preview.txt'), `DESIGN PREVIEW — EXAMPLE CODE — NOT A LIVE EMAIL\nFrom: ${sender}\nSubject: ${manifest.subject}\n\n${text}`);
console.log(JSON.stringify({ status: 'preview-created', liveEmailConnected: false, outputDirectory: resolve(output), logoBytes: logo.length }, null, 2));
