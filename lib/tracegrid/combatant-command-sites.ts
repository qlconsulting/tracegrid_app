import { COMBATANT_COMMANDS, COMBATANT_MEDIA } from './combatant-media';

export type CombatantCommand = typeof COMBATANT_COMMANDS[number];
export type CommandPageKind = 'website' | 'news';

/** Official public pages. News URLs are the indexed press-release listings. EUCOM lists its latest releases on the command homepage. */
export const COMMAND_SITES: Record<CombatantCommand, { website: string; news: string }> = {
  USNORTHCOM: { website: 'https://www.northcom.mil/', news: 'https://www.northcom.mil/Newsroom/Press-Releases/' },
  USSOUTHCOM: { website: 'https://www.southcom.mil/', news: 'https://www.southcom.mil/News/PressReleases/' },
  USEUCOM: { website: 'https://www.eucom.mil/', news: 'https://www.eucom.mil/' },
  USAFRICOM: { website: 'https://www.africom.mil/', news: 'https://www.africom.mil/media-gallery/press-releases' },
  USCENTCOM: { website: 'https://www.centcom.mil/', news: 'https://www.centcom.mil/MEDIA/PUBLIC-RELEASES/' },
  USINDOPACOM: { website: 'https://www.pacom.mil/', news: 'https://www.pacom.mil/Media/Press-Releases-and-Readouts/' },
};

const regionNames: readonly (readonly [CombatantCommand, string])[] = [
  ['USNORTHCOM', 'North America'],
  ['USNORTHCOM', 'homeland'],
  ['USSOUTHCOM', 'Latin America'],
  ['USSOUTHCOM', 'South America'],
  ['USSOUTHCOM', 'Caribbean'],
  ['USEUCOM', 'Europe'],
  ['USEUCOM', 'Euro-Atlantic'],
  ['USAFRICOM', 'Africa'],
  ['USCENTCOM', 'Middle East'],
  ['USCENTCOM', 'Central Asia'],
  ['USINDOPACOM', 'Indo-Pacific'],
  ['USINDOPACOM', 'Asia-Pacific'],
  ['USINDOPACOM', 'Pacific Command'],
];

const aliases: readonly (readonly [string, string])[] = [
  ['Britain', 'United Kingdom'],
  ['Great Britain', 'United Kingdom'],
  ['UK', 'United Kingdom'],
  ['PRC', 'China'],
  ['Chinese', 'China'],
  ['DPRK', 'North Korea'],
  ['Ukrainian', 'Ukraine'],
  ['Russian', 'Russia'],
  ['Polish', 'Poland'],
  ['German', 'Germany'],
  ['Japanese', 'Japan'],
  ['Iranian', 'Iran'],
  ['Iraqi', 'Iraq'],
  ['Syrian', 'Syria'],
  ['Israeli', 'Israel'],
  ['Yemeni', 'Yemen'],
  ['Libyan', 'Libya'],
  ['Somali', 'Somalia'],
  ['Nigerian', 'Nigeria'],
  ['Kenyan', 'Kenya'],
  ['Mexican', 'Mexico'],
  ['Canadian', 'Canada'],
  ['Cuban', 'Cuba'],
  ['Haitian', 'Haiti'],
  ['Colombian', 'Colombia'],
  ['Venezuelan', 'Venezuela'],
  ['Taiwanese', 'Taiwan'],
  ['Filipino', 'Philippines'],
  ['Philippine', 'Philippines'],
];

const boundary = (value: string) => new RegExp(`(?:^|[^a-z0-9])${value.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[^a-z0-9]|$)`, 'i');

const countryOwner = new Map<string, CombatantCommand>();
for (const item of COMBATANT_MEDIA) if (!countryOwner.has(item.country)) countryOwner.set(item.country, item.command);

/** Geographic command for a country or region named in the mission. Functional commands stay out. */
export function commandsForText(text: string): CombatantCommand[] {
  const expanded = aliases.reduce((value, [from, to]) => value.replace(boundary(from), ` ${to} `), text);
  const found = new Set<CombatantCommand>();
  for (const [country, command] of countryOwner) if (boundary(country).test(expanded)) found.add(command);
  for (const [command, region] of regionNames) if (boundary(region).test(expanded)) found.add(command);
  for (const command of COMBATANT_COMMANDS) {
    const short = command.replace(/^US/, '');
    if (boundary(command).test(expanded) || boundary(short).test(expanded)) found.add(command);
  }
  return COMBATANT_COMMANDS.filter(command => found.has(command));
}

export type CommandSiteRead = {
  command: CombatantCommand;
  kind: CommandPageKind;
  url: string;
  retrieved: boolean;
  text: string;
  error?: string;
};

export type CommandPageReader = (url: string) => Promise<{ text: string }>;

/** Read each owning command's website and news releases before the Mission Conductor plans. */
export async function readCommandSites(text: string, read: CommandPageReader): Promise<CommandSiteRead[]> {
  const reads: CommandSiteRead[] = [];
  const seen = new Map<string, { retrieved: boolean; text: string; error?: string }>();
  for (const command of commandsForText(text)) {
    const site = COMMAND_SITES[command];
    for (const kind of ['website', 'news'] as const) {
      const url = site[kind];
      let cached = seen.get(url);
      if (!cached) {
        try {
          const page = await read(url);
          const body = page.text.replace(/\s+/g, ' ').trim().slice(0, 4000);
          cached = body ? { retrieved: true, text: body } : { retrieved: false, text: '', error: 'The public page returned no readable text.' };
        } catch (error) {
          cached = { retrieved: false, text: '', error: error instanceof Error ? error.message.slice(0, 300) : 'The public page could not be read.' };
        }
        seen.set(url, cached);
      }
      reads.push({ command, kind, url, ...cached });
    }
  }
  return reads;
}

export function commandSitePages(command: CombatantCommand) {
  return [
    { kind: 'website' as const, url: COMMAND_SITES[command].website },
    { kind: 'news' as const, url: COMMAND_SITES[command].news },
  ];
}

/** Production read of one public command page. Tests pass their own reader and do not call this. */
export async function liveCommandPage(url: string) {
  if (process.env.NODE_TEST_CONTEXT) return { text: '' };
  const { retrievePublicSource } = await import('./source-retrieval/direct');
  const page = await retrievePublicSource(url, { signal: AbortSignal.timeout(10000) });
  return { text: page.text };
}
