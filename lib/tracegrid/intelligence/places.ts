import { countryCodeFor } from './country-codes';
import { GENC_CODES } from './genc-codes';

/*
 * The place check on the Information Domain Analysis and Entity Search intakes (owner approval, 2026-10-15: "Place
 * check on the form. Country must match the country list already in the code. A region entered as a country (or the
 * reverse), or a country outside its region, gets a correction before Run. For Entity Search this applies to its
 * single location field.").
 *
 * Client-safe: the forms show each correction with one-click fixes, and the request schemas refuse the same problems
 * on the server. The country list is the GENC list with its aliases (country-codes.ts). Region membership is
 * deliberately generous (edge and transcontinental countries, territories, the usual broader readings of a name), so a
 * correction is only ever for a clear mismatch; a region the table does not know is never corrected.
 */

export type PlaceField = 'region' | 'country' | 'locality' | 'location';
/** A one-click correction: the field values it sets. Every fix offered leaves no place problem behind. */
export type PlaceFix = { label: string; set: Partial<Record<PlaceField, string>> };
export type PlaceProblem = { field: PlaceField; message: string; fixes: PlaceFix[] };
export type PlaceInput = { region?: string; country?: string; locality?: string };

const NAMES = new Map(GENC_CODES.map(([alpha3, , name]) => [alpha3, name]));
const ALPHA3 = new Set(GENC_CODES.map(([alpha3]) => alpha3));

/* ---------- the home blocks: every code on the list sits in exactly one, which names its home region ---------- */

const NORTH_AMERICA = ['USA', 'CAN', 'MEX', 'GRL', 'BMU', 'SPM'];
const CENTRAL_AMERICA = ['BLZ', 'CRI', 'SLV', 'GTM', 'HND', 'NIC', 'PAN', 'CPT'];
const CARIBBEAN = ['AIA', 'ATG', 'ABW', 'BHS', 'BRB', 'VGB', 'CYM', 'CUB', 'CUW', 'DMA', 'DOM', 'GRD', 'GLP', 'HTI', 'JAM', 'MTQ', 'MSR', 'PRI', 'BLM', 'KNA', 'LCA', 'MAF', 'VCT', 'SXM', 'TTO', 'TCA', 'VIR', 'XNV'];
const SOUTH_AMERICA = ['ARG', 'BOL', 'BRA', 'CHL', 'COL', 'ECU', 'FLK', 'GUF', 'GUY', 'PRY', 'PER', 'SUR', 'URY', 'VEN', 'SGS'];
const NORTHERN_EUROPE = ['DNK', 'EST', 'FIN', 'ISL', 'IRL', 'LVA', 'LTU', 'NOR', 'SWE', 'GBR', 'FRO', 'IMN', 'GGY', 'JEY', 'XSV', 'XJM'];
const WESTERN_EUROPE = ['AUT', 'BEL', 'FRA', 'DEU', 'LIE', 'LUX', 'MCO', 'NLD', 'CHE'];
const SOUTHERN_EUROPE = ['ALB', 'AND', 'BIH', 'HRV', 'GIB', 'GRC', 'VAT', 'ITA', 'MLT', 'MNE', 'MKD', 'PRT', 'SMR', 'SRB', 'SVN', 'ESP', 'XKS', 'CYP', 'XQZ', 'XXD'];
const EASTERN_EUROPE = ['BLR', 'BGR', 'CZE', 'HUN', 'MDA', 'POL', 'ROU', 'RUS', 'SVK', 'UKR'];
const CAUCASUS = ['ARM', 'AZE', 'GEO'];
const CENTRAL_ASIA = ['KAZ', 'KGZ', 'TJK', 'TKM', 'UZB'];
const MIDDLE_EAST = ['BHR', 'IRN', 'IRQ', 'ISR', 'JOR', 'KWT', 'LBN', 'OMN', 'QAT', 'SAU', 'SYR', 'TUR', 'ARE', 'YEM', 'XWB', 'XGZ'];
const NORTH_AFRICA = ['DZA', 'EGY', 'LBY', 'MAR', 'SDN', 'TUN', 'ESH'];
const WEST_AFRICA = ['BEN', 'BFA', 'CPV', 'CIV', 'GMB', 'GHA', 'GIN', 'GNB', 'LBR', 'MLI', 'MRT', 'NER', 'NGA', 'SEN', 'SLE', 'TGO', 'SHN'];
const CENTRAL_AFRICA = ['AGO', 'CMR', 'CAF', 'TCD', 'COD', 'COG', 'GNQ', 'GAB', 'STP'];
const EAST_AFRICA = ['BDI', 'COM', 'DJI', 'ERI', 'ETH', 'KEN', 'MDG', 'MWI', 'MUS', 'MYT', 'MOZ', 'REU', 'RWA', 'SYC', 'SOM', 'SSD', 'TZA', 'UGA', 'ZMB', 'ZWE', 'IOT'];
const SOUTHERN_AFRICA = ['BWA', 'LSO', 'NAM', 'ZAF', 'SWZ'];
const SOUTH_ASIA = ['AFG', 'BGD', 'BTN', 'IND', 'MDV', 'NPL', 'PAK', 'LKA'];
const EAST_ASIA = ['CHN', 'HKG', 'MAC', 'JPN', 'PRK', 'KOR', 'MNG', 'TWN'];
const SOUTHEAST_ASIA = ['BRN', 'KHM', 'IDN', 'LAO', 'MYS', 'MMR', 'PHL', 'SGP', 'THA', 'TLS', 'VNM', 'XPR', 'XSP', 'CXR', 'CCK'];
const OCEANIA = ['AUS', 'NZL', 'NFK', 'PNG', 'FJI', 'SLB', 'VUT', 'NCL', 'KIR', 'MHL', 'FSM', 'NRU', 'PLW', 'GUM', 'MNP', 'ASM', 'COK', 'PYF', 'NIU', 'PCN', 'WSM', 'TKL', 'TON', 'TUV', 'WLF', 'XAC', 'XCS', 'XBK', 'XHO', 'XJV', 'XJA', 'XKR', 'XMW', 'XPL', 'XWK', 'HMD'];
const ANTARCTICA = ['ATA', 'ATF', 'BVT'];

