// Country narrows a region only when the user explicitly selects one.
export const describeAgentGeography = (identity = {}) => {
  const region = identity.region?.trim();
  const country = identity.country?.trim();
  if (country && country !== 'Global') {
    return `Country-specific expertise: ${country}${region ? ` within ${region}` : ''}.`;
  }
  if (region === 'Global/Multi-Regional') {
    return 'Global expertise across all regions and countries; no specific country focus.';
  }
  if (region) {
    return `Region-wide expertise across all of ${region}; no specific country focus.`;
  }
  return 'Geographic scope unspecified; do not assume a country.';
};
