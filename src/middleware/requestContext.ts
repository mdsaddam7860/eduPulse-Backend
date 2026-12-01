import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { parseLang } from '../utils/i18n.js';

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('X-Request-Id')?.trim();
  const requestId = incomingId && incomingId.length <= 128 ? incomingId : `req_${crypto.randomUUID()}`;
  req.requestId = requestId;
  req.lang = parseLang(req.header('Accept-Language'));
  req.appVersion = req.header('X-App-Version')?.trim();
  req.platform = req.header('X-Platform')?.trim();
  req.deviceId = req.header('X-Device-Id')?.trim();

  res.setHeader('X-Request-Id', requestId);
  next();
}