/** The home blocks by name, in the order a correction suggests them. */
export const HOME_BLOCKS: readonly (readonly [string, readonly string[]])[] = [
  ['North America', NORTH_AMERICA], ['Central America', CENTRAL_AMERICA], ['Caribbean', CARIBBEAN], ['South America', SOUTH_AMERICA],
  ['Northern Europe', NORTHERN_EUROPE], ['Western Europe', WESTERN_EUROPE], ['Southern Europe', SOUTHERN_EUROPE], ['Eastern Europe', EASTERN_EUROPE],
  ['Caucasus', CAUCASUS], ['Central Asia', CENTRAL_ASIA], ['Middle East', MIDDLE_EAST],
  ['North Africa', NORTH_AFRICA], ['West Africa', WEST_AFRICA], ['Central Africa', CENTRAL_AFRICA], ['East Africa', EAST_AFRICA], ['Southern Africa', SOUTHERN_AFRICA],
  ['South Asia', SOUTH_ASIA], ['East Asia', EAST_ASIA], ['Southeast Asia', SOUTHEAST_ASIA], ['Oceania', OCEANIA], ['Antarctica', ANTARCTICA],
];
const HOME = new Map<string, string>();
for (const [name, codes] of HOME_BLOCKS) for (const code of codes) if (!HOME.has(code)) HOME.set(code, name);
/** The region a correction suggests for a country on the list: its home block. */
export const homeRegion = (code: string) => HOME.get(code) ?? '';

const EUROPE = [...NORTHERN_EUROPE, ...WESTERN_EUROPE, ...SOUTHERN_EUROPE, ...EASTERN_EUROPE];
const AFRICA = [...NORTH_AFRICA, ...WEST_AFRICA, ...CENTRAL_AFRICA, ...EAST_AFRICA, ...SOUTHERN_AFRICA];
const ASIA = [...MIDDLE_EAST, ...CAUCASUS, ...CENTRAL_ASIA, ...SOUTH_ASIA, ...EAST_ASIA, ...SOUTHEAST_ASIA];
const AMERICAS = [...NORTH_AMERICA, ...CENTRAL_AMERICA, ...CARIBBEAN, ...SOUTH_AMERICA];
const PACIFIC_ASIA = [...EAST_ASIA, ...SOUTHEAST_ASIA, ...SOUTH_ASIA, ...OCEANIA];
/** Spain and Portugal for the Canary Islands, Ceuta, Melilla and Madeira. */
const IBERIA = ['ESP', 'PRT'];
/** Countries whose territories in the Caribbean the list does not carry on their own (Bonaire, Sint Eustatius and Saba) or that analysts write by the country. */
const CARIBBEAN_POWERS = ['NLD', 'FRA', 'GBR', 'USA'];
const CENTRAL_EUROPE = ['AUT', 'CZE', 'DEU', 'HUN', 'LIE', 'POL', 'SVK', 'SVN', 'CHE', 'HRV', 'ROU', 'LUX'];
const EAST_AFRICAN_COAST = ['KEN', 'TZA', 'MOZ', 'SOM', 'MDG', 'MUS', 'SYC', 'COM', 'REU', 'MYT', 'ZAF', 'DJI', 'ERI'];

/**
 * Regions the check knows: a name, the names it is also written as, and generous membership by GENC code. Names are
 * matched after normalizing case, accents, punctuation, a leading "the" and a trailing "region", "area", "AOR" or
 * "theater"; the combatant command areas follow the Unified Command Plan with their neighbors included.
 */
