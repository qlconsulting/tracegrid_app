const words = `search searches searching social media platform platforms latest recent updates war conflict ukraine russia news monitor monitoring track tracking trend trends online channels geographic location research investigate analysis analyze discover today yesterday tomorrow month months this public a about above account accounts after again against all also alternate am an and announced another any are around as ask asked assess assessed assessing assessment at authorized back be because been before being below between billion binding both but by can cannot change changed chicago cite cited city claim claims clear clinic collected collection commuter company compare compared comparing concise confidence confirmed continue contract could country coverage cure cured customer customers data date dates day days decide decision defect deliverable determine determined did do does doing done down during each either else end enough estimate estimated every evidence examine examined examining extract fact facts ferry ferries few find first focus foods for found french from frozen further get give given go good government had harbor has have having he her here hers high him his how i identify identified if immediate improved in include included including information instead intelligence into investigate investigated is issue issues it its itself just keep kept know known last later least less let like likely limits local made maintenance make many may me mean means meals might million mission missions more most much must my name named near need needed new next night no nor not note notes now observed of off on once one only open operations or original other our out outputs over own packaging part patients people percent person place plan planned planning plant plants point portland possible prepare prepared priority produce produced product products protect protected public publish published question questions quote quoted rather read recall recalled record recorded regulatory release report reported reporting request requested require required result results review reviewed risk route routes said same say says seattle see seen send sent set settlement several she shift should show since so software some source sources start state stated still such summary supplied supplier support supported take taken team tell than that the their them then there these they this those through time to today together too transit translate transport trial true try under until up upon us use used using vancouver vendors very want was way we well were what when where which while who whom whose why will with within without work would write written year years you your zone finance perhaps whichever current idea maybe preference threshold director order exact state unrelated event different replacement entered text week window service reports improve ends effects two attached treating unsupported quantity examines user authored city commuters impacts during region continuity terminal closure weeks private executive affect makers ledger discrepancy involving traditional`;

const closed = `a an the and or but if then else so because for of to in on at by from with without within into over under about as than that this these those it its itself he she they them their we us our you your i me my not no nor can cannot could would should may might must will shall do does did done be been being am is are was were have has had having what which who whom whose when where why how whether la le les des du de une et pour dans sur par avec sans qui est sont au aux ce cette en el los las del para con por una uno es son al y o que un se su`;

const lexicon = new Set(words.split(/\s+/));
const closedWords = new Set(closed.split(/\s+/));
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const acronymPattern = /^(?:[A-Z]{2,8}|PMESII|HTML|NASA|CDC|URL|API)$/;

function tokens(value: string) {
  return value.split(/\s+/).map(token => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'-]+$/gu, '')).filter(Boolean);
}

function letters(token: string) {
  return token.match(/[\p{L}][\p{L}'-]*/gu)?.[0] ?? '';
}

function nonLatin(token: string) {
  return /[^\u0000-\u024f]/.test(token) && /[\p{L}]/u.test(token);
}

function hasVowel(token: string) {
  return /[aeiouyáéíóúàèìòùäëïöüâêîôû]/i.test(token);
}

function properName(token: string) {
  const word = letters(token);
  return word.length >= 2 && hasVowel(word) && !/\d/.test(token) && word[0] === word[0].toUpperCase() && word.slice(1) === word.slice(1).toLowerCase();
}

function accentedLatin(token: string) {
  return /[^\u0000-\u007f]/.test(token) && /[\p{L}]/u.test(token) && !nonLatin(token);
}

function recognized(token: string) {
  if (nonLatin(token) || accentedLatin(token)) return true;
  if (datePattern.test(token) || acronymPattern.test(token) || /^\d{4}$/.test(token) || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(token)) return true;
  if (/\d/.test(token) && /[\p{L}]/u.test(token)) return false;
  const word = letters(token);
  if (!word) return false;
  if (lexicon.has(word.toLowerCase()) || closedWords.has(word.toLowerCase())) return true;
  if (word.includes('-')) return word.split('-').filter(Boolean).every(part => lexicon.has(part.toLowerCase()) || closedWords.has(part.toLowerCase()) || properName(part));
  return properName(token);
}

/** A short cue is usable when every word is a real word, a name, a date, or an acronym. */
export function coherentCue(value: string) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) return false;
  if (datePattern.test(text) || acronymPattern.test(text)) return true;
  try { new Intl.DateTimeFormat('en', { timeZone: text }); return true; } catch { /* not a time zone */ }
  const parts = tokens(text);
  if (!parts.length) return false;
  if (parts.some(nonLatin)) return parts.every(part => nonLatin(part) || recognized(part));
  return parts.every(recognized);
}

function span(text: string) {
  const parts = tokens(text);
  const linguistic = parts.filter(part => letters(part).length >= 2 || nonLatin(part));
  const foreign = parts.filter(nonLatin).join('');
  if ([...foreign].length >= 8) return linguistic.length >= 2;
  if (linguistic.length < 3) return false;
  const taskOrFunction = linguistic.some(part => closedWords.has(letters(part).toLowerCase()) || ['assess', 'determine', 'compare', 'identify', 'find', 'review', 'summarize', 'investigate', 'examine', 'produce', 'prepare', 'write', 'draft'].includes(letters(part).toLowerCase()));
  if (!taskOrFunction) return false;
  const content = linguistic.filter(part => !closedWords.has(letters(part).toLowerCase()));
  if (!content.length) return false;
  const unrecognized = content.filter(part => !recognized(part));
  return unrecognized.length * 2 <= content.length;
}

/** A request is usable when it is meaningful writing, not a nonsense string that merely fills fields. */
export function coherentSpan(value: string) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (span(text)) return true;
  const pieces = text.split(/(?<=[.!?])\s+/).map(piece => piece.trim()).filter(piece => piece.length >= 20);
  return pieces.length > 1 && pieces.some(span);
}
