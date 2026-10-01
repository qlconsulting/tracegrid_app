import { z } from 'zod';
export const gridAnalysisInput = z.object({
  requestId: z.string().uuid(), kind: z.enum(['image', 'audio', 'video']), title: z.string().max(300),
  question: z.string().trim().min(1).max(2000), transcript: z.string().max(50000).default(''),
  frames: z.array(z.object({ data: z.string().max(1_400_000), at: z.number().min(0).max(86400).nullable() }).strict()).max(6).default([]),
}).strict().superRefine((value, ctx) => {
  if (!value.frames.length && !value.transcript.trim()) ctx.addIssue({ code: 'custom', message: 'Add an image, video frames or a transcript to analyze.' });
  if (value.kind === 'audio' && value.frames.length) ctx.addIssue({ code: 'custom', message: 'Audio analysis requires a transcript.' });
  if (value.kind === 'image' && value.frames.length !== 1) ctx.addIssue({ code: 'custom', message: 'Choose one image to analyze.' });
  for (const frame of value.frames) if (!/^\/9j\/[A-Za-z0-9+/=\r\n]+$/.test(frame.data)) ctx.addIssue({ code: 'custom', message: 'Use a supported JPEG image.' });
});
