import { z } from 'zod';

export const SOCIAL_PLATFORMS = ['x', 'tiktok', 'instagram', 'youtube', 'reddit', 'telegram', 'facebook', 'linkedin'] as const;

/** Planned service: the granted social providers, called through Analyst Workspace adapters, never the mission runtime. */
export const socialSearchSchema = z.object({
  query: z.string().trim().min(2, 'Enter a topic, account or keyword of at least 2 characters.').max(300),
  platforms: z.array(z.enum(SOCIAL_PLATFORMS)).min(1, 'Choose at least one platform.').max(SOCIAL_PLATFORMS.length),
  timeframeDays: z.number().int().min(1).max(365).default(7),
  limit: z.number().int().min(1).max(100).default(25),
}).strict();
export type SocialSearch = z.infer<typeof socialSearchSchema>;

export type SocialPost = { platform: typeof SOCIAL_PLATFORMS[number]; author: string; url: string; publishedAt?: string; text: string; metrics?: { likes?: number; shares?: number; comments?: number; views?: number } };
export type SocialSearchResult = { posts: SocialPost[]; unavailablePlatforms: string[]; notice: string };

export const SOCIAL_RULES = [
  'Public posts only. No private groups, direct messages, logins or account actions.',
  'Keep each post\'s original URL and publication time so it can be verified.',
  'Engagement counts describe reach, not accuracy.',
] as const;
