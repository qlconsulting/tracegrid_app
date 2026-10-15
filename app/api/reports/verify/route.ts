import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { safeFailure } from '@/lib/tracegrid/runtime/sanitize';
import { MAX_PDF_BYTES, declaredLength, readCapped, verifyReportPdf } from '@/lib/tracegrid/report-pdf';

/*
 * Public verification of a TraceGrid document (TraceGrid Report Standard, owner approval 2026-10-14). Anyone holding a
 * PDF can check that TraceGrid issued it and that it is unchanged: its SHA-256 must match a recorded fingerprint. The
 * file is hashed in memory and never stored; the answer names only the document ID, its type and when it was issued.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const TOO_LARGE = `Choose a PDF of ${MAX_PDF_BYTES / 1024 / 1024} MB or less.`;
/**
 * The route is public, so one server instance checks at most two files at a time, one per network, each network at most
 * 30 every ten minutes, and an upload must arrive within READ_MS: a flood or a stalled upload can neither exhaust memory,
 * hold the checks others are waiting for, nor wear down the registry every issue and API call depends on. A network is
 * an IPv4 address or an IPv6 /64, the block one subscriber is given.
 */
const MAX_ACTIVE = 2, PER_NETWORK = 30, WINDOW_MS = 600_000, READ_MS = 30_000;
const active = new Set<string>();
const recent = new Map<string, number[]>();
function withinRate(network: string, now = Date.now()) {
  const times = (recent.get(network) ?? []).filter(at => now - at < WINDOW_MS);
  if (times.length >= PER_NETWORK) { recent.set(network, times); return false; }
  times.push(now);
  recent.set(network, times);
  if (recent.size > 5_000) recent.delete(recent.keys().next().value!);
  return true;
}
function networkOf(address: string) {
  const value = address.trim().toLowerCase();
  const v4 = /(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (v4) return v4[1];
  if (!value.includes(':')) return value || 'unknown';
  const [head, tail] = value.split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const groups = value.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return `${groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export async function POST(request: Request) {
  let network = '';
  try {
    const length = declaredLength(request.headers);
    if ((length ?? 0) > MAX_PDF_BYTES) throw new RuntimeFailure('invalid_arguments', TOO_LARGE, 413);
    const from = networkOf(request.headers.get('cf-connecting-ip') ?? 'unknown');
    // A request turned away because a check is running does not count against its network's allowance.
    if (active.has(from)) throw new RuntimeFailure('task_busy', 'A document from your network is still being checked. Try again when it finishes.', 429);
    if (active.size >= MAX_ACTIVE) throw new RuntimeFailure('task_busy', 'Other documents are being checked. Try again in a moment.', 429);
    if (!withinRate(from)) throw new RuntimeFailure('task_busy', 'Too many documents were checked from your network. Try again in a few minutes.', 429);
    active.add(from); network = from;
    // Read with a cap and a deadline, so a body sent without a length (or with a false one) is never held in full and a
    // stalled upload gives its place back.
    let bytes: Uint8Array<ArrayBuffer> | null;
    try { bytes = await readCapped(request.body, MAX_PDF_BYTES, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(READ_MS)]), length }); }
    catch { throw new RuntimeFailure('timeout', 'The file did not finish uploading in time. Try again.', 408); }
    if (!bytes) throw new RuntimeFailure('invalid_arguments', TOO_LARGE, 413);
    if (bytes.length < 8 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') throw new RuntimeFailure('invalid_arguments', 'Choose a PDF file.', 400);
    return Response.json(await verifyReportPdf(bytes), { headers });
  } catch (error) {
    return Response.json({ error: safeFailure(error) }, { status: error instanceof RuntimeFailure ? error.status : 503, headers });
  } finally {
    if (network) active.delete(network);
  }
}
