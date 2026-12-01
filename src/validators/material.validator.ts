import { z } from 'zod';

export const createMaterialSchema = z.object({
  title: z.string().trim().min(2).max(160),
  subject: z.string().trim().min(2).max(100),
  topic: z
    .string()
    .trim()
    .max(160)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  batchId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  notifyStudents: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .default(false)
    .transform((v) => v === true || v === 'true'),
});

export const requestMobileOtpSchema = z.object({
  newMobile: z
    .string()
    .trim()
    .transform((val) => {
      const cleaned = val.replace(/[\s-]/g, '');
      if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
      return cleaned;
    })
    .refine((val) => /^\+91[6-9]\d{9}$/.test(val), 'Enter a valid Indian mobile number (+91XXXXXXXXXX)'),
  currentPassword: z.string().min(1).optional(),
});

export const verifyMobileOtpSchema = z.object({
  requestId: z.string().trim().min(1),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
});
