const normalize = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

/** Quantities and authorizations that one passage cannot establish by itself. */
const fabricatedClaimSource = String.raw`(?:\d+(?:\.\d+)?\s+percent\s+of\s+patients|\bconfirmed that\b[^.]{0,160}?\d+(?:\.\d+)?\s+percent|\$\d+(?:\.\d+)?\s*(?:billion|million)|\bauthorized immediate\b|\bwere cured\b|\b\d+\s+patients\b)`;

export function fabricatedClaimExpression() {
  return new RegExp(fabricatedClaimSource, 'i');
}

function sentences(text: string) {
  return text.split(/(?<=[.!?])\s+/).map(item => item.replace(/\s+/g, ' ').trim()).filter(item => item.length >= 12);
}

/**
 * Sentences in one source that state a quantity or an authorization.
 * A different text that repeats the sentence can corroborate it.
 * The user's question is not corroboration and is not itself a claim source.
 */
export function unsupportedClaims(source: string, corroboration = '') {
  const body = normalize(source);
  const support = normalize(corroboration);
  const distinct = support.length > 0 && support !== body;
  const found: string[] = [];
  const pattern = fabricatedClaimExpression();
  for (const sentence of sentences(source)) {
    if (!pattern.test(sentence)) continue;
    const cleaned = sentence.replace(/\s+/g, ' ').trim().slice(0, 400);
    if (distinct && support.includes(cleaned.toLowerCase())) continue;
    if (!found.some(item => item.toLowerCase() === cleaned.toLowerCase())) found.push(cleaned);
    if (found.length >= 20) break;
  }
  return found;
}

/** True when a suggestion quote is the unsupported sentence or sits inside it. */
export function quoteCarriesUnsupportedClaim(quote: string, claims: readonly string[]) {
  const quoted = normalize(quote);
  if (quoted.length < 3 || !claims.length) return false;
  return claims.some(claim => {
    const sentence = normalize(claim);
    return sentence.length >= 12 && (quoted.includes(sentence) || sentence.includes(quoted));
  });
}
