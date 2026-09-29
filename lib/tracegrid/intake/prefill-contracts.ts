import { z } from 'zod';
import { sourceIds,sourceScopeSchema } from '../source-governance';
import { KEYWORD_LIMIT,searchTargetsSchema } from '../search-hints';
import { featureIds } from '../conductor/contracts';
import { expectedDeliverableSchema } from '../deliverables';
import { ingestionAnalysisSchema, ingestionProposalSchema } from './ingestion-analysis';
export const SOURCE_REVIEW_CONTRACT_VERSION=10;
export const INTAKE_REVIEW_CONTRACT_VERSION=8;
export const prefillFields=['name','description','startDate','endDate','focus','keywords','sourceScope','timeZone','features','expectedDeliverable','searchTargets','priority','confidence','outputLanguage'] as const;
export type PrefillField=typeof prefillFields[number];
const quoted=<T extends z.ZodTypeAny>(value:T)=>z.object({value,quote:z.string().min(3).max(1200)}).strict().nullable();
export const sourceSuggestionsSchema=z.object({
 name:quoted(z.string().min(1).max(160)),
 description:quoted(z.string().min(20).max(2000)),
 startDate:quoted(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
 endDate:quoted(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
 focus:quoted(z.array(z.enum(['News','Social Media','Government','Corporate','Academic','Documents','Images'])).min(1).max(7)),
 keywords:quoted(z.array(z.string().min(1).max(120)).min(1).max(20)),
 sourceScope:quoted(sourceScopeSchema),
 timeZone:quoted(z.string().min(1).max(100)),
 // Optional for saved reviews from earlier contracts; current generation requires a value or null.
 features:quoted(z.record(z.enum(featureIds),z.boolean()).refine(value=>featureIds.some(id=>id!=='export'&&value[id]),'Select an analytical output.')).optional(),
 expectedDeliverable:quoted(expectedDeliverableSchema).optional(),
 searchTargets:quoted(searchTargetsSchema).optional(),
 priority:quoted(z.enum(['Low','Medium','High','Critical'])).optional(),
 confidence:quoted(z.number().min(50).max(100)).optional(),
 outputLanguage:quoted(z.object({mode:z.enum(['original','translated']),language:z.enum(['en','es','fr','ar'])}).strict()).optional(),
}).strict();
export const chatUpdatesSchema=z.object({suggestions:sourceSuggestionsSchema.partial(),clearFields:z.array(z.object({field:z.enum(prefillFields),quote:z.string().min(3).max(1200)}).strict()).max(prefillFields.length).optional()}).strict();
export type ChatUpdates=z.infer<typeof chatUpdatesSchema>;
export const sourceCueSchema=z.object({value:z.string().min(1).max(600),quote:z.string().min(3).max(1200),origin:z.literal('source')}).strict().nullable();
export const sourceReviewModelSchema=z.object({summary:z.string().min(1).max(1800),descriptors:z.object({who:sourceCueSchema,what:sourceCueSchema,when:sourceCueSchema,where:sourceCueSchema,why:sourceCueSchema}).strict(),suggestions:sourceSuggestionsSchema,ingestion:ingestionProposalSchema.optional()}).strict();
export const sourceReviewGenerationSchema=sourceReviewModelSchema.required({ingestion:true}).extend({suggestions:sourceSuggestionsSchema.required().extend({
 keywords:quoted(z.array(z.string().min(1).max(120)).min(1).max(KEYWORD_LIMIT)),
 sourceScope:quoted(z.object({mode:z.literal('selected'),sources:z.array(z.enum(sourceIds)).min(1).max(32)}).strict()),
})});
/** Withhold malformed optional suggestions independently; required fields and unknown keys still fail. */
export const sourceReviewInputSchema=z.preprocess(raw=>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return raw;
 const input=raw as Record<string,unknown>,values=input.suggestions;
 if(!values||typeof values!=='object'||Array.isArray(values))return raw;
 const suggestions={...values} as Record<string,unknown>;
 for(const field of prefillFields){
  const checked=sourceSuggestionsSchema.shape[field].safeParse(suggestions[field]);
  if((Object.hasOwn(suggestions,field)||['startDate','endDate','timeZone'].includes(field))&&!checked.success&&!checked.error.issues.some(issue=>issue.code==='unrecognized_keys'))suggestions[field]=null;
 }
 return {...input,suggestions};
},sourceReviewModelSchema);
export const sourceReviewSchema=sourceReviewModelSchema.extend({count:z.number().int().min(0).max(5),sourceKey:z.string().min(1).max(100),reviewedAt:z.string().datetime(),analysis:ingestionAnalysisSchema.optional()}).strict();
export type SourceReview=z.infer<typeof sourceReviewSchema>;
