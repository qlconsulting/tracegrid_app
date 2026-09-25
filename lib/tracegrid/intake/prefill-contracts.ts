import { z } from 'zod';
import { sourceScopeSchema } from '../source-governance';
import { ingestionAnalysisSchema, ingestionProposalSchema } from './ingestion-analysis';
export const SOURCE_REVIEW_CONTRACT_VERSION=5;
export const INTAKE_REVIEW_CONTRACT_VERSION=4;
export const prefillFields=['name','description','startDate','endDate','focus','keywords','sourceScope','timeZone'] as const;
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
}).strict();
export const chatUpdatesSchema=z.object({suggestions:sourceSuggestionsSchema.partial(),clearFields:z.array(z.object({field:z.enum(prefillFields),quote:z.string().min(3).max(1200)}).strict()).max(8).optional()}).strict();
export type ChatUpdates=z.infer<typeof chatUpdatesSchema>;
export const sourceCueSchema=z.object({value:z.string().min(1).max(600),quote:z.string().min(3).max(1200),origin:z.literal('source')}).strict().nullable();
export const sourceReviewModelSchema=z.object({summary:z.string().min(1).max(1800),descriptors:z.object({who:sourceCueSchema,what:sourceCueSchema,when:sourceCueSchema,where:sourceCueSchema,why:sourceCueSchema}).strict(),suggestions:sourceSuggestionsSchema,ingestion:ingestionProposalSchema.optional()}).strict();
export const sourceReviewSchema=sourceReviewModelSchema.extend({count:z.number().int().min(0).max(5),sourceKey:z.string().min(1).max(100),reviewedAt:z.string().datetime(),analysis:ingestionAnalysisSchema.optional()}).strict();
export type SourceReview=z.infer<typeof sourceReviewSchema>;
