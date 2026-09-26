import { missionSchema, type Mission } from '../intelligence-types';
import { inputSchema, type ConductorInput } from './contracts';
import { missionWindow } from '../intake/window';
import { initialEvidenceGovernance } from '../source-governance';
import { coherentSpan } from '../intake/coherence';
import { missionRequestText } from '../intake/qualification';
import { RuntimeFailure } from '../runtime/contracts';
import { currentSearchHintsSchema } from '../search-hints';
import { stripSuggestionLabels, withoutSuggestionLabels } from '../intake/suggestion-labels';

export const defaultMissionFeatures = {evidence:true,validation:true,risk:true,recommendations:true};
export { missionDateBoundary } from '../intake/window';
export function localMissionInput(raw:Mission):ConductorInput {
  const mission=withoutSuggestionLabels(missionSchema.parse(raw));currentSearchHintsSchema.parse(mission);const window=missionWindow(mission);
  const requestText=stripSuggestionLabels(mission.intake?missionRequestText(mission):mission.description);
  if(!coherentSpan(requestText))throw new RuntimeFailure('invalid_arguments','The mission request must be a coherent objective before execution. Nonsense cannot start a run.',400);
  const supporting=mission.supportingMaterial?.trim();
  const source=mission.contentSource;
  const named=stripSuggestionLabels(mission.name);
  const described=stripSuggestionLabels(mission.description);
  const objective=named.length>=3?named:described.slice(0,2000);
  return inputSchema.parse({
    missionRequest:{expectedDeliverable:mission.expectedDeliverable,text:requestText,objective,axiomEnabled:mission.intake?.axiomEnabled??true,searchScope:{targets:mission.searchTargets,mode:mission.sourceScope?.mode??'all',sources:mission.sourceScope?.sources??[],keywords:mission.keywords?.length?mission.keywords:undefined,...window,output:mission.outputLanguage??{mode:'original',language:'en'}}},
    contentSource:source?{...source,governance:source.governance??initialEvidenceGovernance()}: {name:supporting?'Mission supporting material':named||described.slice(0,300),text:supporting||described,kind:'text',inputPurpose:supporting?'source-material':'mission-request',extractionMethod:'direct-entry',governance:initialEvidenceGovernance()},
    features:mission.features??defaultMissionFeatures,
  });
}
