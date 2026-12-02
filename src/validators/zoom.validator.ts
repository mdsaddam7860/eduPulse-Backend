import { z } from 'zod';

export const sessionIdParamSchema = z.object({
  sessionId: z.string().min(1),
});

export const linkZoomSchema = z.object({
  meetingUrl: z.string().trim().url('Valid Zoom meeting URL is required'),
});

export const joinTokenSchema = z.object({
  sessionId: z.string().min(1),
});
