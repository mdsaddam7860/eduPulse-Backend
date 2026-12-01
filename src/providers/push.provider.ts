import admin from 'firebase-admin';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';

let initialized = false;
let fcmEnabled = false;

function ensureFirebase(): boolean {
  if (initialized) return fcmEnabled;
  initialized = true;
  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    try {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: env.FIREBASE_PROJECT_ID,
          clientEmail: env.FIREBASE_CLIENT_EMAIL,
          privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
      fcmEnabled = true;
    } catch (err) {
      logger.error('Failed to initialize Firebase Admin SDK', { err });
      fcmEnabled = false;
    }
  }
  return fcmEnabled;
}

export interface PushPayload {
  title: string;
  body: string;
  route: '/notices' | '/fees' | '/focus' | '/materials' | '/videos' | '/doubts' | '/assignments' | '/leaves';
  extraData?: Record<string, string>;
}

export async function sendPushToStudents(
  studentIds: string[],
  payloadForLang: (lang: 'en' | 'hi') => PushPayload,
): Promise<void> {
  if (studentIds.length === 0) return;

  const tokens = await prisma.deviceToken.findMany({
    where: { studentId: { in: studentIds } },
    include: { student: { select: { language: true } } },
  });
  if (tokens.length === 0) return;

  const useFcm = ensureFirebase();
  const invalidTokenIds: string[] = [];

  for (const row of tokens) {
    const lang = row.student.language === 'hi' ? 'hi' : 'en';
    const payload = payloadForLang(lang);

    if (!useFcm) {
      logger.info('[PUSH NO-OP]', {
        studentId: row.studentId,
        tokenType: row.tokenType,
        platform: row.platform,
        route: payload.route,
        title: payload.title,
      });
      continue;
    }

    try {
      await admin.messaging().send({
        token: row.token,
        notification: { title: payload.title, body: payload.body },
        data: { route: payload.route, ...(payload.extraData ?? {}) },
        apns:
          row.tokenType === 'APNS' || row.platform === 'ios'
            ? { payload: { aps: { sound: 'default' } } }
            : undefined,
      });
    } catch (err: unknown) {
      const code =
        (err as { errorInfo?: { code?: string }; code?: string })?.errorInfo?.code ??
        (err as { code?: string })?.code;
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        invalidTokenIds.push(row.id);
      } else {
        logger.warn('FCM send failed', { studentId: row.studentId, code });
      }
    }
  }

  if (invalidTokenIds.length > 0) {
    await prisma.deviceToken.deleteMany({ where: { id: { in: invalidTokenIds } } });
    logger.info(`Pruned ${invalidTokenIds.length} invalid push tokens`);
  }
}
