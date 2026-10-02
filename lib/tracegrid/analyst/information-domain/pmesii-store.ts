'use server';

import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';

/** Tool-owned read-only SQL transport; no import from another analyst or mission service. */
export async function loadCountryPmesiiRows(subject: string, country?: string): Promise<Record<string, unknown>[]> {
  const actor = await verifiedIdentity();
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to read Country PMESII.', 401);
  requireAccount(actor);
  const baseURL = process.env.TEABLE_API_URL?.replace(/\/$/, ''), key = process.env.TEABLE_APP_TOKEN;
  if (!baseURL || !key) throw new Error('Country reference unavailable');
  const clean = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const named = clean((country || subject).slice(0, 400));
  const aliases: Record<string, string> = { usa: 'united states', 'u s': 'united states', 'u s a': 'united states', uk: 'united kingdom', 'u k': 'united kingdom', prc: 'china', dprk: 'north korea' };
  const reference = aliases[named] ?? named;
  if (!reference) return [];
  // Only normalized letters, numbers and spaces reach SQL literals; no dynamic identifiers.
  const predicate = country?.trim() ? `lower("Country") = '${reference}'` : `position(' ' || lower("Country") || ' ' in ' ${reference} ') > 0`;
  const sql = `SELECT "Country", "Variable", "Factor", "Guideline", "Assessment", "Source_URL", "As_Of", "Reviewed", "Status" FROM "bsefETWqluitbiLBUXL"."tblXUbv1nuRZxla9LFy" WHERE ${predicate} ORDER BY "Country", "Variable", "Factor" LIMIT 108`;
  const response = await fetch(`${baseURL}/api/base/bsefETWqluitbiLBUXL/sql-query`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }),
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error('Country reference unavailable');
  const body = await response.json();
  if (!Array.isArray(body.rows)) throw new Error('Country reference unreadable');
  return body.rows;
}
