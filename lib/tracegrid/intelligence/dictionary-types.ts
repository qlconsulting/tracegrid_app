export type IntelligenceCountry = {
  name: string;
  variables: { key: string; variable: string; factor: string; assessment: string }[];
};
export type IntelligenceDictionary = {
  revision: 'pmesii-pt-baseline';
  fetchedAt: string;
  tenantId?: string;
  organizationId?: string;
  tools: { toolId: string; name: string }[];
  countries: IntelligenceCountry[];
};
