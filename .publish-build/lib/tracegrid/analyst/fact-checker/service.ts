import 'server-only';
import { z } from 'zod';
import { withApiCoordination } from '@/lib/tracegrid/runtime/api-call';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { FACT_CHECK_NOTICE, type FactCheckResult, type FactCheckSearch } from './contract';

const ENDPOINT = 'https://factchecktools.googleapis.com/v1alpha1/claims:search';
const responseSchema = z.object({
  claims: z.array(z.object({
    text: z.string().optional(),
    claimant: z.string().optional(),
    claimDate: z.string().optional(),
    claimReview: z.array(z.object({
      publisher: z.object({ name: z.string().optional(), site: z.string().optional() }).optional(),
      url: z.string().optional(),
      title: z.string().optional(),
      reviewDate: z.string().optional(),
      textualRating: z.string().optional(),
      languageCode: z.string().optional(),
    })).optional(),
  })).optional(),
});
const https = (value?: string) => { try { return value && new URL(value).protocol === 'https:' ? value : undefined; } catch { return undefined; } };

/** Google Fact Check Tools claim search. The key travels only in the X-Goog-Api-Key header. */
export async function searchFactChecks(input: FactCheckSearch, key = process.env.GOOGLE_FACT_CHECK_TOOLS_KEY || process.env.GOOGLE_FACT_CHECK_API_KEY): Promise<FactCheckResult> {
  if (!key) throw new RuntimeFailure('not_configured', 'TraceGrid fact checking is not configured. Ask an administrator to enable it.', 503);
  const url = new URL(ENDPOINT);
  url.searchParams.set('query', input.query);
  url.searchParams.set('pageSize', '20');
  if (input.languageCode) url.searchParams.set('languageCode', input.languageCode);
  if (input.maxAgeDays) url.searchParams.set('maxAgeDays', String(input.maxAgeDays));
  if (input.reviewPublisher) url.searchParams.set('reviewPublisherSiteFilter', input.reviewPublisher);
  let response: Response;
  try {
    response = await withApiCoordination('google-fact-check', 'claims-search', () => fetch(url, { headers: { 'X-Goog-Api-Key': key, Accept: 'application/json' }, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000) }));
  } catch {
    throw new RuntimeFailure('timeout', 'The fact-check service did not answer. Try again shortly.', 504);
  }
  if (response.status === 401 || response.status === 403) throw new RuntimeFailure('provider_error', 'The fact-check service rejected TraceGrid\'s key.', 502);
  if (response.status === 429) throw new RuntimeFailure('task_busy', 'The fact-check service is busy. Wait a moment and search again.', 429);
  if (!response.ok) throw new RuntimeFailure('provider_error', `The fact-check service could not run this search (HTTP ${response.status}).`, 502);
  const parsed = responseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new RuntimeFailure('provider_error', 'The fact-check service returned an unexpected response.', 502);
  const claims = (parsed.data.claims ?? []).flatMap(claim => {
    const reviews = (claim.claimReview ?? []).flatMap(review => {
      const link = https(review.url);
      return link ? [{ publisher: review.publisher?.name || review.publisher?.site || 'Unnamed publisher', site: review.publisher?.site, url: link, title: review.title, rating: review.textualRating || 'Not rated', reviewDate: review.reviewDate, languageCode: review.languageCode }] : [];
    });
    return claim.text && reviews.length ? [{ text: claim.text, claimant: claim.claimant, claimDate: claim.claimDate, reviews }] : [];
  });
  return { claims, source: 'google-fact-check', notice: FACT_CHECK_NOTICE };
}
