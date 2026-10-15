import type { FrameworkSection } from './framework-types';

export type IntelligenceCountry = {
  name: string;
  variables: { key: string; variable: string; factor: string; assessment: string }[];
};
/** One official document for a country. The client map keys `countryCode`. */
export type IntelligenceDoctrine = {
  countryCode: string;
  countryName: string;
  title: string;
  link: string;
  authority: string;
  publishedOn: string;
};
export type IntelligenceDictionary = {
  revision: 'pmesii-pt-baseline';
  fetchedAt: string;
  tenantId?: string;
  organizationId?: string;
  tools: { toolId: string; name: string }[];
  countries: IntelligenceCountry[];
  /** Cached Doctrinal Reference Directory. Empty until that Teable table has rows. */
  doctrine?: IntelligenceDoctrine[];
  /** Public reference terms, pinned to this sign-in. Internal routing is never projected. */
  frameworks?: FrameworkSection;
};
