import { z } from 'zod';

export const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const adminRefreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const adminUpdateMeSchema = z.object({
  name: z.string().trim().min(2).max(100),
});

export const adminChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export const createAdminUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8),
  role: z.enum(['SUPER_ADMIN', 'STAFF', 'FACULTY']),
  isActive: z.boolean().optional().default(true),
});

export const updateAdminUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(['SUPER_ADMIN', 'STAFF', 'FACULTY']).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).optional(),
});

export const createStudentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  batchId: z.string().min(1),
  mobile: z.string().trim().min(10).max(16),
  email: z.string().email().nullable().optional(),
  guardianName: z.string().trim().min(2).max(120),
  password: z.string().min(8).optional(),
  language: z.enum(['en', 'hi']).optional().default('en'),
  idCardValidTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const updateStudentSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  batchId: z.string().min(1).optional(),
  mobile: z.string().trim().min(10).max(16).optional(),
  email: z.string().email().nullable().optional(),
  guardianName: z.string().trim().min(2).max(120).optional(),
  language: z.enum(['en', 'hi']).optional(),
  isActive: z.boolean().optional(),
  idCardValidTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const resetStudentPasswordSchema = z.object({
  newPassword: z.string().min(8),
});

export const createEnquirySchema = z.object({
  studentName: z.string().trim().min(2).max(120),
  mobile: z.string().trim().min(10).max(16),
  email: z.string().email().nullable().optional(),
  guardianName: z.string().trim().min(2).max(120),
  courseInterest: z.string().trim().min(2).max(120),
  batchId: z.string().min(1).nullable().optional(),
  stage: z.enum(['NEW', 'CONTACTED', 'DEMO_SCHEDULED', 'CONVERTED', 'LOST']).optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export const updateEnquirySchema = createEnquirySchema.partial();

export const convertEnquirySchema = z.object({
  batchId: z.string().min(1),
  totalFeePaise: z.number().int().positive(),
  installmentCount: z.number().int().min(1).max(24),
  firstDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  interval: z.enum(['MONTHLY', 'QUARTERLY']).optional().default('MONTHLY'),
  customDueDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  password: z.string().min(8).optional(),
});

export const createBatchSchema = z.object({
  name: z.string().trim().min(2).max(120),
  course: z.string().trim().min(2).max(120),
  academicYear: z.number().int().min(2020).max(2100),
  isActive: z.boolean().optional().default(true),
});

export const updateBatchSchema = createBatchSchema.partial();

export const createSessionSchema = z.object({
  batchId: z.string().min(1),
  type: z.enum(['CLASS', 'STUDY_SPRINT', 'TEST']),
  subject: z.string().trim().min(1).max(100),
  topic: z.string().trim().min(1).max(200),
  room: z.string().trim().max(80).nullable().optional(),
  faculty: z.string().trim().max(120).nullable().optional(),
  startTime: z.string().datetime({ offset: true }),
  endTime: z.string().datetime({ offset: true }),
  status: z
    .enum(['SCHEDULED', 'LIVE', 'ONGOING', 'COMPLETED', 'CANCELLED', 'RESCHEDULED'])
    .optional()
    .default('SCHEDULED')
    .transform((v) => (v === 'LIVE' ? 'SCHEDULED' : v)),
  meetingUrl: z
    .preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().url().nullable().optional()),
  meetingProvider: z.enum(['ZOOM', 'MEET', 'YOUTUBE_LIVE', 'CUSTOM']).nullable().optional(),
  autoCreateZoom: z.boolean().optional().default(false),
});

export const updateSessionSchema = z.object({
  batchId: z.string().min(1).optional(),
  type: z.enum(['CLASS', 'STUDY_SPRINT', 'TEST']).optional(),
  subject: z.string().trim().min(1).max(100).optional(),
  topic: z.string().trim().min(1).max(200).optional(),
  room: z.string().trim().max(80).nullable().optional(),
  faculty: z.string().trim().max(120).nullable().optional(),
  startTime: z.string().datetime({ offset: true }).optional(),
  endTime: z.string().datetime({ offset: true }).optional(),
  status: z
    .enum(['SCHEDULED', 'LIVE', 'ONGOING', 'COMPLETED', 'CANCELLED', 'RESCHEDULED'])
    .transform((v) => (v === 'LIVE' ? 'SCHEDULED' : v))
    .optional(),
  meetingUrl: z
    .preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().url().nullable().optional()),
  meetingProvider: z.enum(['ZOOM', 'MEET', 'YOUTUBE_LIVE', 'CUSTOM']).nullable().optional(),
  autoCreateZoom: z.boolean().optional(),
});

export const bulkAttendanceSchema = z.object({
  sessionId: z.string().min(1),
  records: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED']),
      }),
    )
    .min(1),
  notifyAbsent: z.boolean().optional().default(false),
});

export const createExamSchema = z.object({
  batchId: z.string().min(1),
  title: z.string().trim().min(2).max(160),
  subject: z.string().trim().min(2).max(100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxScore: z.number().int().positive(),
  isPublished: z.boolean().optional().default(false),
});

export const updateExamSchema = createExamSchema.partial();

export const bulkExamScoresSchema = z.object({
  publish: z.boolean().optional().default(true),
  scores: z
    .array(
      z.object({
        studentId: z.string().min(1),
        score: z.number(),
        sections: z
          .array(
            z.object({
              subject: z.string().trim().min(1),
              score: z.number(),
              maxScore: z.number().positive(),
              correct: z.number().int().min(0).optional().default(0),
              incorrect: z.number().int().min(0).optional().default(0),
              unattempted: z.number().int().min(0).optional().default(0),
            }),
          )
          .optional(),
      }),
    )
    .min(1),
});

export const createBadgeSchema = z.object({
  code: z.string().trim().min(2).max(64),
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().min(4).max(300),
  icon: z.enum(['sun', 'flame', 'trophy', 'rocket', 'medal']),
  ruleType: z.string().trim().min(2).max(64).optional().default('MANUAL'),
  threshold: z.number().int().min(0).optional().default(0),
});

export const awardBadgeSchema = z.object({
  studentId: z.string().min(1),
  badgeId: z.string().min(1),
});

export const createInstallmentSchema = z.object({
  studentId: z.string().min(1),
  title: z.string().trim().min(2).max(120),
  amountPaise: z.number().int().positive(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const collectFeeSchema = z.object({
  installmentId: z.string().min(1),
  method: z.enum(['UPI', 'CASH', 'CARD', 'BANK_TRANSFER']),
  paymentId: z.string().trim().min(1).max(120).optional(),
});

export const remindFeesSchema = z.object({
  installmentIds: z.array(z.string().min(1)).optional(),
  studentIds: z.array(z.string().min(1)).optional(),
});

export const createNoticeSchema = z.object({
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(4000),
  category: z.string().trim().min(2).max(60),
  priority: z.enum(['NORMAL', 'URGENT']).optional().default('NORMAL'),
  batchId: z.string().min(1).nullable().optional(),
  sendPush: z.boolean().optional().default(true),
});

export const updateNoticeSchema = createNoticeSchema.partial();