const REGION_TABLE: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  ['Global', ['worldwide', 'world', 'international', 'multi regional', 'global multi regional', 'multiregional', 'all regions', 'transnational', 'global and multi regional'], [...ALPHA3]],
  ['Africa', ['african continent', 'african union'], [...AFRICA, 'ATF', ...IBERIA]],
  ['Sub-Saharan Africa', ['subsaharan africa', 'sub saharan', 'ssa'], AFRICA.filter(code => !['DZA', 'EGY', 'LBY', 'MAR', 'TUN', 'ESH'].includes(code))],
  ['North Africa', ['northern africa'], [...NORTH_AFRICA, 'MRT', ...IBERIA]],
  ['Maghreb', ['greater maghreb', 'maghrib'], ['DZA', 'LBY', 'MAR', 'MRT', 'TUN', 'ESH', 'ESP']],
  ['West Africa', ['western africa', 'ecowas'], [...WEST_AFRICA, 'CMR', 'TCD', ...IBERIA]],
  ['Central Africa', ['middle africa', 'eccas'], [...CENTRAL_AFRICA, 'BDI', 'RWA', 'SSD']],
  ['East Africa', ['eastern africa', 'eac', 'east african community'], [...EAST_AFRICA, 'SDN', 'COD']],
  ['Horn of Africa', ['greater horn of africa', 'igad'], ['DJI', 'ERI', 'ETH', 'SOM', 'KEN', 'SDN', 'SSD', 'UGA', 'YEM']],
  ['Southern Africa', ['sadc'], [...SOUTHERN_AFRICA, 'AGO', 'MOZ', 'MWI', 'ZMB', 'ZWE', 'MDG', 'MUS', 'COM', 'SYC', 'REU', 'MYT', 'COD', 'TZA']],
  // With the coastal states its conflicts reach (Benin, Togo, Ghana, Côte d'Ivoire).
  ['Sahel', ['sahara', 'sahel and sahara', 'sahara and sahel', 'sahelian', 'saharan', 'sahel sahara'], ['SEN', 'GMB', 'GIN', 'MRT', 'MLI', 'BFA', 'NER', 'NGA', 'TCD', 'CMR', 'CAF', 'SDN', 'SSD', 'ERI', 'ETH', 'DJI', 'DZA', 'LBY', 'EGY', 'MAR', 'TUN', 'ESH', 'BEN', 'TGO', 'GHA', 'CIV']],
  ['Gulf of Guinea', [], ['NGA', 'GHA', 'CIV', 'TGO', 'BEN', 'CMR', 'GNQ', 'GAB', 'STP', 'LBR', 'SLE', 'GIN', 'GNB', 'AGO', 'COG', 'COD']],
  ['African Great Lakes', ['great lakes region of africa', 'great lakes of africa'], ['BDI', 'COD', 'KEN', 'RWA', 'TZA', 'UGA', 'ZMB', 'MWI', 'SSD']],
  ['Congo Basin', ['congo', 'congo river basin'], ['COD', 'COG', 'CMR', 'CAF', 'GAB', 'GNQ', 'AGO']],
  ['Middle East', ['mideast', 'mid east', 'near east', 'greater middle east', 'southwest asia', 'south west asia', 'western asia', 'west asia'],
    [...MIDDLE_EAST, ...CAUCASUS, 'CYP', 'EGY', 'LBY', 'SDN', 'AFG', 'PAK', 'DZA', 'MAR', 'TUN', 'MRT', 'ESH', 'DJI', 'ERI', 'SOM', 'ETH', 'XQZ', 'XXD']],
  ['Middle East and North Africa', ['mena', 'middle east north africa', 'north africa and middle east', 'north africa and the middle east', 'near east and north africa', 'nena', 'mena and turkey', 'menat'],
    [...MIDDLE_EAST, ...NORTH_AFRICA, ...CAUCASUS, 'MRT', 'CYP', 'AFG', 'PAK', 'DJI', 'ERI', 'SOM', 'XQZ', 'XXD', 'ESP']],
  ['Levant', ['levantine'], ['ISR', 'JOR', 'LBN', 'SYR', 'XWB', 'XGZ', 'CYP', 'TUR', 'IRQ', 'EGY', 'XQZ', 'XXD']],
  // The sea and its shores, and the World Health Organization's Eastern Mediterranean Region.
  ['Eastern Mediterranean', ['east mediterranean', 'eastern med', 'east med'],
    ['GRC', 'CYP', 'TUR', 'SYR', 'LBN', 'ISR', 'XWB', 'XGZ', 'JOR', 'EGY', 'LBY', 'IRQ', 'XQZ', 'XXD', 'ITA', 'MLT', 'ALB', 'BGR', 'MKD', 'TUN',
      'AFG', 'BHR', 'DJI', 'IRN', 'KWT', 'MAR', 'OMN', 'PAK', 'QAT', 'SAU', 'SOM', 'SDN', 'ARE', 'YEM']],
  // "Gulf" and "Gulf States" also name the Gulf of Mexico and the U.S. states on it.
  ['Gulf', ['persian gulf', 'arabian gulf', 'gulf states', 'gulf countries', 'gulf arab states', 'gcc', 'gulf cooperation council'], ['SAU', 'ARE', 'QAT', 'BHR', 'KWT', 'OMN', 'IRQ', 'IRN', 'YEM', 'USA', 'MEX', 'CUB']],
  ['Arabian Peninsula', ['arabia'], ['SAU', 'YEM', 'OMN', 'ARE', 'QAT', 'BHR', 'KWT', 'JOR', 'IRQ']],
  ['Red Sea', ['red sea basin', 'red sea littoral'], ['EGY', 'SDN', 'ERI', 'DJI', 'SAU', 'YEM', 'JOR', 'ISR', 'SOM', 'ETH']],
  ['Palestinian territories', ['palestine', 'palestinian territory', 'occupied palestinian territories', 'occupied palestinian territory', 'opt'], ['XWB', 'XGZ', 'ISR']],
  ['Europe', ['european', 'eu', 'european union', 'continental europe'], [...EUROPE, ...CAUCASUS, 'TUR', 'KAZ', 'GRL', 'ISR', 'GUF', 'GLP', 'MTQ', 'REU', 'MYT', 'MAF']],
  ['Western Europe', ['west europe', 'western european'], [...WESTERN_EUROPE, 'GBR', 'IRL', 'IMN', 'GGY', 'JEY', 'DNK', 'NOR', 'SWE', 'FIN', 'ISL', 'FRO', 'ESP', 'PRT', 'AND', 'GIB', 'ITA', 'SMR', 'VAT', 'MLT', 'GRC', 'CYP', 'XQZ', 'XXD']],
  ['Eastern Europe', ['east europe', 'eastern european', 'eastern bloc', 'former eastern bloc'],
    [...EASTERN_EUROPE, 'EST', 'LVA', 'LTU', 'ALB', 'BIH', 'HRV', 'XKS', 'MNE', 'MKD', 'SRB', 'SVN', ...CAUCASUS, 'KAZ']],
  ['Central Europe', ['central european', 'mitteleuropa', 'visegrad', 'visegrad group', 'v4', 'dach'], CENTRAL_EUROPE],
  ['Central and Eastern Europe', ['cee', 'central eastern europe', 'central and east europe', 'cesee'],
    [...EASTERN_EUROPE, 'EST', 'LVA', 'LTU', 'ALB', 'BIH', 'HRV', 'XKS', 'MNE', 'MKD', 'SRB', 'SVN', ...CAUCASUS, 'KAZ', ...CENTRAL_EUROPE]],
  // Generous: the Netherlands and Germany are often counted, and northwest Russia (Murmansk, Saint Petersburg, Kaliningrad) is in it.
  ['Northern Europe', ['north europe', 'northern european', 'nordic', 'nordics', 'nordic countries', 'scandinavia', 'scandinavian', 'scandinavian countries'], [...NORTHERN_EUROPE, 'GRL', 'NLD', 'DEU', 'RUS']],
  ['Southern Europe', ['south europe', 'southern european', 'mediterranean europe', 'iberia', 'iberian peninsula'], [...SOUTHERN_EUROPE, 'TUR', 'MCO', 'FRA']],
  ['Balkans', ['balkan', 'balkan peninsula', 'western balkans', 'southeast europe', 'southeastern europe', 'south east europe', 'south eastern europe'], ['ALB', 'BIH', 'BGR', 'HRV', 'GRC', 'XKS', 'MNE', 'MKD', 'ROU', 'SRB', 'SVN', 'TUR', 'MDA', 'CYP']],
  ['Baltic states', ['baltics', 'baltic countries', 'baltic republics'], ['EST', 'LVA', 'LTU', 'RUS', 'POL', 'BLR', 'FIN']],
  ['Baltic Sea', ['baltic', 'baltic sea basin', 'baltic and nordic', 'nordic baltic', 'nordic and baltic'], ['EST', 'LVA', 'LTU', 'DNK', 'FIN', 'DEU', 'POL', 'RUS', 'SWE', 'NOR', 'ISL', 'BLR']],
  ['Benelux', ['low countries'], ['BEL', 'NLD', 'LUX']],
  ['British Isles', ['british and irish isles', 'britain and ireland'], ['GBR', 'IRL', 'IMN', 'GGY', 'JEY']],
  ['Caucasus', ['south caucasus', 'southern caucasus', 'transcaucasia', 'north caucasus', 'northern caucasus', 'caucasian'], [...CAUCASUS, 'RUS', 'TUR', 'IRN']],
  ['Black Sea', ['black sea basin', 'wider black sea'], ['BGR', 'GEO', 'ROU', 'RUS', 'TUR', 'UKR', 'MDA', 'ARM', 'AZE', 'GRC']],
  ['Mediterranean', ['mediterranean basin', 'med', 'mediterranean sea'], ['ALB', 'DZA', 'BIH', 'HRV', 'CYP', 'EGY', 'FRA', 'GRC', 'ISR', 'ITA', 'LBN', 'LBY', 'MLT', 'MCO', 'MNE', 'MAR', 'SVN', 'ESP', 'SYR', 'TUN', 'TUR', 'GIB', 'XGZ', 'XWB', 'XQZ', 'XXD', 'PRT', 'JOR', 'VAT', 'SMR', 'AND']],
  ['NATO', ['north atlantic treaty organization', 'nato alliance', 'nato allies', 'nato eastern flank', 'eastern flank', 'transatlantic', 'euro atlantic'], [...EUROPE, ...CAUCASUS, 'TUR', 'USA', 'CAN', 'GRL']],
  ['Eurasia', ['eurasian'], [...EUROPE, ...ASIA, 'EGY', 'GRL']],
  ['Post-Soviet states', ['former soviet union', 'fsu', 'post soviet', 'post soviet space', 'former ussr', 'ussr', 'soviet union', 'cis', 'commonwealth of independent states', 'near abroad'], ['ARM', 'AZE', 'BLR', 'EST', 'GEO', 'KAZ', 'KGZ', 'LVA', 'LTU', 'MDA', 'RUS', 'TJK', 'TKM', 'UKR', 'UZB']],
  ['Arctic', ['arctic circle', 'circumpolar north', 'polar north', 'high north', 'european arctic', 'north pole'], ['CAN', 'DNK', 'FIN', 'ISL', 'NOR', 'RUS', 'SWE', 'USA', 'GRL', 'FRO', 'XSV', 'XJM']],
  ['Antarctica', ['antarctic', 'southern ocean'], [...ANTARCTICA, 'HMD', 'SGS', 'ARG', 'AUS', 'CHL', 'FRA', 'NZL', 'NOR', 'GBR']],
  ['Asia', ['asian', 'asia continent', 'asian continent'], [...ASIA, 'RUS', 'CYP', 'EGY', 'IOT']],
  ['East Asia', ['eastern asia', 'far east', 'east asian'], [...EAST_ASIA, ...SOUTHEAST_ASIA, 'RUS']],
  ['East Asia and Pacific', ['east asia and the pacific', 'eap'], [...EAST_ASIA, ...SOUTHEAST_ASIA, ...OCEANIA, 'RUS']],
  ['Northeast Asia', ['north east asia', 'northeastern asia', 'north eastern asia'], ['CHN', 'JPN', 'KOR', 'PRK', 'MNG', 'RUS', 'TWN', 'HKG', 'MAC']],
  ['Korean Peninsula', ['korea', 'koreas', 'korean'], ['KOR', 'PRK']],
  // Bangladesh for the Rohingya and the Bay of Bengal.
  ['Southeast Asia', ['south east asia', 'southeastern asia', 'south eastern asia', 'se asia', 'sea', 'asean', 'asean countries', 'maritime southeast asia', 'insular southeast asia'], [...SOUTHEAST_ASIA, 'PNG', 'BGD']],
  ['Indochina', ['mainland southeast asia', 'indochinese peninsula', 'indo china'], ['KHM', 'LAO', 'VNM', 'THA', 'MMR', 'MYS', 'SGP']],
  ['Mekong', ['mekong subregion', 'greater mekong', 'greater mekong subregion', 'gms', 'lower mekong', 'mekong basin', 'mekong delta'], ['KHM', 'LAO', 'MMR', 'THA', 'VNM', 'CHN']],
  ['South China Sea', ['scs'], ['CHN', 'TWN', 'VNM', 'PHL', 'MYS', 'BRN', 'IDN', 'SGP', 'THA', 'KHM', 'XPR', 'XSP', 'HKG', 'MAC']],
  // China for Tibet and the Himalayan borders.
  ['South Asia', ['southern asia', 'indian subcontinent', 'subcontinent', 'saarc', 'south asian'], [...SOUTH_ASIA, 'IOT', 'IRN', 'MMR', 'CHN']],
  ['Central Asia', ['central asian', 'inner asia'], [...CENTRAL_ASIA, 'AFG', 'MNG', 'CHN', 'RUS', 'IRN', 'PAK', 'AZE']],
  ['Indo-Pacific', ['indopacific', 'free and open indo pacific', 'foip'], [...PACIFIC_ASIA, 'RUS', 'USA', 'CAN', 'FRA', 'GBR', 'IOT', 'ATA', ...EAST_AFRICAN_COAST, 'OMN', 'YEM', 'ARE', 'SAU', 'IRN']],
  ['Asia-Pacific', ['apac', 'asia and the pacific', 'asia and pacific', 'pacific rim', 'apec', 'pacific', 'pacific ocean', 'transpacific'], [...PACIFIC_ASIA, 'RUS', 'USA', 'CAN', 'MEX', ...CENTRAL_AMERICA, 'PER', 'CHL', 'COL', 'ECU']],
  ['Oceania', ['australasia', 'australia and oceania', 'pacific islands', 'pacific island countries', 'south pacific', 'southwest pacific', 'melanesia', 'micronesia', 'polynesia', 'australia and new zealand'], [...OCEANIA, 'IDN', 'TLS', 'CXR', 'CCK', 'USA', 'CHL']],
  ['Indian Ocean', ['indian ocean rim', 'ior', 'indian ocean littoral'], ['IND', 'LKA', 'MDV', 'PAK', 'BGD', 'MMR', 'THA', 'MYS', 'IDN', 'SGP', 'AUS', 'IRN', 'OMN', 'YEM', 'SAU', 'ARE', 'QAT', 'BHR', 'KWT', 'IRQ', ...EAST_AFRICAN_COAST, 'SDN', 'EGY', 'JOR', 'ISR', 'TLS', 'IOT', 'CXR', 'CCK', 'ATF', 'HMD', 'FRA', 'GBR', 'USA']],
  ['Americas', ['america', 'western hemisphere', 'new world', 'oas', 'organization of american states', 'pan america'], [...AMERICAS, ...CARIBBEAN_POWERS]],
  ['North America', ['northern america', 'north american', 'usmca', 'nafta'], [...NORTH_AMERICA, ...CENTRAL_AMERICA, ...CARIBBEAN]],
  // The Dominican Republic is a member of the Central American Integration System (and of CAFTA-DR).
  ['Central America', ['central american', 'mesoamerica', 'central america and mexico', 'sica', 'cafta dr', 'cafta'], [...CENTRAL_AMERICA, 'MEX', 'COL', 'DOM']],
  ['Caribbean', ['caribbean basin', 'west indies', 'antilles', 'greater antilles', 'lesser antilles', 'caricom', 'caribbean islands'], [...CARIBBEAN, ...CENTRAL_AMERICA, 'GUY', 'SUR', 'GUF', 'BMU', 'COL', 'VEN', 'MEX', ...CARIBBEAN_POWERS]],
  ['Latin America', ['latin american', 'latam', 'latin america and the caribbean', 'latin america and caribbean', 'lac', 'ibero america', 'iberoamerica', 'hispanic america'], [...CENTRAL_AMERICA, ...CARIBBEAN, ...SOUTH_AMERICA, 'MEX', 'NLD', 'FRA']],
  ['South America', ['south american', 'southern america', 'southern cone', 'andes', 'andean', 'andean community', 'amazon', 'amazonia', 'amazon basin', 'guianas', 'mercosur'], [...SOUTH_AMERICA, 'PAN', 'TTO']],
  // The combatant command areas of responsibility (Unified Command Plan), each with its neighbors.
  ['U.S. Indo-Pacific Command', ['indopacom', 'usindopacom', 'indo pacific command', 'us indo pacific command', 'pacom', 'uspacom', 'pacific command', 'us pacific command'], [...PACIFIC_ASIA, 'RUS', 'USA', 'ATA', 'IOT']],
  ['U.S. Central Command', ['centcom', 'uscentcom', 'central command', 'us central command'], [...MIDDLE_EAST, ...CENTRAL_ASIA, ...CAUCASUS, 'AFG', 'PAK', 'EGY', 'CYP', 'SDN', 'DJI', 'ERI', 'SOM', 'XQZ', 'XXD']],
  ['U.S. European Command', ['eucom', 'useucom', 'european command', 'us european command'], [...EUROPE, ...CAUCASUS, 'TUR', 'ISR', 'GRL', 'KAZ']],
  ['U.S. Africa Command', ['africom', 'usafricom', 'africa command', 'us africa command'], [...AFRICA, 'ATF', 'IOT']],
  ['U.S. Southern Command', ['southcom', 'ussouthcom', 'southern command', 'us southern command'], [...CENTRAL_AMERICA, ...CARIBBEAN, ...SOUTH_AMERICA, 'MEX']],
  ['U.S. Northern Command', ['northcom', 'usnorthcom', 'northern command', 'us northern command'], [...NORTH_AMERICA, ...CARIBBEAN]],
];

