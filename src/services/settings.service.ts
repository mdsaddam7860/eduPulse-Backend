import nodemailer from 'nodemailer';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { storageProvider } from '../providers/storage.provider.js';
import {
  decryptSecret,
  encryptSecret,
  isMaskedPlaceholder,
  maskSecretValue,
} from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { formatIstIso } from '../utils/time.js';

async function ensureSettings() {
  return prisma.systemSettings.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      instituteName: env.INSTITUTE_NAME,
      instituteAddress: env.INSTITUTE_ADDRESS,
      institutePhone: env.INSTITUTE_PHONE,
      instituteEmail: env.INSTITUTE_EMAIL,
      instituteGstin: env.INSTITUTE_GSTIN,
      weeklyFocusGoalMinutes: env.WEEKLY_FOCUS_GOAL_MINUTES,
    },
    update: {},
  });
}

function resolveSecretPatch(incoming: string | null | undefined, currentEnc: string | null): string | null | undefined {
  if (incoming === undefined) return undefined;
  if (incoming === null || incoming === '') return null;
  if (isMaskedPlaceholder(incoming)) return currentEnc ?? undefined;
  return encryptSecret(incoming);
}

export async function getBrandingSettings() {
  const s = await ensureSettings();
  return {
    instituteName: s.instituteName,
    instituteAddress: s.instituteAddress,
    institutePhone: s.institutePhone,
    instituteEmail: s.instituteEmail,
    instituteGstin: s.instituteGstin,
    lightLogoUrl: s.lightLogoUrl,
    darkLogoUrl: s.darkLogoUrl,
    primaryBrandColor: s.primaryBrandColor,
    customDomain: s.customDomain,
    domainVerified: s.domainVerified,
  };
}

export async function updateBrandingSettings(data: Record<string, unknown>) {
  await ensureSettings();
  const s = await prisma.systemSettings.update({
    where: { id: 'default' },
    data,
  });
  return {
    instituteName: s.instituteName,
    instituteAddress: s.instituteAddress,
    institutePhone: s.institutePhone,
    instituteEmail: s.instituteEmail,
    instituteGstin: s.instituteGstin,
    lightLogoUrl: s.lightLogoUrl,
    darkLogoUrl: s.darkLogoUrl,
    primaryBrandColor: s.primaryBrandColor,
    customDomain: s.customDomain,
    domainVerified: s.domainVerified,
  };
}

export async function uploadBrandingLogo(mode: 'light' | 'dark', file: Express.Multer.File) {
  const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
  if (!allowed.has(file.mimetype)) {
    throw new AppError(422, 'UNSUPPORTED_IMAGE', 'Logo must be PNG, JPEG, WebP, or SVG.');
  }
  const ext =
    file.mimetype === 'image/svg+xml'
      ? 'svg'
      : file.mimetype === 'image/png'
        ? 'png'
        : file.mimetype === 'image/webp'
          ? 'webp'
          : 'jpg';
  const uploaded = await storageProvider.upload(`branding/logo-${mode}.${ext}`, file.buffer, file.mimetype);
  const s = await ensureSettings();
  const oldUrl = mode === 'light' ? s.lightLogoUrl : s.darkLogoUrl;
  await prisma.systemSettings.update({
    where: { id: 'default' },
    data: mode === 'light' ? { lightLogoUrl: uploaded.url } : { darkLogoUrl: uploaded.url },
  });
  if (oldUrl && !oldUrl.includes(`logo-${mode}.${ext}`)) {
    await storageProvider.deleteByUrl(oldUrl);
  }
  return { mode, url: uploaded.url };
}

export async function getAuthSettings() {
  const s = await ensureSettings();
  return {
    googleLoginEnabled: s.googleLoginEnabled,
    appleLoginEnabled: s.appleLoginEnabled,
    phoneOtpEnabled: s.phoneOtpEnabled,
    firebaseApiKey: maskSecretValue(decryptSecret(s.firebaseApiKeyEnc)),
    firebaseProjectId: maskSecretValue(decryptSecret(s.firebaseProjectIdEnc)),
    googleClientId: maskSecretValue(decryptSecret(s.googleClientIdEnc)),
    appleClientId: maskSecretValue(decryptSecret(s.appleClientIdEnc)),
  };
}

