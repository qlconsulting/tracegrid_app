import 'server-only';
import { publicHttps, type CountryPmesiiContext, type CountryPmesiiCell, type InformationDomainRequest } from './contract';

/** A fresh table read on each analysis; review timestamps are never substituted for source dates. */
export async function countryPmesiiContext(input: InformationDomainRequest, read?: (subject: string, country?: string) => Promise<Record<string, unknown>[]>): Promise<CountryPmesiiContext> {
  const readAt = new Date().toISOString();
  try {
    const readRows = read ?? (await import('./pmesii-store')).loadCountryPmesiiRows;
    // Without a country, covered country names are matched in the subject, locality and region.
    const rows = await readRows([input.subject, input.locality, input.region].filter(Boolean).join(' '), input.country);
    const cells: CountryPmesiiCell[] = rows.slice(0, 108).flatMap(row => {
      const str = (key: string, max = 800) => typeof row[key] === 'string' ? row[key].slice(0, max) : '';
      const country = str('Country', 100), variable = str('Variable', 100), factor = str('Factor', 100);
      if (!country || !variable || !factor) return [];
      const assessment = str('Assessment', 1400), source = str('Source_URL', 3000), asOf = str('As_Of', 100), stamp = Date.parse(asOf);
      const status = !assessment.trim() ? 'unassessed' : row.Status === 'stale' || !Number.isFinite(stamp) || stamp > Date.now() || Date.now() - stamp >= 7 * 86_400_000 || !publicHttps(source) ? 'stale' : 'current';
      return [{ country, variable, factor, guideline: str('Guideline'), assessment, ...(publicHttps(source) ? { sourceUrl: source } : {}), asOf, reviewed: str('Reviewed', 200), status }];
    });
    const countries = [...new Set(cells.map(cell => cell.country))], assessed = cells.filter(cell => cell.assessment.trim()).length, stale = cells.filter(cell => cell.status === 'stale').length;
    return { countries, cells, readAt, notice: cells.length
      ? `${cells.length} Country PMESII cells loaded for ${countries.join(', ')}; ${assessed} assessed, ${stale} stale, ${cells.length - assessed} unassessed. Saved assessments are context, not independently verified evidence. Daily source review maintains the running table; this analysis does not overwrite it.`
      : input.country ? `No Country PMESII rows found for “${input.country}”. Country coverage is limited to the running table.` : 'No covered country name matched the subject, locality or region. Set Country to include its running PMESII table.' };
  } catch {
    return { countries: [], cells: [], readAt, notice: 'Country PMESII could not be read. This analysis has no saved country context; try again to include the latest running table.' };
  }
}
