import { Lang, t } from './i18n.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message?: string) {
    super(message ?? code);
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, AppError.prototype);
  }

  toResponse(lang: Lang): { error: { code: string; message: string } } {
    const localized = t(this.code, lang, this.message);
    return {
      error: {
        code: this.code,
        message: this.message && this.message !== this.code && lang === 'en' ? this.message : localized,
      },
    };
  }
}
