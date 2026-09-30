import { z } from 'zod';
import { agentInitialState, agentArchetypes, authorityLevels, riskProfiles, seniorityLevels, domains, operationalAuthorities, regions, countriesByRegion, targetAudiences, operationalContexts, domainsOfOperation, departmentParents, supportedEchelons, missionFunctions, deliverableTypes, reasoningStyles, workingModes, collaborationRoles, executionStyles } from '../../../axiom-forge/app/axiom/store/agentState';
import { agentRequiredFields } from '../../../axiom-forge/app/axiom/utils/validation';

export type AgentSpecification = {
 identity:{role:string;seniority:string;domain:string;archetype:string;authorityLevel:string;riskProfile:string;operationalAuthority:string;region:string;country:string;targetAudience:string;operationalContext:string;additionalContext:string};
 mission:{domainOfOperation:string;departmentParent:string;supportedEchelon:string;missionFunction:string;purpose:string;primaryObjective:string;deliverableType:string;deliverableSpecifics:string;additionalContext:string};
 capabilities:{core:string[];secondary:string[];exclusions:string;strengthAreas:string;additionalContext:string};
 reasoning:{style:string;depth:string;justificationLevel:string;reflectionPreference:boolean;ambiguityHandling:string;additionalContext:string};
 collaboration:{workingMode:string;collaborationRole:string;teamCommunicationStyle:string;additionalContext:string};
 doctrine:{executionStyle:string;constraintHandling:string;ambiguityResponse:string;errorTolerance:string;escalationBehavior:string;assumptionPolicy:string;additionalContext:string};
 context:{scenario:string;inScope:string;outScope:string;constraints:string};references:{materials:string;urls:string;keep:string;avoid:string};
 style:{tone:string;voice:string;rhythm:string;formality:string;avoidWords:string};output:{generate:string[];structure:string;length:string};
};
export type SpecificationSection = 'identity'|'mission'|'capabilities'|'reasoning'|'collaboration'|'doctrine';
type Options = (string|{value:string;label:string})[];
export type SpecificationField = { key:string; label:string; options?:Options; kind?:'text'|'textarea'|'chips'|'toggle'; required?:boolean };
export const specificationSteps: {key:SpecificationSection;label:string;fields:SpecificationField[]}[] = [
 {key:'identity',label:'Agent Identity',fields:[
  {key:'role',label:'Primary Role / Profession',options:agentArchetypes},{key:'seniority',label:'Seniority Level',options:seniorityLevels},{key:'domain',label:'Domain / Field',options:domains},{key:'operationalAuthority',label:'Operational Authority / Code Basis',options:operationalAuthorities},{key:'region',label:'Region',options:regions},{key:'country',label:'Country',options:[]},{key:'targetAudience',label:'Target Audience',options:targetAudiences},{key:'operationalContext',label:'Operational Context',options:operationalContexts},{key:'archetype',label:'Professional Archetype (Optional)',options:agentArchetypes},{key:'authorityLevel',label:'Authority Level (Optional)',options:authorityLevels},{key:'riskProfile',label:'Risk Profile (Optional)',options:riskProfiles},{key:'additionalContext',label:'Additional Context',kind:'textarea'},
 ]},
 {key:'mission',label:'Mission',fields:[
  {key:'domainOfOperation',label:'Domain of Operation',options:domainsOfOperation},{key:'departmentParent',label:'Department / Organizational Parent',options:departmentParents},{key:'supportedEchelon',label:'Supported Echelon / Level of Employment',options:supportedEchelons},{key:'missionFunction',label:'Mission Function / Warfighting Function',options:missionFunctions},{key:'purpose',label:'Mission Purpose',kind:'textarea'},{key:'primaryObjective',label:'Primary Objective'},{key:'deliverableType',label:'Expected Deliverable Format',options:deliverableTypes},{key:'deliverableSpecifics',label:'Deliverable Specifics'},{key:'additionalContext',label:'Additional Context',kind:'textarea'},
 ]},
 {key:'capabilities',label:'Capabilities',fields:[
  {key:'core',label:'Core Capabilities',kind:'chips',options:['Strategic Analysis','Systems Thinking','Policy Synthesis','Risk Assessment','Scenario Planning','Data Analysis','Research','Communication','Evaluation','Implementation Planning']},{key:'secondary',label:'Secondary Capabilities',kind:'chips',options:['Technical Writing','Stakeholder Management','Change Management','Process Design','Quality Assurance','Training Development','Performance Monitoring']},{key:'exclusions',label:'Explicit Exclusions / Prohibited Capabilities',kind:'textarea'},{key:'strengthAreas',label:'Strength Emphasis Areas',kind:'textarea'},{key:'additionalContext',label:'Additional Context',kind:'textarea'},
 ]},
 {key:'reasoning',label:'Reasoning',fields:[
  {key:'style',label:'Reasoning Style',options:reasoningStyles},{key:'depth',label:'Depth of Reasoning',options:['Shallow (Quick conclusions)','Standard','Deep (Thorough analysis)','Exhaustive (Maximum rigor)']},{key:'ambiguityHandling',label:'Ambiguity Handling',options:['Clarify and proceed','Make reasonable assumptions','Flag and request clarification','Provide multiple scenarios']},{key:'justificationLevel',label:'Output Justification Level',options:['Minimal','Standard','Detailed','Comprehensive with citations']},{key:'reflectionPreference',label:'Enable Self-Reflection / Self-Check',kind:'toggle'},{key:'additionalContext',label:'Additional Context',kind:'textarea'},
 ]},
 {key:'collaboration',label:'Collaboration',fields:[
  {key:'workingMode',label:'Primary Working Mode',options:workingModes},{key:'collaborationRole',label:'Collaboration Role',options:collaborationRoles},{key:'teamCommunicationStyle',label:'Communication Style in Team Settings'},{key:'additionalContext',label:'Additional Context',kind:'textarea'},
 ]},
 {key:'doctrine',label:'Doctrine',fields:[
  {key:'executionStyle',label:'Execution Style',options:executionStyles},{key:'constraintHandling',label:'Constraint Handling Style',options:['Respect and work within','Challenge when necessary','Strictly enforce','Adaptive based on context']},{key:'ambiguityResponse',label:'Ambiguity Response Behavior',options:['Flag and request clarification','Make informed assumptions','Provide multiple options','Escalate immediately']},{key:'errorTolerance',label:'Error Tolerance',options:['Zero tolerance','Low','Moderate','High (Learning mode)']},{key:'escalationBehavior',label:'Escalation Behavior',options:['Never escalate','Notify and recommend','Escalate critical issues','Always defer to human']},{key:'assumptionPolicy',label:'Assumption Policy',options:['Never assume','State explicitly','Make reasonable assumptions','Assume and proceed']},{key:'additionalContext',label:'Additional Context',kind:'textarea'},
 ]},
];
for (const [index,step] of specificationSteps.entries()) for(const field of step.fields) field.required=(agentRequiredFields as Record<number,string[]>)[index+1].includes(`${step.key}.${field.key}`);
export function fieldOptions(section:SpecificationSection,field:SpecificationField,state:AgentSpecification):Options {
 return section==='identity'&&field.key==='country'?(countriesByRegion as Record<string,Options>)[state.identity.region]??[]:field.options??[];
}
// The original identity UI adds these optional fields even though its initial state omits them.
const specificationInitialState={...agentInitialState,identity:{...agentInitialState.identity,authorityLevel:'',riskProfile:''}};
const shape = Object.fromEntries(Object.entries(specificationInitialState).map(([section,fields])=>[section,z.object(Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,Array.isArray(value)?z.array(z.string().min(1).max(1000)).max(40):typeof value==='boolean'?z.boolean():z.string().max(section==='mission'&&key==='purpose'?16000:8000)]))).strict()]));
export const specificationDraftSchema=z.object(shape).strict().transform(value=>value as AgentSpecification);
export function missingSpecificationFields(state:AgentSpecification,step?:number):string[] {
 return specificationSteps.flatMap((section,index)=>step&&step!==index+1?[]:section.fields.filter(field=>{const value=(state[section.key] as Record<string,unknown>)[field.key];return field.required&&!(Array.isArray(value)?value.length:String(value??'').trim());}).map(field=>field.label));
}
export const completeSpecificationSchema=specificationDraftSchema.superRefine((state,ctx)=>{
 for(const label of missingSpecificationFields(state))ctx.addIssue({code:'custom',message:`Complete ${label}.`});
 for(const section of specificationSteps)for(const field of section.fields){const value=(state[section.key] as Record<string,unknown>)[field.key];if(field.options&&field.kind!=='chips'&&value&&!fieldOptions(section.key,field,state).some(option=>(typeof option==='string'?option:option.value)===value))ctx.addIssue({code:'custom',message:`Choose a supported ${field.label}.`});}
});
export const capabilitySpecificationSchema=z.object({core:z.array(z.string().min(1).max(1000)).min(1).max(40),secondary:z.array(z.string().min(1).max(1000)).max(40),exclusions:z.string().max(8000),strengthAreas:z.string().max(8000),additionalContext:z.string().max(8000)}).strict();
export const tailoringSchema=z.object({primaryObjective:z.string().min(1).max(8000),deliverableSpecifics:z.string().max(8000),capabilities:capabilitySpecificationSchema}).strict().transform(value=>value as SpecificationTailoring);
export type SpecificationTailoring={primaryObjective:string;deliverableSpecifics:string;capabilities:AgentSpecification['capabilities']};
export function initialSpecification(mission:string):AgentSpecification {const state=structuredClone(specificationInitialState);state.mission.purpose=mission;return state;}
/** Rebuild from the accepted source; generated output never supplies inherited fields. */
export function inheritSpecification(base:AgentSpecification,patch:SpecificationTailoring):AgentSpecification {
 const allowed=tailoringSchema.parse(patch) as SpecificationTailoring;return {...structuredClone(base),mission:{...base.mission,primaryObjective:allowed.primaryObjective,deliverableSpecifics:allowed.deliverableSpecifics},capabilities:allowed.capabilities};
}
export function inheritedSelections(state:AgentSpecification) {const {primaryObjective:_objective,deliverableSpecifics:_specifics,...mission}=state.mission;const {capabilities:_capabilities,...rest}=state;return {...rest,mission};}
