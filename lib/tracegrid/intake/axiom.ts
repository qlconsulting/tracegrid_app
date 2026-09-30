import 'server-only';
import { z } from 'zod';
import { currentSearchHintsSchema, searchHintInstructions } from '../search-hints';
import { reportInstructions } from '../deliverables';
import { runOrganicAxiom } from '../conductor/axiom-organic';
import { RuntimeFailure } from '../runtime/contracts';
import { INTAKE_LEARNING_DEFERRAL } from '../runtime/learning';
import { sanitize } from '../runtime/sanitize';
import type { GenerationContext } from '../ai';
import type { Mission } from '../intelligence-types';
import { missionRequestText, sourceText } from './qualification';
import { governIngestion, ingestionDirective } from './ingestion-analysis';
import { missionWindow } from './window';
import { promptArtifactSchema, type Qualification } from './contracts';
export async function generateAxiomPrompt(mission:Mission,qualification:Qualification,context:GenerationContext){
 currentSearchHintsSchema.parse(mission);
 if(!qualification.ready||qualification.count<3||!qualification.objective||!context.review.reviewedAt&&context.review.deferred!==INTAKE_LEARNING_DEFERRAL)throw new RuntimeFailure('permission_denied','A grounded request is required before prompt generation.',403);
 const state={intent:{deliverableType:mission.expectedDeliverable?.format,deliverable:mission.expectedDeliverable?.specifics,reportStructure:reportInstructions(mission.expectedDeliverable),request:missionRequestText(mission),objective:qualification.objective,descriptors:qualification.descriptors},source:{name:mission.contentSource?.name??'Supplemental reference',text:sourceText(mission),notice:ingestionDirective(governIngestion({source:sourceText(mission),request:missionRequestText(mission),proposed:mission.intake?.sourceReview?.ingestion??null}))},scope:{sourceScope:mission.sourceScope,outputLanguage:mission.outputLanguage,keywords:mission.keywords,searchTargets:mission.searchTargets,expectedDeliverable:mission.expectedDeliverable,priority:mission.priority,focus:mission.focus,...missionWindow(mission),confidenceTarget:mission.confidence,features:mission.features,skills:mission.skillAssignments},reasoning:{agentId:'a1',agentName:'Mission Conductor',configuration:context.configuration,learning:context.review},constraints:{searchHints:searchHintInstructions,tools:'This prompt grants no tool access and must not invent permissions, capabilities, evidence or completed work.',foundation:'Supplemental mission prompt only. Never replace the locked Mission Conductor system, doctrine, specification or methodology RAG.',deliverables:'Master prompt, execution task and QA rubric. The master will replace the editable Mission Description and must be 20 to 6,000 characters. Refine the current intake without expanding its objective, targets, exclusions, date scope, selected channels or outputs. Preserve user decisions and label unknowns; no silent narrowing.'}};
 const result=z.object({data:promptArtifactSchema.omit({generatedAt:true,model:true}),model:z.string().min(1).max(200)}).parse(sanitize(await runOrganicAxiom('final','prompt',state)));
 return promptArtifactSchema.parse({...result.data,model:result.model,generatedAt:new Date().toISOString()});
}
