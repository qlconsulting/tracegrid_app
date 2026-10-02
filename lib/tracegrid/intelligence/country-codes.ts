/** ISO 3166-1 alpha-2 codes for the countries TraceGrid already names. The doctrinal map keys these codes. */
const NAMES: Readonly<Record<string, string>> = {
  afghanistan: 'AF', algeria: 'DZ', argentina: 'AR', armenia: 'AM', australia: 'AU', austria: 'AT', azerbaijan: 'AZ',
  bahamas: 'BS', bangladesh: 'BD', belarus: 'BY', belgium: 'BE', bolivia: 'BO', brazil: 'BR', cambodia: 'KH',
  cameroon: 'CM', canada: 'CA', chile: 'CL', china: 'CN', colombia: 'CO', cuba: 'CU', 'czech republic': 'CZ', czechia: 'CZ',
  denmark: 'DK', ecuador: 'EC', egypt: 'EG', estonia: 'EE', ethiopia: 'ET', finland: 'FI', france: 'FR', germany: 'DE',
  ghana: 'GH', greece: 'GR', greenland: 'GL', haiti: 'HT', hungary: 'HU', india: 'IN', indonesia: 'ID', iran: 'IR',
  iraq: 'IQ', ireland: 'IE', israel: 'IL', italy: 'IT', japan: 'JP', kazakhstan: 'KZ', kenya: 'KE', lebanon: 'LB',
  libya: 'LY', malaysia: 'MY', mali: 'ML', mexico: 'MX', morocco: 'MA', myanmar: 'MM', nepal: 'NP', netherlands: 'NL',
  'new zealand': 'NZ', nigeria: 'NG', 'north korea': 'KP', norway: 'NO', pakistan: 'PK', panama: 'PA', peru: 'PE',
  philippines: 'PH', poland: 'PL', portugal: 'PT', qatar: 'QA', romania: 'RO', russia: 'RU', 'saudi arabia': 'SA',
  senegal: 'SN', serbia: 'RS', somalia: 'SO', 'south africa': 'ZA', 'south korea': 'KR', spain: 'ES', 'sri lanka': 'LK',
  sudan: 'SD', sweden: 'SE', switzerland: 'CH', syria: 'SY', taiwan: 'TW', tanzania: 'TZ', thailand: 'TH', tunisia: 'TN',
  turkey: 'TR', türkiye: 'TR', uganda: 'UG', ukraine: 'UA', 'united arab emirates': 'AE', uae: 'AE',
  'united kingdom': 'GB', uk: 'GB', britain: 'GB', 'united states': 'US', usa: 'US', venezuela: 'VE', vietnam: 'VN',
  yemen: 'YE', zimbabwe: 'ZW',
};

/** A two-letter code is kept. A known country name becomes its code. Anything else stays blank. */
export function countryCodeFor(value: string): string {
  const text = value.trim();
  if (/^[A-Za-z]{2}$/.test(text)) return text.toUpperCase();
  return NAMES[text.toLowerCase()] ?? '';
}
