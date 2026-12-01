import { z } from 'zod';

export const updateBrandingSchema = z.object({
  instituteName: z.string().trim().min(2).max(140).optional(),
  instituteAddress: z.string().trim().max(300).optional(),
  institutePhone: z.string().trim().max(32).optional(),
  instituteEmail: z.string().email().or(z.literal('')).optional(),
  instituteGstin: z.string().trim().max(32).optional(),
  primaryBrandColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'primaryBrandColor must be #RRGGBB')
    .optional(),
  customDomain: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, 'Invalid hostname')
    .nullable()
    .optional(),
  domainVerified: z.boolean().optional(),
});

export const updateAuthSettingsSchema = z.object({
  googleLoginEnabled: z.boolean().optional(),
  appleLoginEnabled: z.boolean().optional(),
  phoneOtpEnabled: z.boolean().optional(),
  firebaseApiKey: z.string().nullable().optional(),
  firebaseProjectId: z.string().nullable().optional(),
  googleClientId: z.string().nullable().optional(),
  appleClientId: z.string().nullable().optional(),
});

export const updatePaymentSettingsSchema = z.object({
  razorpayMode: z.enum(['TEST', 'LIVE']).optional(),
  razorpayKeyId: z.string().nullable().optional(),
  razorpayKeySecret: z.string().nullable().optional(),
  razorpayWebhookSecret: z.string().nullable().optional(),
});

export const updateCommsSettingsSchema = z.object({
  smtpHost: z.string().trim().nullable().optional(),
  smtpPort: z.number().int().min(1).max(65535).nullable().optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().nullable().optional(),
  smtpPass: z.string().nullable().optional(),
  smtpFromEmail: z.string().email().nullable().optional(),
  whatsappEnabled: z.boolean().optional(),
  whatsappPhoneNumberId: z.string().trim().nullable().optional(),
  whatsappBusinessAccountId: z.string().trim().nullable().optional(),
  whatsappAccessToken: z.string().nullable().optional(),
  smsProvider: z.enum(['CONSOLE', 'MSG91']).optional(),
  smsSenderId: z.string().trim().nullable().optional(),
  smsTemplateId: z.string().trim().nullable().optional(),
  smsApiKey: z.string().nullable().optional(),
});

export const updateModulesSettingsSchema = z.object({
  onlineExamsEnabled: z.boolean().optional(),
  liveClassesZoomEnabled: z.boolean().optional(),
  transportModuleEnabled: z.boolean().optional(),
  focusModeEnabled: z.boolean().optional(),
  gamifiedBadgesEnabled: z.boolean().optional(),
  whatsappRemindersEnabled: z.boolean().optional(),
  weeklyFocusGoalMinutes: z.number().int().min(60).max(3000).optional(),
});