export async function updateAuthSettings(input: {
  googleLoginEnabled?: boolean;
  appleLoginEnabled?: boolean;
  phoneOtpEnabled?: boolean;
  firebaseApiKey?: string | null;
  firebaseProjectId?: string | null;
  googleClientId?: string | null;
  appleClientId?: string | null;
}) {
  const s = await ensureSettings();
  await prisma.systemSettings.update({
    where: { id: 'default' },
    data: {
      googleLoginEnabled: input.googleLoginEnabled,
      appleLoginEnabled: input.appleLoginEnabled,
      phoneOtpEnabled: input.phoneOtpEnabled,
      firebaseApiKeyEnc: resolveSecretPatch(input.firebaseApiKey, s.firebaseApiKeyEnc),
      firebaseProjectIdEnc: resolveSecretPatch(input.firebaseProjectId, s.firebaseProjectIdEnc),
      googleClientIdEnc: resolveSecretPatch(input.googleClientId, s.googleClientIdEnc),
      appleClientIdEnc: resolveSecretPatch(input.appleClientId, s.appleClientIdEnc),
    },
  });
  return getAuthSettings();
}

export async function getPaymentSettings() {
  const s = await ensureSettings();
  return {
    razorpayMode: s.razorpayMode,
    razorpayKeyId: maskSecretValue(decryptSecret(s.razorpayKeyIdEnc) ?? (env.RAZORPAY_KEY_ID || null)),
    razorpayKeySecret: maskSecretValue(decryptSecret(s.razorpayKeySecretEnc) ?? (env.RAZORPAY_KEY_SECRET || null)),
    razorpayWebhookSecret: maskSecretValue(
      decryptSecret(s.razorpayWebhookSecretEnc) ?? (env.RAZORPAY_WEBHOOK_SECRET || null),
    ),
  };
}

export async function updatePaymentSettings(input: {
  razorpayMode?: 'TEST' | 'LIVE';
  razorpayKeyId?: string | null;
  razorpayKeySecret?: string | null;
  razorpayWebhookSecret?: string | null;
}) {
  const s = await ensureSettings();
  await prisma.systemSettings.update({
    where: { id: 'default' },
    data: {
      razorpayMode: input.razorpayMode,
      razorpayKeyIdEnc: resolveSecretPatch(input.razorpayKeyId, s.razorpayKeyIdEnc),
      razorpayKeySecretEnc: resolveSecretPatch(input.razorpayKeySecret, s.razorpayKeySecretEnc),
      razorpayWebhookSecretEnc: resolveSecretPatch(input.razorpayWebhookSecret, s.razorpayWebhookSecretEnc),
    },
  });
  return getPaymentSettings();
}

export async function testRazorpayConnection() {
  const s = await ensureSettings();
  const keyId = decryptSecret(s.razorpayKeyIdEnc) || env.RAZORPAY_KEY_ID;
  const keySecret = decryptSecret(s.razorpayKeySecretEnc) || env.RAZORPAY_KEY_SECRET;
  const started = Date.now();

  if (env.RAZORPAY_MOCK_MODE || !keyId || !keySecret) {
    return {
      ok: true,
      mode: s.razorpayMode,
      latencyMs: Date.now() - started,
      message: 'Mock mode active (no live Razorpay credentials configured).',
    };
  }

  try {
    const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
    await rzp.orders.all({ count: 1 });
    return {
      ok: true,
      mode: s.razorpayMode,
      latencyMs: Date.now() - started,
      message: 'Razorpay API connection verified.',
    };
  } catch (err) {
    const msg =
      (err as { error?: { description?: string } })?.error?.description ||
      (err instanceof Error ? err.message : 'Razorpay connection failed.');
    return {
      ok: false,
      mode: s.razorpayMode,
      latencyMs: Date.now() - started,
      message: msg,
    };
  }
}

