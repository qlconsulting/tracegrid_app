import { COMBATANT_COMMANDS } from './combatant-media';
import { COMMAND_SITES } from './combatant-command-sites';
import { addedOutlets, addedUs } from './command-source-outlets';

/** Known public outlets and official pages for each covered country. This directory is not the Rival Ads monitor list and has no slot cap. Newly uncovered outlets are appended; the weekly scrub checks the URLs. */
export const referenceCategories = ['us-media', 'foreign-media', 'us-local', 'foreign-local', 'think-tanks', 'academic', 'web', 'intelligence', 'us-government', 'foreign-government', 'media-journals', 'defense'] as const;
export type ReferenceCategory = typeof referenceCategories[number];
export type ReferenceSide = 'country' | 'us-equivalent';
export type CommandName = typeof COMBATANT_COMMANDS[number];

export type SourceReference = {
  key: string;
  command: CommandName;
  country: string;
  category: ReferenceCategory;
  side: ReferenceSide;
  name: string;
  url: string;
  note: string;
  origin: 'seed' | 'discovered';
};

const foreignCategories = ['foreign-media', 'foreign-local', 'think-tanks', 'academic', 'web', 'intelligence', 'foreign-government', 'media-journals', 'defense'] as const satisfies readonly ReferenceCategory[];
const usCategories = ['us-media', 'us-local', 'think-tanks', 'academic', 'web', 'intelligence', 'us-government', 'media-journals', 'defense'] as const satisfies readonly ReferenceCategory[];

/** A foreign category and the U.S. list the conductor should read beside it. */
export const usEquivalentCategory: Record<typeof foreignCategories[number], typeof usCategories[number]> = {
  'foreign-media': 'us-media',
  'foreign-local': 'us-local',
  'think-tanks': 'think-tanks',
  academic: 'academic',
  web: 'web',
  intelligence: 'intelligence',
  'foreign-government': 'us-government',
  'media-journals': 'media-journals',
  defense: 'defense',
};

type Page = { name: string; url: string; note?: string };
type ForeignCountry = {
  command: CommandName;
  country: string;
  sources: Record<typeof foreignCategories[number], Page>;
};

const lead = 'Public page for planning, collection, and validation. Not evidence until the page is collected and reviewed.';
const intel = `${lead} Public reporting only. This is not a classified collection path.`;

const page = (name: string, url: string, note = lead): Page => ({ name, url, note });