/** Normalizes a written name: case, accents and punctuation; a leading "the"; a trailing "region", "area", "AOR" or "theater". */
export function placeKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\bu s a\b/g, 'usa').replace(/\bu s\b/g, 'us').replace(/\bu k\b/g, 'uk')
    .replace(/^the /, '')
    .replace(/ (?:area of responsibility|aor|areas|area|theater|theatre|regions|region|subregion|zone)$/, '')
    .replace(/^the /, '').trim();
}

export type KnownRegion = { name: string; members: ReadonlySet<string> };
const REGIONS: KnownRegion[] = REGION_TABLE.map(([name, , members]) => ({ name, members: new Set(members) }));
const REGION_BY_KEY = new Map<string, KnownRegion>();
REGION_TABLE.forEach(([name, aliases], index) => { for (const alias of [name, ...aliases]) { const key = placeKey(alias); if (key && !REGION_BY_KEY.has(key)) REGION_BY_KEY.set(key, REGIONS[index]); } });
/** Every region the check knows, by name. */
export const KNOWN_REGIONS: readonly KnownRegion[] = REGIONS;

/** A region the check knows by any of its names, or null for one it does not know (never corrected). */
export function regionNamed(value: string): KnownRegion | null {
  const key = placeKey(value);
  return key ? REGION_BY_KEY.get(key) ?? null : null;
}

