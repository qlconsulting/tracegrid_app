/** Raw media capture for a combatant command's countries. Not analysis, and not a mission or intake read. */
export const COLLECTED_SOURCE_MATERIAL_TABLE = 'tbl9BPfWO89y1HxMvIj';

export const COLLECTED_SOURCE_MATERIAL_FIELDS = {
  sourceKey: 'fldLRSYfza9OzMSSdmf',
  command: 'fld6zKJQjGGQk2oXzBq',
  country: 'fld223pB7WxvCxevgWq',
  region: 'fldho2BrEwRA239OWOP',
  followItUrl: 'fld0qNbBwhnwOX7dtcj',
  articleUrl: 'fldueapP3cBMG2GJU7w',
  observedAt: 'fldqp8J2MsxAtmXN88x',
  title: 'fldvEkOKoQsZkxiVyHn',
  text: 'fldDN6YO2l0O2fi5kU4',
  ingestedAt: 'fld7lawELfUV5ha2w40',
  collectorRunId: 'flduuNR7ZoxcTnJmsZU',
} as const;

/** License Tier 4 Follow.it RSS cap. Captured media must cover countries in each combatant command's area of responsibility. */
export const COLLECTED_SOURCE_FEED_CAP = 8000;

/** The twelve approved feeds stay. Additional feeds are allowed only when they match an existing Combatant Media or Command Source Reference row (command, country, domain), and only up to COLLECTED_SOURCE_FEED_CAP. Rows 13-31 stay rejected. */
export const APPROVED_FOLLOWIT_CAPTURE = [
  { source: 'NBC', command: 'USNORTHCOM', country: 'United States', region: 'US' },
  { source: 'CNN', command: 'USNORTHCOM', country: 'United States', region: 'US' },
  { source: 'CBS', command: 'USNORTHCOM', country: 'United States', region: 'US' },
  { source: 'NPR', command: 'USNORTHCOM', country: 'United States', region: 'US' },
  { source: 'ABC', command: 'USNORTHCOM', country: 'United States', region: 'US' },
  { source: 'Bloomberg', command: 'USNORTHCOM', country: 'United States', region: 'US' },
  { source: 'BBC', command: 'USEUCOM', country: 'United Kingdom', region: 'GB' },
  { source: 'Daily Mail', command: 'USEUCOM', country: 'United Kingdom', region: 'GB' },
  { source: 'Daily Mail', command: 'USEUCOM', country: 'United Kingdom', region: 'GB' },
  { source: 'Guardian', command: 'USEUCOM', country: 'United Kingdom', region: 'GB' },
  { source: 'Economist', command: 'USEUCOM', country: 'United Kingdom', region: 'GB' },
  { source: 'FT', command: 'USEUCOM', country: 'United Kingdom', region: 'GB' },
] as const;
