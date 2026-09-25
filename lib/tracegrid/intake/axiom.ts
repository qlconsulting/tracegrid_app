import 'server-only';
import { z } from 'zod';
import { currentSearchHintsSchema, searchHintInstructions } from '../search-hints';
import { reportInstructions } from '../deliverables';
import { axiomPromptEndpoint } from '../conductor/clients';
import { createSafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';
import { sanitize } from '../runtime/sanitize';
import type { GenerationContext } from '../ai';
import type { Mission } from '../intelligence-types';
import { missionRequestText, sourceText } from './qualification';
import { governIngestion, ingestionDirective } from './ingestion-analysis';
import { missionWindow } from './window';
import { promptArtifactSchema, type Qualification } from './contracts';
export async function generateAxiomPrompt(mission:Mission,qualification:Qualification,context:GenerationContext){
 currentSearchHintsSchema.parse(mission);
 if(!qualification.ready||qualification.count<3||!qualification.objective||!context.review.reviewedAt)throw new RuntimeFailure('permission_denied','A grounded request and mandatory learning review are required before prompt generation.',403);
 const signal=AbortSignal.timeout(90000);const endpoint=await axiomPromptEndpoint(signal);
 // /api/ai is AxiomForge's existing prompt generator. The caller key is confined to the authenticated readiness route above.
 const transport=createSafeTransport(endpoint,[new URL(endpoint).origin],{},60000);
 try{
  const response=await transport.fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({action:'final',mode:'prompt',state:{intent:{deliverableType:mission.expectedDeliverable?.format,deliverable:mission.expectedDeliverable?.specifics,reportStructure:reportInstructions(mission.expectedDeliverable),request:missionRequestText(mission),objective:qualification.objective,descriptors:qualification.descriptors},source:{name:mission.contentSource?.name??'Supplemental reference',text:sourceText(mission),notice:ingestionDirective(governIngestion({source:sourceText(mission),request:missionRequestText(mission),proposed:mission.intake?.sourceReview?.ingestion??null}))},scope:{keywords:mission.keywords,searchTargets:mission.searchTargets,expectedDeliverable:mission.expectedDeliverable,priority:mission.priority,focus:mission.focus,...missionWindow(mission),confidenceTarget:mission.confidence,features:mission.features,skills:mission.skillAssignments},reasoning:{agentId:'a1',agentName:'Mission Conductor',configuration:context.configuration,mandatoryLearning:context.review},constraints:{searchHints:searchHintInstructions,tools:'This prompt grants no tool access and must not invent permissions, capabilities, evidence or completed work.',foundation:'Supplemental mission prompt only. Never replace the locked Mission Conductor system, doctrine, specification or methodology RAG.',deliverables:'Master prompt, execution task and QA rubric. Preserve user scope and label unknowns; no silent narrowing.'}}})});
  if(!response.ok){await response.body?.cancel();throw new RuntimeFailure('provider_error',`AxiomForge prompt generation returned HTTP ${response.status}. No generation was retried.`,502);}
  const reader=response.body?.getReader();if(!reader)throw new RuntimeFailure('provider_error','AxiomForge returned no prompt.',502);const chunks:Uint8Array[]=[];let bytes=0;
  try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>220000){await reader.cancel();throw new RuntimeFailure('provider_error','AxiomForge returned an oversized prompt.',502);}chunks.push(part.value);}}finally{reader.releaseLock();}
  const result=z.object({data:promptArtifactSchema.omit({generatedAt:true,model:true}),model:z.string().min(1).max(200)}).parse(sanitize(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
  return promptArtifactSchema.parse({...result.data,model:result.model,generatedAt:new Date().toISOString()});
 }finally{await transport.close();}
}
