import { z } from 'zod';

export const profileUpdateInputSchema = z.record(z.unknown()).superRefine((obj, ctx) => {
  const allowed = new Set(['email', 'language']);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `FIELD_NOT_EDITABLE:${key}`,
      });
    }
  }
});

export const scheduleRangeQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'INVALID_RANGE'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'INVALID_RANGE'),
});

export const attendanceQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'INVALID_MONTH')
    .optional(),
});

export const examListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
});

export const focusSessionInputSchema = z.object({
  clientSessionId: z.string().min(1).max(128),
  startedAt: z.string().datetime({ offset: true }),
  completedAt: z.string().datetime({ offset: true }),
  focusMinutes: z.number().int().min(1).max(600),
  pausedSeconds: z.number().int().min(0).max(3600).optional().default(0),
  breakMinutes: z.number().int().min(0).max(120).optional().default(0),
});

export const createOrderSchema = z.object({
  installmentId: z.string().min(1),
});

export const verifyPaymentSchema = z.object({
  installmentId: z.string().min(1),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
});

export const deviceTokenSchema = z.object({
  token: z.string().min(1).max(512),
  tokenType: z.enum(['FCM', 'APNS']),
  platform: z.enum(['android', 'ios']),
  appVersion: z.string().min(1).max(32),
});

export const deleteDeviceTokenSchema = z.object({
  token: z.string().min(1).max(512),
});
