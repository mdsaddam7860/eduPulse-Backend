import { z } from 'zod';

export const createVideoSchema = z.object({
  batchId: z.string().trim().nullable().optional(),
  subject: z.string().trim().min(2).max(100),
  topic: z.string().trim().max(160).nullable().optional(),
  title: z.string().trim().min(2).max(200),
  videoProvider: z.enum(['YOUTUBE', 'VIMEO', 'S3', 'CUSTOM']).default('YOUTUBE'),
  videoUrl: z.string().url(),
  thumbnailUrl: z.string().url().nullable().optional(),
  durationSeconds: z.number().int().positive().nullable().optional(),
  isPublished: z.boolean().optional().default(true),
  notifyStudents: z.boolean().optional().default(false),
});

export const updateVideoSchema = createVideoSchema.partial();

export const verifyQrSchema = z.object({
  qrPayload: z.string().min(10).max(1000),
});

export const createLeaveSchema = z.object({
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(4).max(500),
});

export const reviewLeaveSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  adminRemark: z.string().trim().max(400).nullable().optional(),
});

export const createDoubtSchema = z.object({
  subject: z.string().trim().min(2).max(100),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(2000),
  attachmentUrl: z.string().url().nullable().optional(),
});

export const doubtReplySchema = z.object({
  message: z.string().trim().min(1).max(2000),
});

export const updateDoubtStatusSchema = z.object({
  status: z.enum(['OPEN', 'ANSWERED', 'CLOSED']),
});

export const createAssignmentSchema = z.object({
  batchId: z.string().trim().nullable().optional(),
  subject: z.string().trim().min(2).max(100),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(3000),
  attachmentUrl: z.string().url().nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxScore: z.number().int().positive().nullable().optional(),
  notifyStudents: z.boolean().optional().default(true),
});

export const gradeAssignmentSchema = z.object({
  score: z.number().int().min(0).nullable().optional(),
  feedback: z.string().trim().max(1000).nullable().optional(),
});

export const updateZoomSettingsSchema = z.object({
  liveClassesZoomEnabled: z.boolean().optional(),
  zoomAccountId: z.string().nullable().optional(),
  zoomClientId: z.string().nullable().optional(),
  zoomClientSecret: z.string().nullable().optional(),
});
