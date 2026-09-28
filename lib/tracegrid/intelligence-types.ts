import { SOURCE_TEXT_LIMIT } from './intake/source-content';
import { z } from "zod";
import { missionSkillAssignmentsSchema, skillIdSchema } from './skills';
import { featureIds, sourceSchema } from './conductor/contracts';
import { sourceScopeSchema, sourceIds, type SourceScope } from './source-governance';
import { intakeSettingsSchema } from './intake/contracts';
import { searchTargetsSchema } from './search-hints';
import { expectedDeliverableSchema, formattedReportSchema, defaultDeliverable } from './deliverables';

export const collectionFocus = ["News", "Social Media", "Government", "Corporate", "Academic", "Dark Web", "Documents", "Images"] as const;

const dateInput = z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/);
export const missionDraftSchema = z.object({
  name: z.string().trim().max(160),
  description: z.string().trim().max(6000),
  priority: z.enum(["Low", "Medium", "High", "Critical"]),
  startDate: dateInput,
  endDate: dateInput,
  focus: z.array(z.enum(collectionFocus)).max(8),
  confidence: z.number().min(50).max(100),
  skillAssignments: missionSkillAssignmentsSchema.optional(),
  timeZone: z.string().max(100).refine(value => { try { new Intl.DateTimeFormat('en', {timeZone:value}); return true; } catch { return false; } }, 'Choose a valid time zone.').optional(),
  features: z.record(z.boolean()).refine(value => Object.keys(value).every(key => (featureIds as readonly string[]).includes(key)), 'Select supported analytical outputs.').optional(),
  supportingMaterial: z.string().max(SOURCE_TEXT_LIMIT).optional(),
  // Historical lists remain readable; new preparation and writes enforce five.
  keywords: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  searchTargets: searchTargetsSchema.optional(),
  sourceScope: sourceScopeSchema.or(z.object({mode:z.literal('selected'),sources:z.array(z.enum(sourceIds)).max(0),explicit:z.literal(true)}).strict()).optional(),
  outputLanguage:z.object({mode:z.enum(['original','translated']),language:z.enum(['en','es','fr','ar'])}).strict().optional(),
  contentSource: sourceSchema.optional(),
  expectedDeliverable: expectedDeliverableSchema.optional(),
  intake: intakeSettingsSchema.optional(),
});
export const missionSchema = missionDraftSchema
  .refine(value => !value.features || featureIds.some(key => key !== 'export' && value.features?.[key]), { message: 'Select at least one analytical output.', path: ['features'] })
  .refine(value => !value.sourceScope || sourceScopeSchema.safeParse(value.sourceScope).success, { message: 'Select at least one source category or use All sources.', path: ['sourceScope'] })
  .refine(value => value.name.length > 0, { message: "Enter a mission name.", path: ["name"] })
  .refine(value => value.description.length >= 20, { message: "Describe the mission in at least 20 characters.", path: ["description"] })
  .refine(value => value.focus.length > 0, { message: "Select at least one collection focus.", path: ["focus"] })
  .refine(value => !value.startDate || !value.endDate || value.endDate >= value.startDate, {
  message: "The end date must be on or after the start date.", path: ["endDate"],
});

export const planSchema = z.object({
  overview: z.string().min(1).max(3000),
  requirements: z.array(z.object({
    id: z.string().max(40),
    objective: z.string().min(1).max(1200),
    sourceTypes: z.array(z.string().max(100)).min(1).max(8),
    suggestedAgent: z.string().max(120),
    suggestedSkills: z.array(skillIdSchema).max(5).optional(),
    completionCriteria: z.string().min(1).max(1200),
  })).min(1).max(8),
  phases: z.array(z.string().max(1000)).min(1).max(6),
  gaps: z.array(z.string().max(1000)).max(6),
});

export const briefingSchema = z.object({
  formattedReport: formattedReportSchema.optional(),
  title: z.string().min(1).max(200),
  summary: z.string().min(1).max(4000),
  findings: z.array(z.object({
    claim: z.string().min(1).max(1600),
    evidenceIds: z.array(z.string().max(40)).max(3),
    assessment: z.enum(["Supported", "Uncertain"]),
  })).min(1).max(6),
  riskAssessment: z.string().min(1).max(2400),
  recommendedActions: z.array(z.string().max(1200)).min(1).max(6),
  gaps: z.array(z.string().max(1200)).max(6),
});

export type Mission = z.infer<typeof missionSchema>;
export type { SourceScope };
export type CollectionPlan = z.infer<typeof planSchema>;
export type Briefing = z.infer<typeof briefingSchema>;
export type Generated<T> = {
  result: T;
  generatedAt: string;
  modelLabel: string;
  billing: "tracegrid-axiomforge" | "teable-credits";
};
export type SavedPlan = Generated<CollectionPlan> & { mission: Mission };
export type SavedBriefing = Generated<Briefing> & { missionName: string; evidenceMode: "runtime-evidence" };

export const emptyMission = {
  expectedDeliverable: defaultDeliverable,
  name: "", description: "", priority: "Low", startDate: "", endDate: "", focus: [], confidence: 80, keywords: [], sourceScope: { mode: 'all', sources: [], explicit: false },
} satisfies Mission;
