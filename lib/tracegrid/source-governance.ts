import { z } from 'zod';

export const sourceIds = ['facebook','instagram','x','threads','bluesky','tiktok','youtube','linkedin','reddit','snapchat','pinterest','discord','telegram','whatsapp','signal','twitch','mastodon','wechat','weibo','vk','line','us-media','foreign-media','us-local','foreign-local','think-tanks','academic','web','intelligence','us-government','foreign-government','media-journals'] as const;
export type SourceId = typeof sourceIds[number];
export const sourceScopeSchema = z.object({
  mode: z.enum(['all','selected']),
  sources: z.array(z.enum(sourceIds)).max(32),
  explicit: z.boolean().default(false),
}).strict().superRefine((scope,ctx)=>{
  if(scope.mode==='selected'&&!scope.sources.length)ctx.addIssue({code:'custom',message:'Select at least one source category or use All Sources.'});
  if(new Set(scope.sources).size!==scope.sources.length)ctx.addIssue({code:'custom',message:'Source categories may be selected only once.'});
});
export type SourceScope = z.infer<typeof sourceScopeSchema>;
export const sourceScopeGroups = [
  { id:'social', label:'Social platforms', items:[
    ['facebook','Facebook'],['instagram','Instagram'],['tiktok','TikTok'],['youtube','YouTube'],['pinterest','Pinterest'],['discord','Discord'],['twitch','Twitch'],['mastodon','Mastodon'],['line','LINE'],['x','X'],['linkedin','LinkedIn'],['telegram','Telegram'],['wechat','WeChat'],['threads','Threads'],['bluesky','Bluesky'],['reddit','Reddit'],['snapchat','Snapchat'],['whatsapp','WhatsApp'],['signal','Signal'],['weibo','Weibo'],['vk','VK'],
  ] as const },
  { id:'public', label:'Media, research, and official sources', items:[
    ['us-media','U.S. national media'],['foreign-media','Foreign national media'],['us-local','U.S. local media'],['foreign-local','Foreign local media'],['web','Web'],['think-tanks','Think tanks'],['intelligence','Intelligence reports'],['academic','Academic journals'],['us-government','U.S. government releases'],['foreign-government','Foreign government releases'],['media-journals','Media and industry journals'],
  ] as const },
] as const;
export const sourceScopeExplanation = 'Selections guide collection. They do not establish access, reliability, independence, or evidentiary weight. Source value is assessed by claim, context, provenance, authority, directness, corroboration, recency, and authenticity.';

export const sourceWeightValues = ['Very High','High','Moderate','Low','Very Low','Unknown','Rejected'] as const;
export const evidenceStatusValues = ['Received','Extracted','Preliminary','Supported','Validated','Partially Validated','Contradicted','Unresolved','Rejected','Superseded','Unavailable'] as const;
export const independenceStatusValues = ['Independent','Partially Independent','Shared Origin','Derivative','Repeated/Syndicated','Unknown','Contradictory'] as const;
export const validationStatusValues = ['Not Reviewed','Pending Validation','In Validation','Validated','Conditionally Validated','Not Validated','Contradicted','Unable to Verify','Rejected'] as const;
export const confidenceContributionValues = ['Strongly Increases','Moderately Increases','Slightly Increases','Neutral','Slightly Decreases','Moderately Decreases','Strongly Decreases','Indeterminate'] as const;
export const evidenceGovernanceSchema = z.object({
  claim:z.string().max(2000).optional(), sharedOrigin:z.string().max(1000).optional(), publisher:z.string().max(300).optional(), eventDate:z.string().max(100).optional(), publicationDate:z.string().max(100).optional(),
  sourceWeight:z.enum(sourceWeightValues), weightingRationale:z.string().min(15).max(2000), evidenceStatus:z.enum(evidenceStatusValues), independenceStatus:z.enum(independenceStatusValues), validationStatus:z.enum(validationStatusValues), confidenceContribution:z.enum(confidenceContributionValues), sourceCategory:z.enum(sourceIds).optional(), sourceIdentifier:z.string().max(300).optional(), artifactType:z.string().max(120).optional(), language:z.string().max(20).optional(), translationStatus:z.enum(['Original','Human','Machine-assisted','Unavailable','Not applicable']).optional(), provenance:z.string().max(2000).optional(), authorityAssessment:z.string().max(1000).optional(), directnessAssessment:z.string().max(1000).optional(), corroborationStatus:z.string().max(1000).optional(), recencyAssessment:z.string().max(1000).optional(), authenticityAssessment:z.string().max(1000).optional(), contextualFit:z.string().max(1000).optional(), sourceLimitations:z.array(z.string().max(500)).max(10).optional(), biasNotes:z.string().max(1500).optional(), contradictionStatus:z.string().max(1000).optional(), reviewedAt:z.string().datetime().optional(), reviewedBy:z.string().max(200).optional(),
}).strict();
export type EvidenceGovernance = z.infer<typeof evidenceGovernanceSchema>;
export function initialEvidenceGovernance(sourceCategory?:SourceId):EvidenceGovernance { return { sourceWeight:'Unknown', weightingRationale:'Awaiting claim-specific review by the validation workflow.', evidenceStatus:'Received', independenceStatus:'Unknown', validationStatus:'Pending Validation', confidenceContribution:'Indeterminate', ...(sourceCategory?{sourceCategory}: {}) }; }
