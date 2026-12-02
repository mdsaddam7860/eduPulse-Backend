import rateLimit from 'express-rate-limit';
import type { Request, Response } from 'express';
import { t } from '../utils/i18n.js';

function limitHandler(req: Request, res: Response): void {
  res.status(429).json({
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: t('TOO_MANY_REQUESTS', req.lang),
    },
  });
}

export const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => {
    const mobile = typeof req.body?.mobile === 'string' ? req.body.mobile : typeof req.body?.rollNo === 'string' ? req.body.rollNo : '';
    return `${req.ip}:${mobile}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
  handler: limitHandler,
});

export const mobileChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `${req.studentAuth?.studentId ?? 'anon'}:${req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  handler: limitHandler,
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: limitHandler,
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: limitHandler,
});

export const liveJoinLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => `${req.studentAuth?.studentId ?? 'anon'}:${req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  handler: limitHandler,
});
