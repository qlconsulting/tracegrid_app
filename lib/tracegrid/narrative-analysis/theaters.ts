// Narrative Analysis — COCOM theater metadata and the command tree builder.
//
// Client-safe: imports types only. The tree itself is built on the server (the
// page) from the approved COMBATANT_MEDIA list and passed down as props, so the
// client never pulls the server-only media module into its bundle.

import type { CommandId, CocomNode, CountryNode } from './types';

/** Theater subtitle shown next to each command tag (e.g. "USAFRICOM · Africa"). */
export const THEATERS: Record<CommandId, string> = {
  USAFRICOM: 'Africa',
  USCENTCOM: 'Central',
  USEUCOM: 'Europe',
  USINDOPACOM: 'Indo-Pacific',
  USNORTHCOM: 'Homeland',
  USSOUTHCOM: 'Latin America',
};

/** Alphabetical, matching the command list the analyst expects. */
export const COMMAND_ORDER: CommandId[] = ['USAFRICOM', 'USCENTCOM', 'USEUCOM', 'USINDOPACOM', 'USNORTHCOM', 'USSOUTHCOM'];

type MediaLike = { command: string; country: string; outlet: string; domain: string; region: string; homepage: string };

/** Group the approved outlets into a command → country → outlet tree for the cascading selectors. */
export function buildCocomTree(media: MediaLike[]): CocomNode[] {
  return COMMAND_ORDER.map(command => {
    const rows = media.filter(item => item.command === command);
    const byCountry = new Map<string, CountryNode>();
    for (const item of rows) {
      let node = byCountry.get(item.country);
      if (!node) {
        node = { country: item.country, region: item.region, outlets: [] };
        byCountry.set(item.country, node);
      }
      node.outlets.push({ outlet: item.outlet, domain: item.domain, homepage: item.homepage, country: item.country });
    }
    return { command, theater: THEATERS[command], countries: [...byCountry.values()], outletCount: rows.length };
  });
}