/** A country on the list (a GENC name or code, or one of the list's aliases), with the list's own name for it. */
export function countryNamed(value: string): { code: string; name: string } | null {
  const code = value.trim() ? countryCodeFor(value) : '';
  return code ? { code, name: NAMES.get(code) ?? code } : null;
}

/** Names the list writes another way: shown as a correction to the list's own name, since only that name loads the country's references. */
const VARIANTS: Readonly<Record<string, string>> = {
  'viet nam': 'VNM', 'socialist republic of vietnam': 'VNM', 'lao pdr': 'LAO', 'lao': 'LAO', 'lao peoples democratic republic': 'LAO',
  'republic of korea': 'KOR', 'korea republic of': 'KOR', 'rok': 'KOR', 's korea': 'KOR', 'korea south': 'KOR',
  'democratic peoples republic of korea': 'PRK', 'dprk': 'PRK', 'n korea': 'PRK', 'korea north': 'PRK',
  'prc': 'CHN', 'peoples republic of china': 'CHN', 'mainland china': 'CHN', 'roc': 'TWN', 'republic of china': 'TWN', 'chinese taipei': 'TWN',
  'holland': 'NLD', 'republic of ireland': 'IRL', 'eire': 'IRL', 'bosnia': 'BIH', 'herzegovina': 'BIH', 'trinidad': 'TTO', 'tobago': 'TTO',
  'antigua': 'ATG', 'barbuda': 'ATG', 'st lucia': 'LCA', 'st kitts': 'KNA', 'st kitts and nevis': 'KNA', 'saint kitts': 'KNA', 'st vincent': 'VCT', 'saint vincent': 'VCT',
  'st vincent and the grenadines': 'VCT', 'kyrgyz republic': 'KGZ', 'kirghizia': 'KGZ', 'brasil': 'BRA', 'deutschland': 'DEU', 'espana': 'ESP', 'italia': 'ITA',
  'nippon': 'JPN', 'nihon': 'JPN', 'persia': 'IRN', 'islamic republic of iran': 'IRN', 'iran islamic republic of': 'IRN', 'syrian arab republic': 'SYR',
  'slovak republic': 'SVK', 'czech': 'CZE', 'us': 'USA', 'usa': 'USA', 'america': 'USA', 'united states america': 'USA', 'uk': 'GBR',
  'emirates': 'ARE', 'ksa': 'SAU', 'kingdom of saudi arabia': 'SAU', 'dr congo': 'COD', 'democratic republic of congo': 'COD', 'congo kinshasa': 'COD',
  'congo brazzaville': 'COG', 'republic of congo': 'COG', 'cote divoire': 'CIV', 'timor leste': 'TLS', 'fyrom': 'MKD', 'belorussia': 'BLR', 'byelorussia': 'BLR',
  'moldavia': 'MDA', 'republic of moldova': 'MDA', 'gaza': 'XGZ', 'the vatican': 'VAT', 'vatican city state': 'VAT', 'sao tome': 'STP', 'st helena': 'SHN', 'saint helena': 'SHN',
  'falklands': 'FLK', 'malvinas': 'FLK', 'st martin': 'MAF', 'st barts': 'BLM', 'saint barts': 'BLM', 'st barthelemy': 'BLM', 'us virgin islands': 'VIR', 'usvi': 'VIR',
  'bvi': 'VGB', 'guinea bissau': 'GNB', 'papua': 'PNG', 'png': 'PNG', 'uae': 'ARE', 'drc': 'COD',
};
/**
 * Variant names safe to correct where they could name something else: inside free text (a location line) and in the
 * Region field. "Holland", "Papua" and "Moldavia" name regions inside countries; "St. Helena", "St. Martin" and
 * "Sao Tome" name towns; "America" names a region.
 */
