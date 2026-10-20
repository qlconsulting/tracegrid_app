// Narrative Analysis — the in-chat command palette.
//
// Operational shortcuts typed into the agent input box. Client-safe (no server
// imports) so the workspace can parse and preview them as the analyst types.

export type PaletteCommand = {
  name: string; // e.g. "/test-narrative"
  arg: string; // e.g. "[message]"
  summary: string;
};

export const PALETTE: PaletteCommand[] = [
  { name: '/test-narrative', arg: '[message]', summary: 'Spin up target survey configurations for a candidate message.' },
  { name: '/check-ads', arg: '[entity]', summary: 'Extract tactical ad hooks and strategic media angles for an entity.' },
  { name: '/theater-diff', arg: '', summary: 'Generate a structural anomaly report on recent state messaging shifts.' },
];

export type ParsedCommand = { command: PaletteCommand; argument: string } | null;

/** Resolve a full input into a palette command, or null for ordinary chat. */
export function parseCommand(input: string): ParsedCommand {
  const text = input.trim();
  if (!text.startsWith('/')) return null;
  const parts = text.split(/\s+/);
  const token = (parts[0] ?? '').toLowerCase();
  const command = PALETTE.find(item => item.name === token);
  if (!command) return null;
  return { command, argument: parts.slice(1).join(' ').trim() };
}

/** Palette entries whose name starts with the typed token, for the live suggestion row. */
export function matchPalette(input: string): PaletteCommand[] {
  const text = input.trim().toLowerCase();
  if (!text.startsWith('/') || text.includes(' ')) return [];
  const token = text.split(/\s+/)[0];
  return PALETTE.filter(item => item.name.startsWith(token));
}
