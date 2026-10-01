import { z } from 'zod';
import { IIR_CREDIBILITY, IIR_RELIABILITY } from './template';

const line = z.string().max(300);
const block = z.string().max(6000);
const grade = <T extends readonly [string, ...string[]]>(values: T) => z.union([z.enum(values), z.literal('')]);

export const iirDraftSchema = z.object({
  reportNumber: line, dateDistributed: line, country: line, subject: line, dateOfInformation: line, placeAndDateAcquired: line,
  source: block, sourceReliability: grade(IIR_RELIABILITY), informationCredibility: grade(IIR_CREDIBILITY),
  summary: block, text: z.array(z.string().max(4000)).max(30), fieldComment: block, references: block,
}).strict();

export const iirChatRequestSchema = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(12000) }).strict()).min(1).max(40)
    .refine(messages => messages.at(-1)?.role === 'user', 'The last message must be from you.'),
  draft: iirDraftSchema,
}).strict();
export type IirChatRequest = z.infer<typeof iirChatRequestSchema>;

export const iirAssistantReplySchema = z.object({
  reply: z.string().trim().min(1).max(4000),
  updates: iirDraftSchema.partial().default({}),
  questions: z.array(z.string().trim().min(1).max(300)).max(5).default([]),
}).strict();
export type IirAssistantReply = z.infer<typeof iirAssistantReplySchema>;
