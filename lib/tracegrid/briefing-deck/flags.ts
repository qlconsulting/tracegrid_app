import 'server-only';

/*
 * Flags for the title band of a deck about one country, keyed by ISO 3166-1 alpha-2 code. This is reference content,
 * not part of the locked template: each flag is drawn to its published construction, as plain SVG of rect, circle,
 * path and polygon elements with literal attributes, and the template refuses anything else. The full public-domain
 * set is an open decision (docs/governance/briefing-deck-lock.md, open decisions); until then, a country without a
 * flag here shows none.
 */
export const FLAGS: Readonly<Record<string, string>> = {
  // Laos: red, blue (half the height), red; a white disc four fifths the height of the blue band.
  LA: '<svg viewBox="0 0 600 400"><rect width="600" height="400" fill="#ce1126"/><rect y="100" width="600" height="200" fill="#002868"/><circle cx="300" cy="200" r="80" fill="#fff"/></svg>',
  // Türkiye: red field; white crescent and star to the Turkish Flag Law's construction.
  TR: '<svg viewBox="0 0 1200 800"><rect width="1200" height="800" fill="#e30a17"/><circle cx="425" cy="400" r="200" fill="#fff"/><circle cx="475" cy="400" r="160" fill="#e30a17"/><path d="M583.334 400L764.235 458.779 652.431 304.894V495.106L764.235 341.221z" fill="#fff"/></svg>',
};
