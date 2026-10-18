import type { ContextToolRead } from '../chat/context-tools';
import { SOURCE_TEXT_LIMIT } from './source-content';
import { z } from 'zod';
import { prefillFields,sourceReviewSchema,chatUpdatesSchema,type SourceReview } from './prefill-contracts';
export const descriptorKeys = ['who','what','when','where','why'] as const;
export const descriptorSchema = z.object({value:z.string().min(1).max(600),quote:z.string().min(1).max(1200),origin:z.enum(['request','source','scope'])}).strict().nullable();
export const descriptorsSchema=z.object({who:descriptorSchema,what:descriptorSchema,when:descriptorSchema,where:descriptorSchema,why:descriptorSchema}).strict();
export const qualificationModelSchema=z.object({descriptors:descriptorsSchema,objective:z.string().max(2000).nullable(),objectiveQuote:z.string().max(1200).nullable(),answer:z.string().max(3000),chatUpdates:chatUpdatesSchema.optional()}).strict();
export const qualificationSchema=qualificationModelSchema.extend({ready:z.boolean(),count:z.number().int().min(0).max(5),missing:z.array(z.enum(descriptorKeys)),clarifications:z.array(z.string().max(600)).max(4)}).strict();
export const promptArtifactSchema=z.object({master:z.string().min(20).max(30000),task:z.string().min(20).max(20000),rubric:z.string().min(20).max(15000),model:z.string().min(1).max(200),generatedAt:z.string().datetime()}).strict();
export const intakeSettingsSchema=z.object({
 sourceDrafts:z.object({tab:z.enum(['file','url','text']),purpose:z.enum(['source-material','mission-request']),url:z.string().max(2048),text:z.string().max(SOURCE_TEXT_LIMIT),request:z.string().max(16000),fileName:z.string().max(300).optional(),fileSize:z.number().nonnegative().max(10485760).optional()}).strict().optional(),
 windowTimes:z.object({start:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),end:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional()}).strict().optional(),
  details:z.object({who:z.string().max(1200),what:z.string().max(1200),when:z.string().max(1200),where:z.string().max(1200),why:z.string().max(1200)}).partial().strict().optional(),
  humanFields:z.array(z.enum(prefillFields)).max(prefillFields.length).optional(),
  humanCues:z.array(z.enum(descriptorKeys)).max(descriptorKeys.length).optional(),
 chatFields:z.array(z.enum(prefillFields)).max(prefillFields.length).optional(),
 requestSuggestions:chatUpdatesSchema.shape.suggestions.optional(),
 autoFields:z.array(z.enum(prefillFields)).max(prefillFields.length).optional(),
 sourcePreview:sourceReviewSchema.optional(),
 sourceReview:sourceReviewSchema.optional(),sourceReviewId:z.string().uuid().optional(),
 sourceRequest:z.object({url:z.string().max(8000),requestId:z.string().uuid()}).strict().optional(),
 qualification:qualificationSchema.optional(),
 messages:z.array(z.object({role:z.enum(['user','assistant']),content:z.string().min(1).max(16000)}).strict()).max(30).optional(),
 axiomEnabled:z.boolean().default(false),
 descriptionOrigin:z.object({original:z.string().max(6000),generated:z.string().max(6000)}).strict().optional(),
 refinementAcceptance:z.object({operationId:z.string().uuid(),digest:z.string().regex(/^[a-f0-9]{64}$/),acceptedAt:z.string().datetime()}).strict().optional(),
 draft:z.string().max(16000).optional(),qualificationId:z.string().uuid().optional(),prompt:promptArtifactSchema.optional(),
 optimization:z.object({formula:z.string().min(1).max(80),endstate:z.string().min(1).max(2000),brief:z.string().min(1).max(4000)}).strict().optional(),
}).strict();
export type Qualification=z.infer<typeof qualificationSchema>;
export type PromptArtifact=z.infer<typeof promptArtifactSchema>;
/** The provider and model that produced an intake reading. `fallback` marks Teable serving a Qolaba or Gemini reading. */
export type IntakeIntelligence={provider:'qolaba'|'teable'|'google';model:string;fallback?:true};
export type StoredIntakeOperation={contextReads?:ContextToolRead[];intelligence?:IntakeIntelligence;id:string;subject:string;digest:string;sourceReviewContractVersion?:number;intakeReviewContractVersion?:number;preparedDigest?:string;refinedDigest?:string;acceptedAt?:string;operation:'qualify'|'review'|'prompt'|'source-review'|'cues'|'optimize';readinessMethod?:string;sourceReview?:SourceReview;createdAt:string;status:'running'|'completed'|'blocked'|'indeterminate';qualification?:Qualification;prompt?:PromptArtifact;error?:string};
