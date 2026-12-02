import { env } from '../config/env.js';
import { Lang, t } from './i18n.js';

export interface ErrorDetail {
  field: string;
  message: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];
  public readonly extra?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message?: string,
    details?: ErrorDetail[],
    extra?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.extra = extra;
    Object.setPrototypeOf(this, AppError.prototype);
  }

  toResponse(lang: Lang): {
    error: { code: string; message: string; details?: ErrorDetail[]; [key: string]: unknown };
  } {
    const localized = t(this.code, lang, this.message);
    const includeDetails = env.NODE_ENV !== 'production' && this.details && this.details.length > 0;
    return {
      error: {
        code: this.code,
        message: this.message && this.message !== this.code && lang === 'en' ? this.message : localized,
        ...(includeDetails ? { details: this.details } : {}),
        ...(this.extra ?? {}),
      },
    };
  }
}
