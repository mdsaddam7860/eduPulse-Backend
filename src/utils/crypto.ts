import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ENC_KEY = Buffer.from(env.CONFIG_ENCRYPTION_KEY, 'hex');

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateNumericOtp(length = 6): string {
  const max = 10 ** length;
  const num = crypto.randomInt(0, max);
  return num.toString().padStart(length, '0');
}

export function maskMobile(mobile: string): string {
  const clean = mobile.replace(/\s+/g, '');
  if (clean.length <= 4) return '••••';
  const tail = clean.slice(-4);
  if (clean.startsWith('+91')) {
    return `+91 ••••••${tail}`;
  }
  return `••••••${tail}`;
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    const parts = payload.split(':');
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, dataHex] = parts;
    if (!ivHex || !tagHex || !dataHex) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function maskSecretValue(plaintext: string | null | undefined): { isSet: boolean; masked: string | null } {
  if (!plaintext) return { isSet: false, masked: null };
  const tail = plaintext.length > 4 ? plaintext.slice(-4) : '••••';
  return { isSet: true, masked: `••••••••${tail}` };
}

export function isMaskedPlaceholder(value: string | null | undefined): boolean {
  if (!value) return true;
  return value.startsWith('••••');
}

export function signQrPayload(payload: {
  studentId: string;
  rollNo: string;
  validTill: string;
}): string {
  const body = {
    sid: payload.studentId,
    r: payload.rollNo,
    vt: payload.validTill,
    iat: Math.floor(Date.now() / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.QR_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyQrPayload(token: string): { sid: string; r: string; vt: string; iat: number } | null {
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = crypto
    .createHmac('sha256', env.QR_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sid?: string;
      r?: string;
      vt?: string;
      iat?: number;
    };
    if (!parsed.sid || !parsed.r || !parsed.vt) return null;
    return { sid: parsed.sid, r: parsed.r, vt: parsed.vt, iat: parsed.iat ?? 0 };
  } catch {
    return null;
  }
}

export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string,
): boolean {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyWebhookSignature(rawBody: Buffer, signature: string, secret: string): boolean {
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
