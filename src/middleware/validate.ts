import type { NextFunction, Request, Response } from 'express';
import { z, ZodTypeAny } from 'zod';
import { AppError } from '../utils/errors.js';

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid path parameters');
        }
        req.params = parsed.data as Record<string, string>;
      }
      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid query parameters');
        }
        req.query = parsed.data as Request['query'];
      }
      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) {
          const first = parsed.error.issues[0];
          throw new AppError(422, 'VALIDATION_ERROR', first?.message ?? 'Invalid request body');
        }
        req.body = parsed.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const zIdParam = z.object({ id: z.string().min(1) });
