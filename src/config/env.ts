import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  APP_BASE_URL: z.string().url().default('http://localhost:5000'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  JWT_ADMIN_ACCESS_SECRET: z.string().min(16, 'JWT_ADMIN_ACCESS_SECRET must be at least 16 chars'),
  JWT_ADMIN_REFRESH_SECRET: z.string().min(16, 'JWT_ADMIN_REFRESH_SECRET must be at least 16 chars'),
  QR_SIGNING_SECRET: z.string().min(16, 'QR_SIGNING_SECRET must be at least 16 chars'),
  CONFIG_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'CONFIG_ENCRYPTION_KEY must be 64 hex chars (32 bytes)'),
  ENFORCE_SINGLE_DEVICE: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v.toLowerCase() !== 'false'),

  OTP_PROVIDER: z.enum(['console', 'msg91']).default('console'),
  DEV_FIXED_OTP: z.string().optional().default(''),
  MSG91_AUTH_KEY: z.string().optional().default(''),
  MSG91_TEMPLATE_ID: z.string().optional().default(''),
  MSG91_SENDER_ID: z.string().optional().default(''),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIR: z.string().default('uploads'),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().optional().default('ap-south-1'),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_PUBLIC_BASE_URL: z.string().optional().default(''),

  RAZORPAY_MOCK_MODE: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v.toLowerCase() === 'true'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),

  ZOOM_ACCOUNT_ID: z.string().optional().default(''),
  ZOOM_CLIENT_ID: z.string().optional().default(''),
  ZOOM_CLIENT_SECRET: z.string().optional().default(''),
  ZOOM_HOST_USER_ID: z.string().optional().default('me'),
  ZOOM_SDK_KEY: z.string().optional().default(''),
  ZOOM_SDK_SECRET: z.string().optional().default(''),
  ZOOM_WEBHOOK_SECRET_TOKEN: z.string().optional().default(''),

  INSTITUTE_NAME: z.string().default('EduPulse Academy'),
  INSTITUTE_ADDRESS: z.string().default('Boring Road, Patna, Bihar 800001'),
  INSTITUTE_PHONE: z.string().default('+91 612 250 1234'),
  INSTITUTE_EMAIL: z.string().default('support@edupulse.in'),
  INSTITUTE_GSTIN: z.string().default(''),
  WEEKLY_FOCUS_GOAL_MINUTES: z.coerce.number().int().positive().default(600),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const corsOrigins = env.CORS_ORIGINS.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
