import { z } from 'zod';

export const otpRequestSchema = z.object({
  mobile: z.string().trim().min(10, 'Valid mobile number is required').max(16),
});

export const otpVerifySchema = z.object({
  requestId: z.string().trim().min(1),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
});

export const passwordLoginSchema = z.object({
  rollNo: z.string().trim().min(1),
  password: z.string().min(1),
});

export const passwordForgotSchema = z.object({
  rollNo: z.string().trim().min(1),
});

export const passwordResetSchema = z.object({
  requestId: z.string().trim().min(1),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1),
});
