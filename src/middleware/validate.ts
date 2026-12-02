import type { NextFunction, Request, Response } from 'express';
import { z, ZodError, ZodTypeAny } from 'zod';
import { AppError, ErrorDetail } from '../utils/errors.js';

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

function formatZodIssues(err: ZodError): { summary: string; details: ErrorDetail[] } {
  const details: ErrorDetail[] = err.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : 'root',
    message: issue.message,
  }));
  const summary = details.map((d) => `${d.field}: ${d.message}`).join('; ');
  return { summary, details };
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          const { summary, details } = formatZodIssues(parsed.error);
          throw new AppError(400, 'VALIDATION_ERROR', summary || 'Invalid path parameters', details);
        }
        req.params = parsed.data as Record<string, string>;
      }
      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          const { summary, details } = formatZodIssues(parsed.error);
          throw new AppError(400, 'VALIDATION_ERROR', summary || 'Invalid query parameters', details);
        }
        req.query = parsed.data as Request['query'];
      }
      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) {
          const { summary, details } = formatZodIssues(parsed.error);
          throw new AppError(422, 'VALIDATION_ERROR', summary || 'Invalid request body', details);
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