/**
 * LeadOcean people/business response shaping. PURE and import-free so it runs under
 * `node --experimental-strip-types`: no project, runtime or library imports belong here.
 * Every reader is tolerant of both a thin search row and a full enrich record, and of the
 * documented field-name alternates, so a missing or oddly-typed field never throws.
 */

export type PersonCandidate = {
  personId?: string;
  name: string;
  headline?: string;
  jobTitle?: string;
  company?: string;
  location?: string;
  linkedinUrl?: string;
  hasEmail?: boolean;
  hasPhone?: boolean;
  emailStatus?: string;
};
export type PersonRecord = PersonCandidate & { emails?: string[]; phones?: string[] };
export type CompanyRecord = { name: string; domain?: string; industry?: string; employees?: string; location?: string };

type Obj = Record<string, unknown>;
/** Plain object or an empty object; arrays and primitives collapse to {} so reads stay safe. */
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
/** Trimmed string, or '' for anything that is not a string. */
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
/** The value when it is an array, else an empty array. */
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** The first non-empty trimmed string among the candidates, else ''. */
const firstStr = (...vals: unknown[]): string => {
  for (const v of vals) {
    const s = str(v);
    if (s) return s;
  }
  return '';
};
/** A boolean passed through, or undefined when the field is absent or not a boolean. */
const boolOrUndef = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
/** An address that may be a plain string or an object: formatted, else city, else country. */
const place = (v: unknown): string => (typeof v === 'string' ? v.trim() : firstStr(obj(v).formatted, obj(v).city, obj(v).country));

/**
 * Shape one LeadOcean person (search row or enrich record) into a PersonRecord.
 * Returns undefined when no name can be read, since a nameless person is not usable.
 */
export function normalizePerson(raw: unknown): PersonRecord | undefined {
  const row = obj(raw);
  const profile = obj(row.profile_data);
  const contact = obj(row.contact_data);
  const sourceIds = obj(obj(row.meta).source_ids);
  const firstExperience = obj(arr(contact.contact_current_experiences)[0]);

  const name = firstStr(profile.profile_full_name, row.full_name, row.name);
  if (!name) return undefined;

  const headline = firstStr(profile.profile_headline);
  const linkedinUrl = firstStr(profile.profile_url);
  const location = place(profile.profile_address);
  const jobTitle = firstStr(firstExperience.job_title, row.title, row.job_title);
  const company = firstStr(firstExperience.company_name, row.company_name);
  const personId = firstStr(sourceIds.person_id, row.person_id);
  const hasEmail = boolOrUndef(row.has_email);
  const hasPhone = boolOrUndef(row.has_phone);
  const emailStatus = firstStr(row.email_status);
  const emails = arr(contact.contact_emails).map((entry) => firstStr(obj(entry).email, obj(entry).address)).filter(Boolean);
  const phones = arr(contact.contact_phones).map((entry) => firstStr(obj(entry).phone, obj(entry).number)).filter(Boolean);

  const record: PersonRecord = { name };
  if (personId) record.personId = personId;
  if (headline) record.headline = headline;
  if (jobTitle) record.jobTitle = jobTitle;
  if (company) record.company = company;
  if (location) record.location = location;
  if (linkedinUrl) record.linkedinUrl = linkedinUrl;
  if (hasEmail !== undefined) record.hasEmail = hasEmail;
  if (hasPhone !== undefined) record.hasPhone = hasPhone;
  if (emailStatus) record.emailStatus = emailStatus;
  if (emails.length) record.emails = emails;
  if (phones.length) record.phones = phones;
  return record;
}

/** The company industry field may arrive as a string, an array of strings, or an object with a name. */
const industryOf = (v: unknown): string => (typeof v === 'string' ? v.trim() : Array.isArray(v) ? firstStr(...v) : firstStr(obj(v).name));

/**
 * Shape one LeadOcean company (search row or enrich record) into a CompanyRecord.
 * Returns undefined when no name can be read.
 */
export function normalizeCompany(raw: unknown): CompanyRecord | undefined {
  const row = obj(raw);
  const company = obj(row.company_data);

  const name = firstStr(company.company_name, row.name, row.company_name);
  if (!name) return undefined;

  const domain = firstStr(company.company_domain);
  const industry = industryOf(company.company_industries);
  const employeesRaw = company.company_employees;
  const employees = employeesRaw === undefined || employeesRaw === null ? '' : String(employeesRaw);
  const location = place(company.company_primary_address);

  const record: CompanyRecord = { name };
  if (domain) record.domain = domain;
  if (industry) record.industry = industry;
  if (employees) record.employees = employees;
  if (location) record.location = location;
  return record;
}
