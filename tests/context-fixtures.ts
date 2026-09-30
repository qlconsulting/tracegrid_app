import type { IntakeContext } from '../lib/tracegrid/governance/intake-context';
/** Controlled model acknowledgment for tests; negative cases deliberately omit or alter it. */
export function accountedResult(body:Record<string,any>,result:unknown){
 const text=String(body.messages[0].content),marker='\nINTAKE ACCOUNTING INDEX: ',start=text.lastIndexOf(marker);
 if(start<0)throw Error('Generation omitted its complete intake accounting index');
 const context=JSON.parse(text.slice(start+marker.length).split('\nAccount for ')[0]) as IntakeContext;
 return {intakeReview:{consideredFields:context.fields.filter(field=>field.state!=='inactive').map(field=>field.id),references:context.references.map(reference=>({id:reference.id,use:'retain-reference',quotes:[],reason:'Retain the unverified input without expanding the mission.'}))},result};
}