/** Countries already carried for each geographic command, including places that have no Rival Ads monitor. Functional commands have no country list. */
const foreignCountries: ForeignCountry[] = [
  { command: 'USNORTHCOM', country: 'Mexico', sources: {
    'foreign-media': page('El Universal', 'https://www.eluniversal.com.mx/'),
    'foreign-local': page('El Informador', 'https://www.informador.mx/', `${lead} Guadalajara metro paper.`),
    'think-tanks': page('Consejo Mexicano de Asuntos Internacionales', 'https://www.consejomexicano.org/'),
    academic: page('Foro Internacional, El Colegio de México', 'https://forointernacional.colmex.mx/'),
    web: page('Government of Mexico', 'https://www.gob.mx/'),
    intelligence: page('Centro Nacional de Inteligencia', 'https://www.gob.mx/cni', intel),
    'foreign-government': page('Presidencia de México', 'https://www.gob.mx/presidencia'),
    'media-journals': page('El Economista', 'https://www.eleconomista.com.mx/'),
    defense: page('Secretaría de la Defensa Nacional', 'https://www.gob.mx/sedena'),
  } },
  { command: 'USNORTHCOM', country: 'Canada', sources: {
    'foreign-media': page('CBC News', 'https://www.cbc.ca/'),
    'foreign-local': page('Toronto Star', 'https://www.thestar.com/', `${lead} Metro daily.`),
    'think-tanks': page('Centre for International Governance Innovation', 'https://www.cigionline.org/'),
    academic: page('International Journal', 'https://journals.sagepub.com/home/ijx'),
    web: page('Government of Canada', 'https://www.canada.ca/en.html'),
    intelligence: page('Canadian Security Intelligence Service', 'https://www.canada.ca/en/security-intelligence-service.html', intel),
    'foreign-government': page('Government of Canada news', 'https://www.canada.ca/en/news.html'),
    'media-journals': page('The Hill Times', 'https://www.hilltimes.com/'),
    defense: page('Department of National Defence', 'https://www.canada.ca/en/department-national-defence.html'),
  } },
  { command: 'USNORTHCOM', country: 'Bahamas', sources: {
    'foreign-media': page('The Nassau Guardian', 'https://thenassauguardian.com/'),
    'foreign-local': page('The Tribune', 'https://www.tribune242.com/', `${lead} Nassau paper used here as the local counterpart to the Guardian.`),
    'think-tanks': page('Inter-American Dialogue', 'https://www.thedialogue.org/', `${lead} Regional institute. The Bahamas has no separate national think-tank homepage on this list.`),
    academic: page('University of The Bahamas', 'https://www.ub.edu.bs/'),
    web: page('Government of The Bahamas', 'https://www.bahamas.gov.bs/'),
    intelligence: page('Royal Bahamas Police Force notices', 'https://www.royalbahamaspolice.org/', intel),
    'foreign-government': page('Bahamas Information Services', 'https://www.bahamas.gov.bs/'),
    'media-journals': page('Eyewitness News', 'https://ewnews.com/'),
    defense: page('Royal Bahamas Defence Force', 'https://www.rbdf.gov.bs/'),
  } },
  { command: 'USNORTHCOM', country: 'Greenland', sources: {
    'foreign-media': page('Sermitsiaq', 'https://sermitsiaq.ag/'),
    'foreign-local': page('KNR', 'https://knr.gl/', `${lead} National public broadcaster, used as the local counterpart.`),
    'think-tanks': page('Danish Institute for International Studies', 'https://www.diis.dk/en', `${lead} Denmark-based institute. Greenland has no separate defence think-tank homepage on this list.`),
    academic: page('Ilisimatusarfik, University of Greenland', 'https://www.uni.gl/'),
    web: page('Naalakkersuisut', 'https://naalakkersuisut.gl/'),
    intelligence: page('Danish Defence Intelligence Service', 'https://www.fe-ddis.dk/', `${intel} Greenland is covered through Danish public reporting.`),
    'foreign-government': page('Naalakkersuisut news', 'https://naalakkersuisut.gl/'),
    'media-journals': page('Sermitsiaq business and society coverage', 'https://sermitsiaq.ag/'),
    defense: page('Danish Armed Forces', 'https://www.forsvaret.dk/en/', `${lead} Greenland has no separate defence ministry. The Danish Armed Forces cover the territory.`),
  } },
  { command: 'USSOUTHCOM', country: 'Venezuela', sources: {
    'foreign-media': page('El Nacional', 'https://www.elnacional.com/'),
    'foreign-local': page('El Impulso', 'https://www.elimpulso.com/', `${lead} Barquisimeto paper.`),
    'think-tanks': page('Provea', 'https://provea.org/', `${lead} Public-interest research organization.`),
    academic: page('Universidad Central de Venezuela', 'https://www.ucv.ve/'),
    web: page('Presidencia de Venezuela', 'https://www.presidencia.gob.ve/'),
    intelligence: page('Transparencia Venezuela', 'https://transparencia.org.ve/', intel),
    'foreign-government': page('Ministerio del Poder Popular para Relaciones Exteriores', 'https://www.mppre.gob.ve/'),
    'media-journals': page('Efecto Cocuyo', 'https://efectococuyo.com/'),
    defense: page('Ministerio del Poder Popular para la Defensa', 'https://www.mindefensa.gob.ve/'),
  } },
  { command: 'USSOUTHCOM', country: 'Haiti', sources: {
    'foreign-media': page('Le Nouvelliste', 'https://lenouvelliste.com/'),
    'foreign-local': page('AlterPresse', 'https://www.alterpresse.org/'),
    'think-tanks': page('Centre d’Analyse et de Recherche en Droits de l’Homme', 'https://cardh.org/'),
    academic: page('Université d’État d’Haïti', 'https://ueh.edu.ht/'),
    web: page('Primature d’Haïti', 'https://www.primature.gouv.ht/'),
    intelligence: page('Réseau National de Défense des Droits Humains', 'https://rnddh.org/', intel),
    'foreign-government': page('Primature d’Haïti releases', 'https://www.primature.gouv.ht/'),
    'media-journals': page('Haiti Libre', 'https://www.haitilibre.com/'),
    defense: page('Primature d’Haïti', 'https://www.primature.gouv.ht/', `${lead} No separate stable defence-ministry homepage is listed. Use the prime minister’s office and the U.S. equivalent.`),
  } },
  { command: 'USSOUTHCOM', country: 'Colombia', sources: {
    'foreign-media': page('El Tiempo', 'https://www.eltiempo.com/'),
    'foreign-local': page('El Colombiano', 'https://www.elcolombiano.com/', `${lead} Medellín paper.`),
    'think-tanks': page('Fundación Ideas para la Paz', 'https://www.ideaspaz.org/'),
    academic: page('Universidad de los Andes', 'https://uniandes.edu.co/'),
    web: page('Gobierno de Colombia', 'https://www.gov.co/'),
    intelligence: page('Policía Nacional de Colombia', 'https://www.policia.gov.co/', intel),
    'foreign-government': page('Presidencia de Colombia', 'https://www.presidencia.gov.co/'),
    'media-journals': page('La República', 'https://www.larepublica.co/'),
    defense: page('Ministerio de Defensa Nacional', 'https://www.mindefensa.gov.co/'),
  } },
  { command: 'USSOUTHCOM', country: 'Panama', sources: {
    'foreign-media': page('La Prensa', 'https://www.prensa.com/'),
    'foreign-local': page('Mi Diario', 'https://www.midiario.com/'),
    'think-tanks': page('Fundación para el Desarrollo de la Libertad Ciudadana', 'https://www.libertadciudadana.org/'),
    academic: page('Universidad de Panamá', 'https://www.up.ac.pa/'),
    web: page('Presidencia de Panamá', 'https://www.presidencia.gob.pa/'),
    intelligence: page('Ministerio de Seguridad Pública', 'https://www.minseg.gob.pa/', intel),
    'foreign-government': page('Presidencia de Panamá releases', 'https://www.presidencia.gob.pa/'),
    'media-journals': page('La Estrella de Panamá', 'https://www.laestrella.com.pa/'),
    defense: page('Ministerio de Seguridad Pública', 'https://www.minseg.gob.pa/', `${lead} Panama has no standing army. Public security forces are the defence equivalent.`),
  } },
  { command: 'USSOUTHCOM', country: 'Cuba', sources: {
    'foreign-media': page('14ymedio', 'https://www.14ymedio.com/'),
    'foreign-local': page('Diario de Cuba', 'https://diariodecuba.com/'),
    'think-tanks': page('Centro de Investigaciones de Política Internacional', 'https://www.cipi.cu/'),
    academic: page('Universidad de La Habana', 'https://www.uh.cu/'),
    web: page('Presidencia de Cuba', 'https://www.presidencia.gob.cu/'),
    intelligence: page('Granma', 'https://www.granma.cu/', `${intel} State public outlet. Not an independent intelligence service.`),
    'foreign-government': page('Ministerio de Relaciones Exteriores de Cuba', 'https://www.cubaminrex.cu/'),
    'media-journals': page('OnCuba News', 'https://oncubanews.com/'),
    defense: page('Ministerio de las Fuerzas Armadas Revolucionarias', 'https://www.cubadefensa.cu/'),
  } },
  { command: 'USEUCOM', country: 'Ukraine', sources: {
    'foreign-media': page('Kyiv Independent', 'https://kyivindependent.com/'),
    'foreign-local': page('The Kyiv Independent regional reporting', 'https://kyivindependent.com/', `${lead} National newsroom. A separate city paper is not substituted for it.`),
    'think-tanks': page('Razumkov Centre', 'https://razumkov.org.ua/en'),
    academic: page('National University of Kyiv-Mohyla Academy', 'https://www.ukma.edu.ua/'),
    web: page('President of Ukraine', 'https://www.president.gov.ua/en'),
    intelligence: page('Defence Intelligence of Ukraine', 'https://gur.gov.ua/en', intel),
    'foreign-government': page('Cabinet of Ministers of Ukraine', 'https://www.kmu.gov.ua/en'),
    'media-journals': page('Ukrainska Pravda', 'https://www.pravda.com.ua/'),
    defense: page('Ministry of Defence of Ukraine', 'https://www.mil.gov.ua/en/'),
  } },
  { command: 'USEUCOM', country: 'Poland', sources: {
    'foreign-media': page('TVN24', 'https://tvn24.pl/'),
    'foreign-local': page('Gazeta Krakowska', 'https://gazetakrakowska.pl/', `${lead} Kraków paper.`),
    'think-tanks': page('Polish Institute of International Affairs', 'https://www.pism.pl/en'),
    academic: page('University of Warsaw', 'https://en.uw.edu.pl/'),
    web: page('Gov.pl', 'https://www.gov.pl/'),
    intelligence: page('Internal Security Agency', 'https://www.abw.gov.pl/', intel),
    'foreign-government': page('Gov.pl news', 'https://www.gov.pl/web/primeminister'),
    'media-journals': page('Rzeczpospolita', 'https://www.rp.pl/'),
    defense: page('Ministry of National Defence', 'https://www.gov.pl/web/national-defence'),
  } },
  { command: 'USEUCOM', country: 'Germany', sources: {
    'foreign-media': page('Deutsche Welle', 'https://www.dw.com/'),
    'foreign-local': page('Der Tagesspiegel', 'https://www.tagesspiegel.de/', `${lead} Berlin paper.`),
    'think-tanks': page('German Institute for International and Security Affairs', 'https://www.swp-berlin.org/en/'),
    academic: page('Zeitschrift für Außen- und Sicherheitspolitik', 'https://www.springer.com/journal/12399'),
    web: page('Federal Government', 'https://www.bundesregierung.de/breg-en'),
    intelligence: page('Federal Intelligence Service', 'https://www.bnd.bund.de/', intel),
    'foreign-government': page('Federal Government press', 'https://www.bundesregierung.de/breg-en/news'),
    'media-journals': page('Der Spiegel', 'https://www.spiegel.de/'),
    defense: page('Federal Ministry of Defence', 'https://www.bmvg.de/en'),
  } },
  { command: 'USEUCOM', country: 'United Kingdom', sources: {
    'foreign-media': page('BBC', 'https://www.bbc.com/'),
    'foreign-local': page('Manchester Evening News', 'https://www.manchestereveningnews.co.uk/'),
    'think-tanks': page('Chatham House', 'https://www.chathamhouse.org/'),
    academic: page('International Affairs', 'https://academic.oup.com/ia'),
    web: page('GOV.UK', 'https://www.gov.uk/'),
    intelligence: page('MI5', 'https://www.mi5.gov.uk/', intel),
    'foreign-government': page('GOV.UK news and communications', 'https://www.gov.uk/search/news-and-communications'),
    'media-journals': page('Press Gazette', 'https://pressgazette.co.uk/'),
    defense: page('Ministry of Defence', 'https://www.gov.uk/government/organisations/ministry-of-defence'),
  } },
  { command: 'USEUCOM', country: 'Russia', sources: {
    'foreign-media': page('Meduza', 'https://meduza.io/en'),
    'foreign-local': page('Mediazona', 'https://en.zona.media/', `${lead} Independent reporting project, not a city paper inside Russia.`),
    'think-tanks': page('Carnegie Russia Eurasia Center', 'https://carnegieendowment.org/russia-eurasia', `${lead} External public research. An in-country independent institute is not listed.`),
    academic: page('Higher School of Economics', 'https://www.hse.ru/en/'),
    web: page('Government of Russia', 'https://www.government.ru/'),
    intelligence: page('TASS', 'https://tass.com/', `${intel} State wire. Not an independent intelligence service.`),
    'foreign-government': page('President of Russia', 'https://en.kremlin.ru/'),
    'media-journals': page('The Moscow Times', 'https://www.themoscowtimes.com/'),
    defense: page('Ministry of Defence of the Russian Federation', 'https://eng.mil.ru/'),
  } },
  { command: 'USAFRICOM', country: 'Somalia', sources: {
    'foreign-media': page('Hiiraan Online', 'https://www.hiiraan.com/'),
    'foreign-local': page('Garowe Online', 'https://www.garoweonline.com/', `${lead} Puntland regional outlet.`),
    'think-tanks': page('Heritage Institute for Policy Studies', 'https://heritageinstitute.org/'),
    academic: page('Somali National University', 'https://snu.edu.so/'),
    web: page('Federal Government of Somalia', 'https://www.somalia.gov.so/'),
    intelligence: page('Office of the Prime Minister', 'https://opm.gov.so/', intel),
    'foreign-government': page('SONNA', 'https://sonna.so/'),
    'media-journals': page('Radio Ergo', 'https://radioergo.org/'),
    defense: page('Ministry of Defence of Somalia', 'https://mod.gov.so/'),
  } },
  { command: 'USAFRICOM', country: 'Nigeria', sources: {
    'foreign-media': page('Premium Times', 'https://www.premiumtimesng.com/'),
    'foreign-local': page('The Guardian Nigeria', 'https://guardian.ng/'),
    'think-tanks': page('Centre for Democracy and Development', 'https://www.cddwestafrica.org/'),
    academic: page('University of Ibadan', 'https://www.ui.edu.ng/'),
    web: page('State House', 'https://statehouse.gov.ng/'),
    intelligence: page('Department of State Services', 'https://www.dss.gov.ng/', intel),
    'foreign-government': page('State House news', 'https://statehouse.gov.ng/'),
    'media-journals': page('BusinessDay', 'https://businessday.ng/'),
    defense: page('Ministry of Defence', 'https://defence.gov.ng/'),
  } },
  { command: 'USAFRICOM', country: 'Libya', sources: {
    'foreign-media': page('Libya Observer', 'https://www.libyaobserver.ly/'),
    'foreign-local': page('Libya Herald', 'https://www.libyaherald.com/'),
    'think-tanks': page('Sadeq Institute', 'https://www.sadeqinstitute.org/'),
    academic: page('University of Tripoli', 'https://uot.edu.ly/'),
    web: page('Government of National Unity', 'https://pm.gov.ly/'),
    intelligence: page('Libya Observer reports', 'https://www.libyaobserver.ly/', intel),
    'foreign-government': page('Government of National Unity releases', 'https://pm.gov.ly/'),
    'media-journals': page('Libya Herald', 'https://www.libyaherald.com/'),
    defense: page('Government of National Unity', 'https://pm.gov.ly/', `${lead} No separate stable defence-ministry homepage is listed.`),
  } },
  { command: 'USAFRICOM', country: 'Sudan', sources: {
    'foreign-media': page('Sudan Tribune', 'https://sudantribune.com/'),
    'foreign-local': page('Radio Dabanga', 'https://www.dabangasudan.org/en'),
    'think-tanks': page('Sudan Democracy First Group', 'https://democracyfirstgroup.org/'),
    academic: page('University of Khartoum', 'https://www.uofk.edu/'),
    web: page('Ministry of Foreign Affairs', 'https://www.mofa.gov.sd/'),
    intelligence: page('Sudan Tribune reporting', 'https://sudantribune.com/', intel),
    'foreign-government': page('Sudan News Agency', 'https://suna-sd.net/'),
    'media-journals': page('Dabanga Sudan', 'https://www.dabangasudan.org/en'),
    defense: page('Sudan News Agency', 'https://suna-sd.net/', `${lead} No separate stable defence-ministry homepage is listed.`),
  } },
  { command: 'USAFRICOM', country: 'Kenya', sources: {
    'foreign-media': page('Nation', 'https://nation.africa/'),
    'foreign-local': page('The Star', 'https://www.the-star.co.ke/'),
    'think-tanks': page('Institute of Economic Affairs Kenya', 'https://ieakenya.or.ke/'),
    academic: page('University of Nairobi', 'https://www.uonbi.ac.ke/'),
    web: page('President of Kenya', 'https://www.president.go.ke/'),
    intelligence: page('National Intelligence Service', 'https://www.nis.go.ke/', intel),
    'foreign-government': page('The Presidency newsroom', 'https://www.president.go.ke/'),
    'media-journals': page('Business Daily', 'https://www.businessdailyafrica.com/'),
    defense: page('Ministry of Defence', 'https://www.mod.go.ke/'),
  } },
  { command: 'USCENTCOM', country: 'Israel', sources: {
    'foreign-media': page('Times of Israel', 'https://www.timesofisrael.com/'),
    'foreign-local': page('Haaretz', 'https://www.haaretz.com/'),
    'think-tanks': page('Institute for National Security Studies', 'https://www.inss.org.il/'),
    academic: page('Tel Aviv University', 'https://english.tau.ac.il/'),
    web: page('Gov.il', 'https://www.gov.il/en'),
    intelligence: page('Israel Security Agency', 'https://www.shabak.gov.il/en', intel),
    'foreign-government': page('Prime Minister’s Office', 'https://www.gov.il/en/departments/prime_ministers_office'),
    'media-journals': page('The Marker', 'https://www.themarker.com/'),
    defense: page('Israel Defense Forces', 'https://www.idf.il/en/'),
  } },
  { command: 'USCENTCOM', country: 'Yemen', sources: {
    'foreign-media': page('Saba Net', 'https://www.saba.ye/en'),
    'foreign-local': page('Al-Masdar Online', 'https://almasdaronline.com/'),
    'think-tanks': page('Sana’a Center for Strategic Studies', 'https://sanaacenter.org/'),
    academic: page('Sana’a Center publications', 'https://sanaacenter.org/publications'),
    web: page('Saba Net', 'https://www.saba.ye/en', `${lead} Recognized-government public wire. A single stable government homepage is not listed separately.`),
    intelligence: page('Sana’a Center', 'https://sanaacenter.org/', intel),
    'foreign-government': page('Saba Net releases', 'https://www.saba.ye/en'),
    'media-journals': page('Al-Masdar Online', 'https://almasdaronline.com/'),
    defense: page('Saba Net', 'https://www.saba.ye/en', `${lead} No separate stable defence-ministry homepage is listed.`),
  } },
  { command: 'USCENTCOM', country: 'Iraq', sources: {
    'foreign-media': page('Rudaw', 'https://www.rudaw.net/english'),
    'foreign-local': page('Shafaq News', 'https://shafaq.com/en'),
    'think-tanks': page('Al-Bayan Center', 'https://www.bayancenter.org/en/'),
    academic: page('University of Baghdad', 'https://www.uobaghdad.edu.iq/'),
    web: page('Prime Minister’s Office', 'https://www.pmo.iq/'),
    intelligence: page('Iraqi News Agency', 'https://www.ina.iq/', intel),
    'foreign-government': page('Ministry of Foreign Affairs', 'https://www.mofa.gov.iq/'),
    'media-journals': page('Rudaw English', 'https://www.rudaw.net/english'),
    defense: page('Ministry of Defence', 'https://mod.mil.iq/'),
  } },
  { command: 'USCENTCOM', country: 'Syria', sources: {
    'foreign-media': page('Enab Baladi', 'https://english.enabbaladi.net/'),
    'foreign-local': page('Syria Direct', 'https://syriadirect.org/'),
    'think-tanks': page('Omran Center for Strategic Studies', 'https://omranstudies.org/'),
    academic: page('Omran Center publications', 'https://omranstudies.org/publications'),
    web: page('Syrian Arab News Agency', 'https://www.sana.sy/en/', `${lead} Public state wire. A separate stable government homepage is not listed.`),
    intelligence: page('Syria Direct', 'https://syriadirect.org/', intel),
    'foreign-government': page('Syrian Arab News Agency', 'https://www.sana.sy/en/'),
    'media-journals': page('Enab Baladi', 'https://english.enabbaladi.net/'),
    defense: page('Syrian Arab News Agency', 'https://www.sana.sy/en/', `${lead} No separate stable defence-ministry homepage is listed.`),
  } },
  { command: 'USCENTCOM', country: 'Iran', sources: {
    'foreign-media': page('Iran International', 'https://www.iranintl.com/en'),
    'foreign-local': page('Tehran Times', 'https://www.tehrantimes.com/'),
    'think-tanks': page('Institute for Political and International Studies', 'https://www.ipis.ir/en'),
    academic: page('University of Tehran', 'https://ut.ac.ir/en'),
    web: page('Presidency of Iran', 'https://irangov.ir/'),
    intelligence: page('Islamic Republic News Agency', 'https://en.irna.ir/', intel),
    'foreign-government': page('Ministry of Foreign Affairs', 'https://en.mfa.ir/'),
    'media-journals': page('Financial Tribune', 'https://financialtribune.com/'),
    defense: page('Defa Press', 'https://defapress.ir/en', `${lead} Public defence press of the armed forces. Not an independent defence ministry site.`),
  } },
  { command: 'USINDOPACOM', country: 'China', sources: {
    'foreign-media': page('Xinhua', 'https://english.news.cn/'),
    'foreign-local': page('South China Morning Post', 'https://www.scmp.com/', `${lead} Hong Kong paper used as the regional counterpart to state national media.`),
    'think-tanks': page('China Institute of International Studies', 'https://www.ciis.org.cn/english/'),
    academic: page('Peking University', 'https://english.pku.edu.cn/'),
    web: page('State Council', 'https://english.www.gov.cn/'),
    intelligence: page('Xinhua', 'https://english.news.cn/', `${intel} State wire. Not an independent intelligence service.`),
    'foreign-government': page('Ministry of Foreign Affairs', 'https://www.fmprc.gov.cn/eng/'),
    'media-journals': page('Caixin', 'https://www.caixinglobal.com/'),
    defense: page('Ministry of National Defense', 'https://www.mod.gov.cn/'),
  } },
  { command: 'USINDOPACOM', country: 'Taiwan', sources: {
    'foreign-media': page('Focus Taiwan', 'https://focustaiwan.tw/'),
    'foreign-local': page('Taipei Times', 'https://www.taipeitimes.com/'),
    'think-tanks': page('Institute for National Defense and Security Research', 'https://indsr.org.tw/en'),
    academic: page('National Taiwan University', 'https://www.ntu.edu.tw/english/'),
    web: page('Office of the President', 'https://english.president.gov.tw/'),
    intelligence: page('National Security Bureau', 'https://www.nsb.gov.tw/', intel),
    'foreign-government': page('Ministry of Foreign Affairs', 'https://en.mofa.gov.tw/'),
    'media-journals': page('CommonWealth Magazine', 'https://english.cw.com.tw/'),
    defense: page('Ministry of National Defense', 'https://www.mnd.gov.tw/english/'),
  } },
  { command: 'USINDOPACOM', country: 'Philippines', sources: {
    'foreign-media': page('Rappler', 'https://www.rappler.com/'),
    'foreign-local': page('Inquirer', 'https://www.inquirer.net/'),
    'think-tanks': page('Stratbase ADR Institute', 'https://adrinstitute.org/'),
    academic: page('University of the Philippines', 'https://www.up.edu.ph/'),
    web: page('Official Gazette', 'https://www.officialgazette.gov.ph/'),
    intelligence: page('National Security Council', 'https://nsc.gov.ph/', intel),
    'foreign-government': page('Presidential Communications Office', 'https://pco.gov.ph/'),
    'media-journals': page('BusinessWorld', 'https://www.bworldonline.com/'),
    defense: page('Department of National Defense', 'https://www.dnd.gov.ph/'),
  } },
  { command: 'USINDOPACOM', country: 'Japan', sources: {
    'foreign-media': page('NHK World', 'https://www3.nhk.or.jp/nhkworld/'),
    'foreign-local': page('The Japan Times', 'https://www.japantimes.co.jp/'),
    'think-tanks': page('Japan Institute of International Affairs', 'https://www.jiia.or.jp/en/'),
    academic: page('University of Tokyo', 'https://www.u-tokyo.ac.jp/en/'),
    web: page('Government of Japan', 'https://www.japan.go.jp/'),
    intelligence: page('Public Security Intelligence Agency', 'https://www.moj.go.jp/psia/index.html', intel),
    'foreign-government': page('Prime Minister’s Office', 'https://japan.kantei.go.jp/index.html'),
    'media-journals': page('Nikkei Asia', 'https://asia.nikkei.com/'),
    defense: page('Ministry of Defense', 'https://www.mod.go.jp/en/'),
  } },
  { command: 'USINDOPACOM', country: 'North Korea', sources: {
    'foreign-media': page('KCNA', 'https://kcna.kp/kp'),
    'foreign-local': page('NK News', 'https://www.nknews.org/', `${lead} External specialist newsroom. No independent in-country local paper is listed.`),
    'think-tanks': page('38 North', 'https://www.38north.org/', `${lead} External public analysis. No independent in-country institute is listed.`),
    academic: page('38 North analysis', 'https://www.38north.org/'),
    web: page('KCNA', 'https://kcna.kp/kp', `${lead} Official public wire. A separate government homepage is not listed.`),
    intelligence: page('38 North', 'https://www.38north.org/', intel),
    'foreign-government': page('KCNA', 'https://kcna.kp/kp'),
    'media-journals': page('NK News', 'https://www.nknews.org/'),
    defense: page('KCNA', 'https://kcna.kp/kp', `${lead} No separate defence-ministry homepage is published on this list.`),
  } },
];

