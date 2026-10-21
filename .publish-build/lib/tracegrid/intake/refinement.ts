import type { Mission } from '../intelligence-types';
import type { PromptArtifact,StoredIntakeOperation } from './contracts';
import { authoredDescription } from './description';
import { applyChatPrefill } from './chat-prefill';
import { humanDraftEdit } from './prefill';
import { preparedIntakeDigest } from './receipt';
import { RuntimeFailure } from '../runtime/contracts';
export function missionWithGeneratedPrompt(mission:Mission,prompt:PromptArtifact):Mission{
 const generated=prompt.master.trim();if(generated.length<20||generated.length>6000)throw new RuntimeFailure('invalid_arguments','The generated mission prompt must fit the 6,000-character description. Your current intake is retained.',400);
 return {...mission,description:generated,intake:{...mission.intake,axiomEnabled:mission.intake?.axiomEnabled??false,prompt,descriptionOrigin:{original:authoredDescription(mission),generated},humanFields:[...new Set([...(mission.intake?.humanFields??[]),'description' as const])],autoFields:mission.intake?.autoFields?.filter(field=>field!=='description'),chatFields:mission.intake?.chatFields?.filter(field=>field!=='description')}};
}
export function proposedRefinement(mission:Mission,result:StoredIntakeOperation):Mission{
 if(result.status!=='completed'||!result.qualification?.ready||!result.prompt)throw new Error(result.error||result.qualification?.clarifications.join(' ')||'Confirm a clear objective and three grounded details before optimizing.');
 return missionWithGeneratedPrompt(applyChatPrefill(mission,result.qualification.chatUpdates),result.prompt);
}
export function acceptedRefinementDraft(before:Mission,proposed:Mission):Mission{
 const next=humanDraftEdit(before,proposed);return {...next,intake:{...next.intake!,prompt:proposed.intake?.prompt,descriptionOrigin:proposed.intake?.descriptionOrigin}};
}
export function refinementDigest(mission:Mission){return preparedIntakeDigest({...mission,intake:{...mission.intake,axiomEnabled:false}});}
