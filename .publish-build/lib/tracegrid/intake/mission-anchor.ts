/** Words that show up in almost any intake sentence and cannot prove two texts are about the same subject. */
const generic = new Set(`about after asked assess assessed assessing assessment announced announces announced before being between cited cite claims clear collected collection compare compared comparing confirmed continue could coverage customers data date dates determine determined draft during edited every evidence examine examined examining extract field fields found from further government having information intelligence into investigate investigated keep label labels local make many mission missions name named note notes operations order original other people place point prepared priority produce produced product products protect protected public publish published question questions quote quoted record recorded regulatory release report reports reported reporting request requested require required result results review reviewed saved service should since source sources start state stated still summary supplied supplier support supported team their them then there these they this those time title today under until untitled using very want were what when where which while with within without work would write written year years your zone america angeles`.split(/\s+/));

const subjectBreak = /\b(?!The\b|A\b|An\b)[A-Z][\p{L}0-9'’-]+(?:\s+[A-Z][\p{L}0-9'’-]+){0,4}\s+(?:reports|reported|announces|announced|published)\b/gu;

export const MISSION_ANCHOR_DIRECTIVE = 'The mission is the primary anchor for planning and execution. Three of the five Who, What, When, Where and Why cues are enough to run. Plan alignment becomes more accurate as more of the intake is filled. This plan-alignment accuracy is separate from the information confidence scale. Once the mission is provided, fill only fields the human has not edited. A field the human untoggles, deletes, or alters stays locked for the human alone. Other inputs tailor the agent specification and search methodology only when they align with that mission.';

export function distinctive(value: string) {
  const marks = new Set<string>();
  for (const token of value.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (token.length >= 4 && !generic.has(token) && !/^\d+$/.test(token)) marks.add(token);
  }
  return [...marks];
}

function shares(left: readonly string[], right: readonly string[]) {
  if (!left.length || !right.length) return false;
  const known = new Set(right);
  return left.some(mark => known.has(mark));
}

/** A stated mission subject is the scope. An empty mission does not yet have one. */
export function sourceAlignsWithMission(source: string, request: string) {
  const mission = distinctive(request);
  if (!mission.length) return true;
  return shares(mission, distinctive(source));
}

/** Passages that may tailor the mission. A later subject that shares no marks is left out. */
export function scopeSegments(source: string, request: string) {
  const text = source.replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const cuts = [...text.matchAll(subjectBreak)].map(match => match.index ?? 0).filter(index => index > 0);
  const bounds = [0, ...cuts, text.length];
  const segments: string[] = [];
  for (let index = 0; index < bounds.length - 1; index += 1) {
    const segment = text.slice(bounds[index], bounds[index + 1]).trim();
    if (segment) segments.push(segment);
  }
  const mission = distinctive(request);
  if (mission.length) return segments.filter(segment => shares(mission, distinctive(segment)));
  if (segments.length <= 1) return segments;
  const first = distinctive(segments[0] ?? '');
  return segments.filter((segment, index) => index === 0 || shares(first, distinctive(segment)));
}

/** A quotation can fill intake only when it sits inside the passage that serves the mission. */
export function quoteStaysInScope(quote: string, source: string, request: string) {
  const text = quote.replace(/\s+/g, ' ').trim().toLowerCase();
  if (text.length < 3) return false;
  return scopeSegments(source, request).some(segment => segment.toLowerCase().includes(text));
}

/** Collected evidence with its own subject must share the mission subject. A generic mission does not invent that test. */
export function evidenceServesMission(missionText: string, evidenceText: string) {
  if (distinctive(missionText).length < 2) return true;
  return sourceAlignsWithMission(evidenceText, missionText);
}