const usPages: Record<typeof usCategories[number], Page> = {
  'us-media': page('Associated Press', 'https://apnews.com/'),
  'us-local': page('The Philadelphia Inquirer', 'https://www.inquirer.com/', `${lead} Metro daily used as the U.S. local-media equivalent.`),
  'think-tanks': page('Council on Foreign Relations', 'https://www.cfr.org/'),
  academic: page('International Security', 'https://direct.mit.edu/isec'),
  web: page('USA.gov', 'https://www.usa.gov/'),
  intelligence: page('Office of the Director of National Intelligence', 'https://www.dni.gov/index.php/newsroom/reports-publications', intel),
  'us-government': page('U.S. Department of State', 'https://www.state.gov/'),
  'media-journals': page('Defense News', 'https://www.defensenews.com/'),
  defense: page('U.S. Department of Defense', 'https://www.defense.gov/'),
};

const row = (command: CommandName, country: string, category: ReferenceCategory, side: ReferenceSide, item: Page): SourceReference => ({
  key: `${command}:${country}:${category}:${side}:${new URL(item.url).hostname}`.replace(/[^a-zA-Z0-9:.-]/g, '').slice(0, 180),
  command, country, category, side, name: item.name, url: item.url, note: item.note ?? lead, origin: 'seed',
});

