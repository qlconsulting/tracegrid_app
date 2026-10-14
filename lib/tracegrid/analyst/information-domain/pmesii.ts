import 'server-only';
import { publicHttps, type CountryPmesiiContext, type CountryPmesiiCell, type InformationDomainRequest } from './contract';

/** Country names that also name a US state, a river, a lake, a person or a thing. They load a table only when Country is set. */
const AMBIGUOUS = new Set(['georgia', 'jordan', 'chad', 'turkey', 'niger', 'guinea', 'congo', 'mexico', 'ireland', 'samoa']);
const clean = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Without a Country, covered country names are matched in the subject and region; a locality always comes with its Country.
 * Ambiguous names are held back, and '0' stands in their place so the words around them do not join into another name.
 */
export function autoMatchText(input: Pick<InformationDomainRequest, 'subject' | 'region'>) {
  const words = clean([input.subject, input.region].filter(Boolean).join(' ')).split(' ').filter(Boolean);
  const held = [...new Set(words.filter(word => AMBIGUOUS.has(word)))].map(word => word.charAt(0).toUpperCase() + word.slice(1));
  return { text: words.map(word => AMBIGUOUS.has(word) ? '0' : word).join(' '), held };
}

/** A country matched only inside a longer matched name ("Sudan" inside "South Sudan") is not a match of its own. */
export function longestMatches(text: string, countries: string[]) {
  let masked = ` ${clean(text)} `;
  const kept = new Set<string>();
  for (const name of [...new Set(countries.map(clean))].filter(Boolean).sort((a, b) => b.length - a.length)) {
    const pattern = new RegExp(`(?<= )${escape(name)}(?= )`, 'gu');
    if (pattern.test(masked)) { kept.add(name); masked = masked.replace(pattern, '0'); }
  }
  return kept;
}

const heldNames = (held: string[]) => `${held.map(name => `“${name}”`).join(', ')} can ${held.length > 1 ? 'each ' : ''}refer to more than one place or thing`;

/** A fresh table read on each analysis; review timestamps are never substituted for source dates. */
export async function countryPmesiiContext(input: InformationDomainRequest, read?: (subject: string, country?: string) => Promise<Record<string, unknown>[]>): Promise<CountryPmesiiContext> {
  const readAt = new Date().toISOString();
  const auto = input.country?.trim() ? null : autoMatchText(input), held = auto?.held ?? [];
  try {
    const readRows = read ?? (await import('./pmesii-store')).loadCountryPmesiiRows;
    // Nothing is read when every place word was held back.
    const found = auto && !/\p{L}/u.test(auto.text) ? [] : await readRows(auto ? auto.text : input.subject, input.country);
    const matched = auto ? longestMatches(auto.text, found.map(row => typeof row.Country === 'string' ? row.Country : '')) : null;
    const rows = matched ? found.filter(row => typeof row.Country === 'string' && matched.has(clean(row.Country))) : found;
    const cells: CountryPmesiiCell[] = rows.slice(0, 108).flatMap(row => {
      const str = (key: string, max = 800) => typeof row[key] === 'string' ? row[key].slice(0, max) : '';
      const country = str('Country', 100), variable = str('Variable', 100), factor = str('Factor', 100);
      if (!country || !variable || !factor) return [];
      const assessment = str('Assessment', 1400), source = str('Source_URL', 3000), asOf = str('As_Of', 100), stamp = Date.parse(asOf);
      const status = !assessment.trim() ? 'unassessed' : row.Status === 'stale' || !Number.isFinite(stamp) || stamp > Date.now() || Date.now() - stamp >= 7 * 86_400_000 || !publicHttps(source) ? 'stale' : 'current';
      return [{ country, variable, factor, guideline: str('Guideline'), assessment, ...(publicHttps(source) ? { sourceUrl: source } : {}), asOf, reviewed: str('Reviewed', 200), status }];
    });
    const countries = [...new Set(cells.map(cell => cell.country))], assessed = cells.filter(cell => cell.assessment.trim()).length, stale = cells.filter(cell => cell.status === 'stale').length;
    const notice = cells.length
      ? `${cells.length} Country PMESII cells loaded for ${countries.join(', ')}; ${assessed} assessed, ${stale} stale, ${cells.length - assessed} unassessed. Saved assessments are context, not independently verified evidence. Daily source review maintains the running table; this analysis does not overwrite it.${held.length ? ` ${heldNames(held)} and ${held.length > 1 ? 'were' : 'was'} not matched; set Country to load the country you mean.` : ''}`
      : input.country ? `No Country PMESII rows found for “${input.country}”. Country coverage is limited to the running table.`
      : held.length ? `${heldNames(held)}, so no Country PMESII table was loaded automatically. Set Country to include the running table for the country you mean.`
      : 'No covered country name matched the subject or region. Set Country to include its running PMESII table.';
    return { countries, cells, readAt, notice };
  } catch {
    return { countries: [], cells: [], readAt, notice: 'Country PMESII could not be read. This analysis has no saved country context; try again to include the latest running table.' };
  }
}
