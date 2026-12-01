import type { AdminRole } from '@prisma/client';
import type { Lang } from '../utils/i18n.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      lang: Lang;
      appVersion?: string;
      platform?: string;
      deviceId?: string;
      studentAuth?: {
        studentId: string;
        sessionId: string;
        deviceId: string;
      };
      adminAuth?: {
        adminId: string;
        role: AdminRole;
        email: string;
      };
    }
  }
}

export {};
