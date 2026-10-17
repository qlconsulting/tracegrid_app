import { z } from 'zod';
import type { PersonCandidate, CompanyRecord } from './normalize';

export type { PersonCandidate, PersonRecord, CompanyRecord } from './normalize';

/**
 * The cheap, search-only resolution a person is given at intake. There is no free-text name
 * filter on LeadOcean's people search, so `name` is what the operator typed and is kept for
 * labelling and for the agents; the billed match is driven by company, title and country.
 */
export const personResolveSchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    company: z.string().trim().min(1).max(200).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    country: z.string().trim().min(1).max(100).optional(),
    linkedinUrl: z.string().trim().url().max(500).optional(),
    limit: z.number().int().min(1).max(25).default(5),
  })
  .strict();

/** The search-only resolution a company is given at intake; a name or a domain is required. */
export const companyResolveSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    domain: z.string().trim().min(1).max(253).optional(),
    country: z.string().trim().min(1).max(100).optional(),
    limit: z.number().int().min(1).max(25).default(5),
  })
  .strict()
  .refine((value) => Boolean(value.name || value.domain), { message: 'Provide a company name or domain.' });

export type PersonResolveInput = z.input<typeof personResolveSchema>;
export type CompanyResolveInput = z.input<typeof companyResolveSchema>;

export type PersonResolution = { candidates: PersonCandidate[]; total?: number; source: 'leadocean'; notice: string };
export type CompanyResolution = { candidates: CompanyRecord[]; total?: number; source: 'leadocean'; notice: string };

/**
 * How TraceGrid treats LeadOcean relative to the agents. LeadOcean is the base for the
 * people/company category only; every other medium is the agents' job, and a base lookup is
 * never repeated by an agent once it has run.
 */
export const PEOPLE_BUSINESS_RULES = [
  'LeadOcean is the people and business base: resolve a person or company here first, before any other medium is read.',
  'Agents enrich a person or company from every OTHER medium, and must not re-run a people or company lookup LeadOcean has already covered.',
  'A failed or empty LeadOcean result hands the people/company category back to the agents to cover by other means.',
  'Resolution at intake is search-only; the billed enrich runs only after the user commits.',
] as const;
