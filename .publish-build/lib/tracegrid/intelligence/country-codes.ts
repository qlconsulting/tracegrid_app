import { GENC_CODES } from './genc-codes';

/** Everyday names the U.S. short-form names leave out. GENC has no code for the State of Palestine, so that name reads as the West Bank; PS and PSE stay blank. */
const ALIASES: Readonly<Record<string, string>> = {
  britain: 'GBR', 'cape verde': 'CPV', 'congo-brazzaville': 'COG', 'congo-kinshasa': 'COD', 'czech republic': 'CZE', drc: 'COD',
  'east timor': 'TLS', 'falkland islands': 'FLK', 'great britain': 'GBR', 'ivory coast': 'CIV', macao: 'MAC', macedonia: 'MKD',
  micronesia: 'FSM', myanmar: 'MMR', palestine: 'XWB', 'russian federation': 'RUS', 'state of palestine': 'XWB', swaziland: 'SWZ',
  turkiye: 'TUR', uae: 'ARE', uk: 'GBR', usa: 'USA', 'united states of america': 'USA', vatican: 'VAT', 'vatican city': 'VAT',
};

const nameKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[\u2018\u2019]/g, "'").replace(/^the\s+/, '').replace(/\s+/g, ' ').trim();

const byCode = new Map<string, string>();
const byName = new Map<string, string>(Object.entries(ALIASES));
for (const [alpha3, alpha2, name] of GENC_CODES) {
  byCode.set(alpha3, alpha3);
  byCode.set(alpha2, alpha3);
  byName.set(nameKey(name), alpha3);
}

/** A GENC 3- or 2-letter code, or a country name, becomes the GENC 3-letter code. Anything else stays blank, including codes GENC excludes such as PSE. */
export function countryCodeFor(value: string): string {
  const text = value.trim();
  if (/^[A-Za-z]{2,3}$/.test(text)) {
    const code = byCode.get(text.toUpperCase());
    if (code) return code;
  }
  return byName.get(nameKey(text)) ?? '';
}
