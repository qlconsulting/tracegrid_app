'use server';

import { countryCodeFor } from '@/lib/tracegrid/intelligence/country-codes';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { requireAccount } from '@/lib/tracegrid/runtime/engine';
import { verifiedIdentity } from '@/lib/tracegrid/runtime/identity';
import { queryRuntimeRows } from '@/lib/tracegrid/runtime/native-data';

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
  const { rows } = await queryRuntimeRows(sql);
  return rows;
}

/**
 * Official country documents from the Doctrinal Reference Directory, read-only: the Active Baseline rows of the named
 * countries, matched by GENC code. Names without a GENC code are returned as unmatched.
 */
export async function loadDoctrinalReferenceRows(countries: string[]): Promise<{ rows: Record<string, unknown>[]; unmatched: string[] }> {
  const actor = await verifiedIdentity();
  if (!actor) throw new RuntimeFailure('authentication_required', 'Sign in to read official country documents.', 401);
  requireAccount(actor);
  if (!process.env.TEABLE_API_URL || !process.env.TEABLE_APP_TOKEN) throw new Error('Country reference unavailable');
  const named = [...new Set(countries.map(name => name.trim()).filter(Boolean))].slice(0, 6);
  const codes = new Map(named.map(name => [name, countryCodeFor(name)]));
  const wanted = new Map([...codes].filter(([, code]) => code).map(([name, code]) => [code, name]));
  const unmatched = [...codes].filter(([, code]) => !code).map(([name]) => name);
  if (!wanted.size) return { rows: [], unmatched };
  // One fixed read of the active rows; codes are compared after the read, so no request text reaches SQL.
  const sql = `SELECT "Document_ID", "Document_Title", "Publication_Date", "Reference_URL_Source_Link", "Document_Type_Category", "Country_Code" FROM "bsefETWqluitbiLBUXL"."tblcZ5JjMcMn2H2aXBS" WHERE "Operational_Status" = 'Active Baseline' ORDER BY "Document_ID" DESC LIMIT 500`;
  const { rows } = await queryRuntimeRows(sql);
  return { rows: rows.flatMap(row => { const country = wanted.get(countryCodeFor(String(row.Country_Code ?? ''))); return country ? [{ ...row, Country: country }] : []; }).slice(0, 12), unmatched };
}