const STRICT_VARIANTS = new Set(Object.keys(VARIANTS).filter(name => ![
  'holland', 'america', 'persia', 'papua', 'lao', 'czech', 'us', 'usa', 'uk', 'gaza', 'trinidad', 'tobago', 'antigua', 'barbuda', 'bosnia', 'herzegovina',
  'emirates', 'st helena', 'saint helena', 'st martin', 'sao tome', 'moldavia',
].includes(name)));
/** Variant names that also name a region inside another country on the list: the correction offers that reading too. */
const ALSO_A_PART: Readonly<Record<string, string>> = { papua: 'IDN', moldavia: 'ROU' };
/** One name the list carries for more than one entry: each is offered. */
const AMBIGUOUS: Readonly<Record<string, readonly string[]>> = { korea: ['KOR', 'PRK'], congo: ['COD', 'COG'], 'virgin islands': ['VIR', 'VGB'], 'the congo': ['COD', 'COG'], micronesia: ['FSM'] };
/** Parts of a country on the list that people write as countries: corrected to the country, with the part in Locality. */
const PARTS: Readonly<Record<string, string>> = { england: 'GBR', scotland: 'GBR', wales: 'GBR', 'northern ireland': 'GBR', hawaii: 'USA', alaska: 'USA' };
/** Short forms a region field may hold for a country (other two- and three-letter strings can name a region: NA, ME, SEA). */
const SHORT_COUNTRIES: Readonly<Record<string, string>> = { us: 'USA', usa: 'USA', uk: 'GBR', uae: 'ARE', prc: 'CHN', rok: 'KOR', dprk: 'PRK', ksa: 'SAU', drc: 'COD' };

const listName = (code: string) => NAMES.get(code) ?? code;
/** The list's name as a sentence reads it ("the United Kingdom"). */
const theName = (code: string) => ['GBR', 'USA', 'NLD', 'PHL', 'ARE', 'DOM', 'CAF'].includes(code) ? `the ${listName(code)}` : listName(code);
const sentenceStart = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
/** A known region as a sentence names it: a combatant command by its area, any other as the analyst wrote it. */
const regionPhrase = (written: string, region: KnownRegion) => region.name.startsWith('U.S. ') ? `the ${region.name} area` : written.trim();
const quote = (value: string) => `“${value.trim().replace(/\s+/g, ' ')}”`;

/** The Damerau–Levenshtein distance, bounded: anything past `max` is max + 1. */
function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) rows.push([i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = max + 1;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      best = Math.min(best, rows[i][j]);
    }
    if (best > max) return max + 1;
  }
  return rows[a.length][b.length];
}
const LIST_KEYS = [...NAMES.entries()].map(([code, name]) => [placeKey(name), code] as const);
/** Close spellings of names on the list, nearest first (at most three). */
function nearCountries(value: string): string[] {
  const key = placeKey(value);
  if (key.length < 4) return [];
  const max = key.length >= 7 ? 2 : 1;
  const found = new Map<string, number>();
  for (const [name, code] of LIST_KEYS) { const gap = distance(key, name, max); if (gap <= max && (found.get(code) ?? 9) > gap) found.set(code, gap); }
  return [...found.entries()].sort((a, b) => a[1] - b[1] || listName(a[0]).localeCompare(listName(b[0]))).slice(0, 3).map(([code]) => code);
}

/** A region field's text read as a country on the list, by name (a short string only as a well-known short form). */
function countryInRegionField(value: string): string {
  const key = placeKey(value);
  if (SHORT_COUNTRIES[key]) return SHORT_COUNTRIES[key];
  if (key.replace(/ /g, '').length <= 3) return '';
  return countryCodeFor(value) || (STRICT_VARIANTS.has(key) ? VARIANTS[key] : '');
}

type Values = Required<PlaceInput>;
const clean = (input: PlaceInput): Values => ({ region: input.region?.trim() ?? '', country: input.country?.trim() ?? '', locality: input.locality?.trim() ?? '' });
const apply = (values: Values, fix: PlaceFix): Values => ({ region: fix.set.region ?? values.region, country: fix.set.country ?? values.country, locality: fix.set.locality ?? values.locality });

/** The membership problem for a country on the list in a region the check knows, if it is outside it. */
function outside(code: string, region: string, regionKnown: KnownRegion, values: Values): PlaceProblem | null {
  if (regionKnown.members.has(code)) return null;
  const home = homeRegion(code);
  const hint = code === 'GEO' && ['North America', 'Americas'].includes(regionKnown.name) ? ' If you mean the U.S. state, set Country to United States and put Georgia in Locality.' : ` If ${theName(code)} is an actor rather than the place you are analyzing, list it under Actors of interest instead.`;
  return {
    field: 'country', message: `${sentenceStart(theName(code))} is not in ${regionPhrase(region, regionKnown)}.${hint}`,
    fixes: [
      ...(code === 'GEO' && ['North America', 'Americas'].includes(regionKnown.name) ? [{ label: 'Country United States, Locality Georgia', set: { country: 'United States', locality: values.locality || 'Georgia' } }] : []),
      ...(home ? [{ label: `Use ${home} as Region`, set: { region: home } }] : []),
      { label: 'Clear Region', set: { region: '' } },
    ],
  };
}