const asList = (value: Page | readonly Page[] | undefined): Page[] => !value ? [] : Array.isArray(value) ? [...value] : [value];

function build(): SourceReference[] {
  const us = usCategories.flatMap(category => [...asList(usPages[category]), ...(addedUs[category] ?? [])].map(item => row('USNORTHCOM', 'United States', category, 'us-equivalent', item)));
  const commands = COMBATANT_COMMANDS.map(command => row(command, 'United States', 'defense', 'us-equivalent', page(
    command,
    COMMAND_SITES[command].website,
    `${lead} Official public website of ${command}. Separate from Rival Ads.`,
  )));
  const foreign = foreignCountries.flatMap(country => foreignCategories.flatMap(category => {
    const extra = (addedOutlets[country.country]?.[category] ?? []).map(([name, url]) => page(name, url));
    return [...asList(country.sources[category]), ...extra].map(item => row(country.command, country.country, category, 'country', item));
  }));
  const all = [...us, ...commands, ...foreign];
  const keys = new Set<string>();
  for (const item of all) {
    if (keys.has(item.key)) item.key = `${item.key}:${item.name}`.replace(/\s+/g, '-').slice(0, 180);
    keys.add(item.key);
  }
  return all;
}

export const COMMAND_SOURCE_REFERENCE: SourceReference[] = build();

/** Confirms the static list can stand in for a MediaSource country lookup without importing the monitor table’s row cap. */
export const referenceCountryCommand = new Map<string, CommandName>(COMMAND_SOURCE_REFERENCE.filter(item => item.side === 'country').map(item => [item.country, item.command]));
referenceCountryCommand.set('United States', 'USNORTHCOM');

export function referenceHosts(): string[] {
  return [...new Set(COMMAND_SOURCE_REFERENCE.map(item => new URL(item.url).hostname))];
}
