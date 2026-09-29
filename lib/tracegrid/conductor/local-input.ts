import { type Mission } from '../intelligence-types';
import { inputSchema, type ConductorInput } from './contracts';
import { missionWindow } from '../intake/window';
import { initialEvidenceGovernance } from '../source-governance';
import { coherentSpan } from '../intake/coherence';
import { executionRequestText } from '../intake/qualification';
import { parseMissionForRun } from '../intake/draft';
import { RuntimeFailure } from '../runtime/contracts';
import { currentSearchHintsSchema } from '../search-hints';
import { stripSuggestionLabels, withoutSuggestionLabels } from '../intake/suggestion-labels';

export const defaultMissionFeatures = {evidence:true,validation:true,risk:true,recommendations:true};
export { missionDateBoundary } from '../intake/window';
export function localMissionInput(raw:Mission):ConductorInput {
  let mission:Mission;
  try{mission=withoutSuggestionLabels(parseMissionForRun(raw));}catch(error){throw new RuntimeFailure('invalid_arguments',error instanceof Error?error.message:'The mission is not ready to run.',400);}
  currentSearchHintsSchema.parse(mission);const window=missionWindow(mission);
  const requestText=stripSuggestionLabels(executionRequestText(mission));
  if(!coherentSpan(requestText))throw new RuntimeFailure('invalid_arguments','The mission request must be a coherent objective before execution. Nonsense cannot start a run.',400);
  const supporting=mission.supportingMaterial?.trim();
  const source=mission.contentSource;
  const named=stripSuggestionLabels(mission.name);
  const described=stripSuggestionLabels(mission.description);
  // Optional form labels may remain deliberately empty after the grounded run rule passes.
  const objective=(mission.intake?.qualification?.objective||named||described||requestText).slice(0,2000);
  const requestSource=described.length>=20?described:requestText;
  // Untouched optional preferences allow a proposal; explicit selections/clears stay binding.
  const unsetScope=mission.sourceScope?.mode==='selected'&&!mission.sourceScope.sources.length&&!mission.sourceScope.explicit&&!mission.intake?.humanFields?.includes('sourceScope');
  return inputSchema.parse({
    missionRequest:{expectedDeliverable:mission.expectedDeliverable,text:requestText,objective,axiomEnabled:mission.intake?.axiomEnabled??true,searchScope:{targets:mission.searchTargets,mode:unsetScope?'all':mission.sourceScope?.mode??'all',sources:mission.sourceScope?.sources??[],keywords:mission.keywords?.length?mission.keywords:undefined,...window,output:mission.outputLanguage??{mode:'original',language:'en'}}},
    contentSource:source?{...source,governance:source.governance??initialEvidenceGovernance()}: {name:supporting?'Mission supporting material':named||objective.slice(0,300),text:supporting||requestSource,kind:'text',inputPurpose:supporting?'source-material':'mission-request',extractionMethod:'direct-entry',governance:initialEvidenceGovernance()},
    features:mission.intake?.humanFields?.includes('features')?(mission.features??{}):(mission.features??defaultMissionFeatures),
  });
}