function findProblems(values: Values): PlaceProblem[] {
  const problems: PlaceProblem[] = [];
  const { region, country, locality } = values;
  const regionKnown = region ? regionNamed(region) : null;
  const regionAsCountry = region && !regionKnown ? countryInRegionField(region) : '';
  const countryFound = country ? countryNamed(country) : null;
  // A name the list writes another way, or carries for more than one entry, reads as a country before it reads as a region ("America", "Korea").
  const countryKey = country ? placeKey(country) : '';
  const countryAsRegion = country && !countryFound && !PARTS[countryKey] && !AMBIGUOUS[countryKey] && !VARIANTS[countryKey] ? regionNamed(country) : null;

  // Region and Country swapped, in whole or in part.
  if (regionAsCountry && countryAsRegion) {
    const home = homeRegion(regionAsCountry);
    problems.push({
      field: 'country', message: `Region and Country look swapped: ${quote(region)} is on the country list and ${quote(country)} is a region.`,
      fixes: [
        { label: `Swap them`, set: { region: country, country: listName(regionAsCountry) } },
        ...(home ? [{ label: `Country ${listName(regionAsCountry)}, Region ${home}`, set: { country: listName(regionAsCountry), region: home } }] : []),
        { label: `Region ${country}, Country cleared`, set: { region: country, country: '' } },
      ],
    });
  } else {
    if (regionAsCountry) {
      const name = listName(regionAsCountry), home = homeRegion(regionAsCountry);
      if (!country) problems.push({
        field: 'region', message: `${quote(region)} is on the country list, not a region. Move it to Country; Region is for an area larger than a country, such as ${home || 'East Asia'}.`,
        fixes: [{ label: 'Move it to Country', set: { country: name, region: '' } }, ...(home ? [{ label: `Move it to Country, Region ${home}`, set: { country: name, region: home } }] : [])],
      });
      else if (countryFound?.code === regionAsCountry) problems.push({
        field: 'region', message: `${quote(region)} is already the Country. Region is for an area larger than a country, such as ${home || 'East Asia'}.`,
        fixes: [...(home ? [{ label: `Use ${home} as Region`, set: { region: home } }] : []), { label: 'Clear Region', set: { region: '' } }],
      });
      else {
        const countryHome = countryFound ? homeRegion(countryFound.code) : '';
        problems.push({
          field: 'region', message: `${quote(region)} is on the country list, not a region. Region is for an area larger than a country${countryFound ? `, such as ${countryHome || 'the one it is in'}` : ''}; an area inside a country goes in Locality.`,
          fixes: [...(!locality ? [{ label: 'Move it to Locality', set: { locality: region, region: '' } }] : []), ...(countryHome ? [{ label: `Use ${countryHome} as Region`, set: { region: countryHome } }] : []), { label: 'Clear Region', set: { region: '' } }],
        });
      }
    }
    if (country && !countryFound) {
      const part = PARTS[countryKey], variant = VARIANTS[countryKey], choices = AMBIGUOUS[countryKey];
      if (countryAsRegion) problems.push({
        field: 'country', message: `${quote(country)} is a region, not a country on the list. Move it to Region, or enter a country from the list.`,
        fixes: [
          ...(!region ? [{ label: 'Move it to Region', set: { region: country, country: '' } }] : []),
          ...(regionKnown ? [{ label: `Use ${country} as Region`, set: { region: country, country: '' } }] : []),
          { label: 'Clear Country', set: { country: '' } },
        ],
      });
      else if (part) problems.push({
        field: 'country', message: `${quote(country)} is part of ${theName(part)} on the country list. Set Country to ${listName(part)} and put ${country.trim()} in Locality.`,
        fixes: [{ label: `Country ${listName(part)}, Locality ${locality || country.trim()}`, set: { country: listName(part), locality: locality || country.trim() } }],
      });
      else if (choices) problems.push({
        field: 'country', message: choices.length > 1 ? `${quote(country)} matches more than one entry on the country list: ${choices.map(listName).join(' or ')}.` : `${quote(country)} is on the country list as ${listName(choices[0])}.`,
        fixes: choices.map(code => ({ label: listName(code), set: { country: listName(code) } })),
      });
      else if (variant) {
        const within = ALSO_A_PART[countryKey];
        problems.push({
          field: 'country', message: `${quote(country)} is on the country list as ${listName(variant)}.${within ? ` If you mean the region of ${theName(within)}, set Country to ${listName(within)} and put ${country.trim()} in Locality.` : ''}`,
          fixes: [
            { label: `Use ${listName(variant)}`, set: { country: listName(variant) } },
            ...(within ? [{ label: `Country ${listName(within)}, Locality ${locality || country.trim()}`, set: { country: listName(within), locality: locality || country.trim() } }] : []),
          ],
        });
      }
      else {
        const near = nearCountries(country);
        problems.push({
          field: 'country', message: `${quote(country)} is not on the country list.${near.length ? ` Did you mean ${near.map(listName).join(', ')}?` : ''} Enter a country from the list, by name or code; a province, state, city or area goes in Locality.`,
          fixes: near.map(code => ({ label: listName(code), set: { country: listName(code) } })),
        });
      }
    }
  }
  // A country on the list outside a region the check knows. Locality is never corrected: an area inside a country often
  // shares a region's name (the Amazon, the Mekong Delta, the North Caucasus, the Sahel, the Arctic).
  if (regionKnown && countryFound) { const problem = outside(countryFound.code, region, regionKnown, values); if (problem) problems.push(problem); }
  return problems;
}

/**
 * Corrections for the Information Domain Analysis geography: a Country not on the list, a region entered as a country
 * or the reverse, and a country outside the region given. Each fix offered resolves every problem.
 */
export function placeProblems(input: PlaceInput): PlaceProblem[] {
  const values = clean(input);
  if (values.region.length > MOST || values.country.length > MOST || values.locality.length > MOST) return [];
  return findProblems(values).map(problem => ({ ...problem, fixes: dedupe(problem.fixes.filter(fix => !findProblems(apply(values, fix)).length)) }));
}

const dedupe = (fixes: PlaceFix[]) => {
  const seen = new Set<string>();
  return fixes.filter(fix => { const key = JSON.stringify(fix.set); if (seen.has(key)) return false; seen.add(key); return true; });
};

/* ---------- Entity Search: one location line ---------- */

/**
 * Coordinates, read from the line with its whitespace collapsed to single spaces: each space in the pattern is a single
 * optional one, so no run of spaces can make the match backtrack.
 */
const COORDINATES = /^([+-]?\d{1,3}(?:\.\d+)?) ?°? ?([NSns])? ?[,; ] ?([+-]?\d{1,3}(?:\.\d+)?) ?°? ?([EWew])?$/;
/** Longer than any field the check serves: the length rule refuses it, and the check reads nothing more. */
const MOST = 300;
/** The parts of a location line: "Hanoi, Vietnam", "Southeast Asia; Laos", "Paris / France". */
const partsOf = (text: string) => text.split(/[,;|\n]+|\s+\/\s+|\s+[–—]\s+/).map(part => part.trim().replace(/[.]+$/, '')).filter(Boolean);
/** A part of a location line read as a country on the list: a name of four or more letters, or an exact three-letter code. */
function locationCountry(part: string): string {
  const letters = part.replace(/[^A-Za-z]/g, '');
  if (/^[A-Z]{3}$/.test(part.trim())) return ALPHA3.has(part.trim()) ? part.trim() : SHORT_COUNTRIES[part.trim().toLowerCase()] ?? '';
  return letters.length >= 4 ? countryCodeFor(part) : '';
}

