import 'server-only';
import { polarityScores } from '@/lib/tracegrid/vader/score';
import { attachGridiconToHandoff, type GridiconHandoffBlock } from '@/lib/tracegrid/vader/gridicon-handoff';
import { GRIDICON_COVERED_LANGUAGES } from '@/lib/tracegrid/vader/gridicon-lexicon';
import { SENTIMENT_NOTICE, type Polarity, type SentimentRequest, type SentimentSentence } from './contract';

export type SentimentResult = { language: string; overall: Polarity; sentences: SentimentSentence[]; truncated: boolean; gridicon: GridiconHandoffBlock | null; notice: string };
const MAX_SENTENCES = 200;

/** Languages GRIDICON measures. VADER sentence scores still run for any language. */
export function sentimentLanguages(): string[] {
  return ['eng', ...GRIDICON_COVERED_LANGUAGES.filter(code => code !== 'eng')];
}

function sentences(text: string) {
  return text.split(/(?<=[.!?…。！？])\s+|\n+/).map(part => part.trim()).filter(Boolean);
}

/** VADER for the overall text and each sentence; GRIDICON only through its sanctioned handoff entry point. */
export function analyzeSentiment(input: SentimentRequest): SentimentResult {
  const parts = sentences(input.text);
  const gridicon = attachGridiconToHandoff({ quotation: input.text, quotationLanguage: input.language }).gridicon ?? null;
  return {
    language: input.language,
    overall: polarityScores(input.text),
    sentences: parts.slice(0, MAX_SENTENCES).map(text => ({ text, polarity: polarityScores(text) })),
    truncated: parts.length > MAX_SENTENCES,
    gridicon,
    notice: SENTIMENT_NOTICE,
  };
}