export async function getSystemHealth() {
  const dbStart = Date.now();
  let dbStatus: 'UP' | 'DOWN' = 'UP';
  let dbLatencyMs = 0;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbLatencyMs = Date.now() - dbStart;
  } catch {
    dbStatus = 'DOWN';
    dbLatencyMs = Date.now() - dbStart;
  }

  const jobs = await prisma.cronJobRun.findMany({ orderBy: { jobName: 'asc' } });
  const mem = process.memoryUsage();

  return {
    database: {
      status: dbStatus,
      latencyMs: dbLatencyMs,
    },
    server: {
      status: 'UP',
      uptimeSeconds: Math.floor(process.uptime()),
      nodeVersion: process.version,
      environment: env.NODE_ENV,
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
      },
    },
    cronJobs: jobs.map((j) => ({
      jobName: j.jobName,
      schedule: j.schedule,
      status: j.status,
      lastRunAt: j.lastRunAt ? formatIstIso(j.lastRunAt) : null,
      nextRunAt: j.nextRunAt ? formatIstIso(j.nextRunAt) : null,
      lastDurationMs: j.lastDurationMs,
      lastError: j.lastError,
    })),
  };
}

export async function getCommsSettings() {
  const s = await ensureSettings();
  return {
    smtp: {
      host: s.smtpHost,
      port: s.smtpPort,
      secure: s.smtpSecure,
      username: s.smtpUser,
      password: maskSecretValue(decryptSecret(s.smtpPassEnc)),
      fromEmail: s.smtpFromEmail,
    },
    whatsapp: {
      enabled: s.whatsappEnabled,
      phoneNumberId: s.whatsappPhoneNumberId,
      businessAccountId: s.whatsappBusinessAccountId,
      accessToken: maskSecretValue(decryptSecret(s.whatsappAccessTokenEnc)),
    },
    sms: {
      provider: s.smsProvider,
      senderId: s.smsSenderId,
      templateId: s.smsTemplateId,
      apiKey: maskSecretValue(decryptSecret(s.smsApiKeyEnc)),
    },
  };
}

export async function updateCommsSettings(input: {
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpSecure?: boolean;
  smtpUser?: string | null;
  smtpPass?: string | null;
  smtpFromEmail?: string | null;
  whatsappEnabled?: boolean;
  whatsappPhoneNumberId?: string | null;
  whatsappBusinessAccountId?: string | null;
  whatsappAccessToken?: string | null;
  smsProvider?: string;
  smsSenderId?: string | null;
  smsTemplateId?: string | null;
  smsApiKey?: string | null;
}) {
  const s = await ensureSettings();
  await prisma.systemSettings.update({
    where: { id: 'default' },
    data: {
      smtpHost: input.smtpHost,
      smtpPort: input.smtpPort,
      smtpSecure: input.smtpSecure,
      smtpUser: input.smtpUser,
      smtpPassEnc: resolveSecretPatch(input.smtpPass, s.smtpPassEnc),
      smtpFromEmail: input.smtpFromEmail,
      whatsappEnabled: input.whatsappEnabled,
      whatsappPhoneNumberId: input.whatsappPhoneNumberId,
      whatsappBusinessAccountId: input.whatsappBusinessAccountId,
      whatsappAccessTokenEnc: resolveSecretPatch(input.whatsappAccessToken, s.whatsappAccessTokenEnc),
      smsProvider: input.smsProvider,
      smsSenderId: input.smsSenderId,
      smsTemplateId: input.smsTemplateId,
      smsApiKeyEnc: resolveSecretPatch(input.smsApiKey, s.smsApiKeyEnc),
    },
  });
  return getCommsSettings();
}

