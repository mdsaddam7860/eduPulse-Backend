import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';
import { t } from '../utils/i18n.js';

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: t('NOT_FOUND', req.lang),
    },
  });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(err.toResponse(req.lang));
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: { code: 'FILE_TOO_LARGE', message: t('FILE_TOO_LARGE', req.lang) },
      });
      return;
    }
    res.status(422).json({
      error: { code: 'UNSUPPORTED_IMAGE', message: t('UNSUPPORTED_IMAGE', req.lang) },
    });
    return;
  }

  logger.error('Unhandled error', {
    requestId: req.requestId,
    path: req.path,
    method: req.method,
    error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: t('INTERNAL_ERROR', req.lang),
    },
  });
}
