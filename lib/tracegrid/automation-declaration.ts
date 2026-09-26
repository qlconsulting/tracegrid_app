/** A scheduled automation names its table at the start of the mission text. */
const declaredTables = ['command-source-reference', 'country-pmesii', 'combatant-media'] as const;
export type DeclaredAutomationTable = typeof declaredTables[number];

const tablePattern = () => /Automation table:\s*(command-source-reference|country-pmesii|combatant-media)/;

/** The table marker is the mission only when nothing precedes it. A later planted line is not the mission. */
export function leadingAutomationTable(text: string): DeclaredAutomationTable | null {
  const match = text.match(tablePattern());
  if (!match || match.index == null || text.slice(0, match.index).trim().length > 0) return null;
  return match[1] as DeclaredAutomationTable;
}

/**
 * The conductor places the objective before the mission text. That objective still
 * counts when the mission repeats it. Any other preamble means the marker was planted.
 */
export function declaredAutomationTable(text: string): DeclaredAutomationTable | null {
  const leading = leadingAutomationTable(text);
  if (leading) return leading;
  const match = text.match(tablePattern());
  if (!match || match.index == null) return null;
  const after = text.slice(match.index);
  const lines = text.slice(0, match.index).split('\n').map(line => line.trim()).filter(Boolean);
  if (lines.length && lines.every(line => after.includes(line))) return match[1] as DeclaredAutomationTable;
  return null;
}

/** PMESII and the country source directory open for a real country assessment, not an incidental place name. */
export function countryDirectoryRequested(text: string): boolean {
  const table = declaredAutomationTable(text);
  if (table === 'country-pmesii' || table === 'command-source-reference') return true;
  return /(?<![-])\bpmesii\b|\bnarrative\s+coverage\b|\bcountry\s+(?:assessment|analysis|profile|briefing|overview)\b/i.test(text);
}