export async function testSmtpConnection() {
  const s = await ensureSettings();
  if (!s.smtpHost || !s.smtpUser) {
    return { ok: false, message: 'SMTP host and username must be configured first.' };
  }
  const pass = decryptSecret(s.smtpPassEnc) ?? '';
  const transporter = nodemailer.createTransport({
    host: s.smtpHost,
    port: s.smtpPort ?? 587,
    secure: s.smtpSecure,
    auth: { user: s.smtpUser, pass },
    connectionTimeout: 10000,
  });
  try {
    await transporter.verify();
    return { ok: true, message: 'SMTP connection verified successfully.' };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'SMTP verification failed.' };
  }
}

export async function getModulesSettings() {
  const s = await ensureSettings();
  return {
    onlineExamsEnabled: s.onlineExamsEnabled,
    liveClassesZoomEnabled: s.liveClassesZoomEnabled,
    transportModuleEnabled: s.transportModuleEnabled,
    focusModeEnabled: s.focusModeEnabled,
    gamifiedBadgesEnabled: s.gamifiedBadgesEnabled,
    whatsappRemindersEnabled: s.whatsappRemindersEnabled,
    weeklyFocusGoalMinutes: s.weeklyFocusGoalMinutes,
  };
}

export async function updateModulesSettings(data: Record<string, unknown>) {
  await ensureSettings();
  await prisma.systemSettings.update({
    where: { id: 'default' },
    data,
  });
  return getModulesSettings();
}

export async function getLiveClassesSettings() {
  const s = await ensureSettings();
  return {
    liveClassesZoomEnabled: s.liveClassesZoomEnabled,
    zoomAccountId: maskSecretValue(decryptSecret(s.zoomAccountIdEnc)),
    zoomClientId: maskSecretValue(decryptSecret(s.zoomClientIdEnc)),
    zoomClientSecret: maskSecretValue(decryptSecret(s.zoomClientSecretEnc)),
  };
}

export async function updateLiveClassesSettings(input: {
  liveClassesZoomEnabled?: boolean;
  zoomAccountId?: string | null;
  zoomClientId?: string | null;
  zoomClientSecret?: string | null;
}) {
  const s = await ensureSettings();
  await prisma.systemSettings.update({
    where: { id: 'default' },
    data: {
      liveClassesZoomEnabled: input.liveClassesZoomEnabled,
      zoomAccountIdEnc: resolveSecretPatch(input.zoomAccountId, s.zoomAccountIdEnc),
      zoomClientIdEnc: resolveSecretPatch(input.zoomClientId, s.zoomClientIdEnc),
      zoomClientSecretEnc: resolveSecretPatch(input.zoomClientSecret, s.zoomClientSecretEnc),
    },
  });
  return getLiveClassesSettings();
}

export async function getPublicConfig() {
  const s = await ensureSettings();
  return {
    branding: {
      instituteName: s.instituteName || env.INSTITUTE_NAME,
      instituteAddress: s.instituteAddress || env.INSTITUTE_ADDRESS,
      institutePhone: s.institutePhone || env.INSTITUTE_PHONE,
      instituteEmail: s.instituteEmail || env.INSTITUTE_EMAIL,
      lightLogoUrl: s.lightLogoUrl,
      darkLogoUrl: s.darkLogoUrl,
      primaryBrandColor: s.primaryBrandColor,
      customDomain: s.customDomain,
    },
    auth: {
      googleLoginEnabled: s.googleLoginEnabled,
      appleLoginEnabled: s.appleLoginEnabled,
      phoneOtpEnabled: s.phoneOtpEnabled,
    },
    modules: {
      onlineExamsEnabled: s.onlineExamsEnabled,
      liveClassesZoomEnabled: s.liveClassesZoomEnabled,
      transportModuleEnabled: s.transportModuleEnabled,
      focusModeEnabled: s.focusModeEnabled,
      gamifiedBadgesEnabled: s.gamifiedBadgesEnabled,
      whatsappRemindersEnabled: s.whatsappRemindersEnabled,
    },
  };
}
