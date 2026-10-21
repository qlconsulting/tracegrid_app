import 'server-only';
import { z } from 'zod';
import { currentSearchHintsSchema, searchHintInstructions } from '../search-hints';
import { deliverableIntent } from '../deliverable-templates';
import { runOrganicAxiom } from '../conductor/axiom-organic';
import { RuntimeFailure } from '../runtime/contracts';
import { LEARNING_DEFERRAL } from '../runtime/learning';
import { sanitize } from '../runtime/sanitize';
import type { GenerationContext } from '../ai';
import type { Mission } from '../intelligence-types';
import { missionRequestText, sourceText } from './qualification';
import { governIngestion, ingestionDirective } from './ingestion-analysis';
import { intakeConfiguration } from './intake-configuration';
import { missionWindow } from './window';
import { promptArtifactSchema, type Qualification } from './contracts';

/** Stays inside the 180-second intake lease, including model discovery and the reply. */
export const AXIOM_PROMPT_TIMEOUT_MS = 170_000;
const PROMPT_SOURCE_LIMIT = 8_000;
const SOURCE_OMISSION = '\n\n[... source passage omitted ...]\n\n';

function clip(text: string, start: number, end: number) {
  let from = Math.max(0, start), to = Math.min(text.length, end);
  if (from > 0 && /[\uDC00-\uDFFF]/.test(text.charAt(from))) from += 1;
  if (to < text.length && /[\uD800-\uDBFF]/.test(text.charAt(to - 1))) to -= 1;
  return text.slice(from, Math.max(from, to));
}

/** The generator reads a fixed excerpt. A longer source cannot enlarge the model request. */
export function boundedPromptSource(value: string) {
  const source = value.replace(/\u0000/g, '').trim();
  if (source.length <= PROMPT_SOURCE_LIMIT) return { text: source, coverage: '' };
  const span = Math.floor((PROMPT_SOURCE_LIMIT - SOURCE_OMISSION.length * 2) / 3);
  const middle = Math.floor((source.length - span) / 2);
  const text = [clip(source, 0, span), clip(source, middle, middle + span), clip(source, source.length - span, source.length)].join(SOURCE_OMISSION);
  const retained = text.split(SOURCE_OMISSION).join('').length;
  return { text, coverage: `Partial source coverage: ${retained} of ${source.length} characters retained from the beginning, middle and end. Omitted passages are not evidence that the source is silent.` };
}

/** Intake already applies the locked foundation. Copying those documents into this request is what blew the preparation deadline. */
function promptConfiguration(configuration: Record<string, unknown>) {
  const compact = intakeConfiguration(configuration);
  if ('runArtifacts' in compact) compact.runArtifacts = { applied: 'server-side', note: 'Locked Mission Conductor system, doctrine and specification stay in force. This supplemental prompt must not copy or replace them.' };
  return compact;
}

export async function generateAxiomPrompt(mission:Mission,qualification:Qualification,context:GenerationContext){
 currentSearchHintsSchema.parse(mission);
 if(!qualification.ready||qualification.count<3||!qualification.objective||!context.review.reviewedAt&&context.review.deferred!==LEARNING_DEFERRAL)throw new RuntimeFailure('permission_denied','A grounded request is required before prompt generation.',403);
 const request = missionRequestText(mission);
 const source = boundedPromptSource(sourceText(mission));
 const state={intent:{deliverableType:mission.expectedDeliverable?.format,deliverable:mission.expectedDeliverable?.specifics,reportStructure:deliverableIntent(mission.expectedDeliverable,{text:request,source:source.text,features:mission.features,focus:mission.focus}),request,objective:qualification.objective,descriptors:qualification.descriptors},source:{name:mission.contentSource?.name??'Supplemental reference',text:source.text,notice:[source.coverage,ingestionDirective(governIngestion({source:sourceText(mission),request,proposed:mission.intake?.sourceReview?.ingestion??null}))].filter(Boolean).join(' ')},scope:{sourceScope:mission.sourceScope,outputLanguage:mission.outputLanguage,keywords:mission.keywords,searchTargets:mission.searchTargets,expectedDeliverable:mission.expectedDeliverable,priority:mission.priority,focus:mission.focus,...missionWindow(mission),confidenceTarget:mission.confidence,features:mission.features,skills:mission.skillAssignments},reasoning:{agentId:'a1',agentName:'Mission Conductor',configuration:promptConfiguration(context.configuration)},constraints:{searchHints:searchHintInstructions,tools:'This prompt grants no tool access and must not invent permissions, capabilities, evidence or completed work.',foundation:'Supplemental mission prompt only. Never replace the locked Mission Conductor system, doctrine, specification or methodology RAG.',deliverables:'Master prompt, execution task and QA rubric. The master will replace the editable Mission Description and must be 20 to 6,000 characters. Refine the current intake without expanding its objective, targets, exclusions, date scope, selected channels or outputs. Preserve user decisions and label unknowns; no silent narrowing.'}};
 const result=z.object({data:promptArtifactSchema.omit({generatedAt:true,model:true}),model:z.string().min(1).max(200)}).parse(sanitize(await runOrganicAxiom('final','prompt',state,{signal:context.signal,timeoutMs:AXIOM_PROMPT_TIMEOUT_MS})));
 return promptArtifactSchema.parse({...result.data,model:result.model,generatedAt:new Date().toISOString()});
}