/** Country names that also name a U.S. state, a province or a town ("Atlanta, Georgia", "Lebanon, Pennsylvania", "Niger State"). */
const SHARED_NAMES = new Set(['GEO', 'JOR', 'LBN', 'MEX', 'PAN', 'PER', 'TCD', 'TUR', 'NER', 'WSM', 'GIN', 'IRL']);

function locationFindings(text: string): PlaceProblem[] {
  const coordinates = COORDINATES.exec(text.replace(/\s+/g, ' ').trim());
  if (coordinates) {
    const lat = Number(coordinates[1]) * (/^[sS]$/.test(coordinates[2] ?? '') ? -1 : 1), lon = Number(coordinates[3]) * (/^[wW]$/.test(coordinates[4] ?? '') ? -1 : 1);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [] : [{ field: 'location', message: 'Coordinates need a latitude between -90 and 90 and a longitude between -180 and 180, for example 17.97, 102.63.', fixes: [{ label: 'Clear the location', set: { location: '' } }] }];
  }
  const key = placeKey(text), choices = AMBIGUOUS[key];
  // A name the list carries for more than one entry ("Korea", "Congo"), standing alone.
  if (choices && !locationCountry(text)) return [{
    field: 'location', message: choices.length > 1 ? `${quote(text)} matches more than one entry on the country list: ${choices.map(listName).join(' or ')}.` : `${quote(text)} is on the country list as ${listName(choices[0])}.`,
    fixes: choices.map(code => ({ label: listName(code), set: { location: listName(code) } })),
  }];
  // A country written another way, standing alone ("Viet Nam", "Korea, Republic of").
  if (STRICT_VARIANTS.has(key) && !countryCodeFor(text)) return [{ field: 'location', message: `${quote(text)} is on the country list as ${listName(VARIANTS[key])}.`, fixes: [{ label: `Use ${listName(VARIANTS[key])}`, set: { location: listName(VARIANTS[key]) } }] }];
  const parts = partsOf(text);
  if (!parts.length) return [];
  const alone = (several: boolean) => {
    const variant = VARIANTS[key];
    if (!several && regionNamed(text)?.name === 'Global') return [{ field: 'location' as const, message: `${quote(text)} names no single place. Leave the location empty for a subject with none, or enter the country, with a city or area if you know one, or coordinates.`, fixes: [{ label: 'Clear the location', set: { location: '' } }] }];
    return [{
      field: 'location' as const, message: `${quote(text)} ${several ? 'names only regions' : `is a region${variant ? `, or ${theName(variant)} written another way` : ''}`}. Enter the country, with a city or area if you know one (for example “Vientiane, Laos”), or coordinates.`,
      fixes: [...(variant ? [{ label: `Use ${listName(variant)}`, set: { location: listName(variant) } }] : []), { label: 'Clear the location', set: { location: '' } }],
    }];
  };
  // The country list is read before the regions: "Palestine", "Antarctica" and "Micronesia" are on it.
  if (!locationCountry(text) && regionNamed(text)) return alone(false);
  const known = parts.map(part => placeKey(part).replace(/ /g, '').length >= 4 && !locationCountry(part) ? regionNamed(part) : null);
  if (known.every(Boolean)) return alone(true);
  // The country of a location line is its last place ("Hanoi, Vietnam"); a shared name counts only when it stands alone.
  let lastIndex = -1;
  known.forEach((region, index) => { if (!region) lastIndex = index; });
  // A region's name followed by a town or state is a town of that name ("Andes, New York", "Levant, Kansas"), not the region.
  const regions = parts.flatMap((part, index) => {
    const region = known[index];
    return region && (index === parts.length - 1 || known[index + 1] || index + 1 === lastIndex) ? [{ part, region }] : [];
  });
  const places = parts.filter(part => !regions.some(item => item.part === part));
  const code = locationCountry(parts[lastIndex]);
  const problems: PlaceProblem[] = [];
  if (regions.length && code && !(SHARED_NAMES.has(code) && places.length > 1) && !regions.some(({ region }) => region.members.has(code))) {
    const home = homeRegion(code), named = regions.map(item => item.part);
    const replaced = parts.map(part => named.includes(part) ? home : part).filter(Boolean).filter((part, index, all) => all.indexOf(part) === index).join(', ');
    const state = code === 'GEO' && regions.some(({ region }) => region.members.has('USA'));
    problems.push({
      field: 'location', message: `${sentenceStart(theName(code))} is not in ${regions.map(({ part, region }) => regionPhrase(part, region)).join(' or ')}.${state ? ' For the U.S. state, write “Georgia, United States”.' : ''}`,
      fixes: dedupe([
        ...(state ? [{ label: 'Georgia, United States', set: { location: [...places.slice(0, -1), 'Georgia', 'United States'].join(', ') } }] : []),
        ...(home ? [{ label: `Use ${home}`, set: { location: replaced } }] : []),
        { label: `Remove ${named.map(quote).join(', ')}`, set: { location: places.join(', ') } },
      ]),
    });
  }
  const last = parts[parts.length - 1], lastKey = last ? placeKey(last) : '';
  if (last && STRICT_VARIANTS.has(lastKey) && !countryCodeFor(last)) {
    const variant = VARIANTS[lastKey];
    problems.push({ field: 'location', message: `${quote(last)} is on the country list as ${listName(variant)}.`, fixes: [{ label: `Use ${listName(variant)}`, set: { location: [...parts.slice(0, -1), listName(variant)].join(', ') } }] });
  }
  return problems;
}

/**
 * Corrections for an Entity Search location line ("Country/locality or coordinates"): coordinates out of range, a region
 * where a country or place belongs, a country outside a region named beside it, and a country written another way than
 * the list writes it. A town, state or area the list does not name is never corrected. Each fix offered resolves them all.
 */
export function locationProblems(input: string | undefined): PlaceProblem[] {
  const text = input?.trim() ?? '';
  if (!text || text.length > MOST) return [];
  return locationFindings(text).map(problem => ({ ...problem, fixes: problem.fixes.filter(fix => { const next = (fix.set.location ?? text).trim(); return !next || !locationFindings(next).length; }) }));
}
