import crypto from 'node:crypto';
import axios, { AxiosError } from 'axios';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';
import { decryptSecret } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export interface ZoomMeetingDetails {
  meetingNumber: string;
  passcode: string | null;
  joinUrl: string;
  uuid: string;
}

interface ZoomS2SCreds {
  accountId: string;
  clientId: string;
  clientSecret: string;
  hostUserId: string;
}

async function getS2SCreds(): Promise<ZoomS2SCreds> {
  if (env.ZOOM_ACCOUNT_ID && env.ZOOM_CLIENT_ID && env.ZOOM_CLIENT_SECRET) {
    return {
      accountId: env.ZOOM_ACCOUNT_ID,
      clientId: env.ZOOM_CLIENT_ID,
      clientSecret: env.ZOOM_CLIENT_SECRET,
      hostUserId: env.ZOOM_HOST_USER_ID || 'me',
    };
  }
  const settings = await prisma.systemSettings.findUnique({ where: { id: 'default' } });
  const accountId = decryptSecret(settings?.zoomAccountIdEnc) ?? '';
  const clientId = decryptSecret(settings?.zoomClientIdEnc) ?? '';
  const clientSecret = decryptSecret(settings?.zoomClientSecretEnc) ?? '';
  if (!accountId || !clientId || !clientSecret) {
    throw new AppError(400, 'ZOOM_AUTH_FAILED', 'Zoom Server-to-Server OAuth credentials are not configured.');
  }
  return {
    accountId,
    clientId,
    clientSecret,
    hostUserId: env.ZOOM_HOST_USER_ID || 'me',
  };
}

function mapZoomError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const axErr = err as AxiosError<{
    code?: number;
    message?: string;
    reason?: string;
    error_description?: string;
    error?: string;
  }>;
  const status = axErr.response?.status;
  const zoomMsg =
    axErr.response?.data?.message ||
    axErr.response?.data?.reason ||
    axErr.response?.data?.error_description ||
    axErr.response?.data?.error ||
    '';

  if (status === 401 || (status === 400 && axErr.response?.data?.error)) {
    return new AppError(401, 'ZOOM_AUTH_FAILED', zoomMsg || 'Zoom authentication failed: invalid or expired credentials.');
  }
  if (status === 400) {
    return new AppError(400, 'ZOOM_API_ERROR', zoomMsg || 'Zoom rejected the meeting request.');
  }
  if (status === 403 || axErr.response?.data?.code === 4711) {
    return new AppError(403, 'ZOOM_MISSING_SCOPE', zoomMsg || 'Zoom app is missing required meeting scopes.');
  }
  if (status === 404) {
    return new AppError(404, 'ZOOM_HOST_NOT_FOUND', zoomMsg || 'Zoom host user or meeting was not found.');
  }
  if (status === 429) {
    return new AppError(429, 'ZOOM_RATE_LIMITED', 'Zoom API rate limit exceeded. Please try again shortly.');
  }
  return new AppError(502, 'ZOOM_API_ERROR', zoomMsg || axErr.message || 'Zoom API request failed.');
}

async function withZoomRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const axErr = err as AxiosError;
    if (axErr.response?.status === 429) {
      const retryAfterSec = Number(axErr.response.headers['retry-after'] ?? 1);
      const delayMs = Math.min(5000, Math.max(500, (Number.isFinite(retryAfterSec) ? retryAfterSec : 1) * 1000));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      try {
        return await fn();
      } catch (retryErr) {
        throw mapZoomError(retryErr);
      }
    }
    throw mapZoomError(err);
  }
}

async function getS2SAccessToken(creds: ZoomS2SCreds): Promise<string> {
  const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
  const tokenRes = await withZoomRetry(() =>
    axios.post<{ access_token: string }>(
      `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(creds.accountId)}`,
      undefined,
      { headers: { Authorization: `Basic ${basic}` }, timeout: 30000 },
    ),
  );
  return tokenRes.data.access_token;
}

export function parseZoomUrl(meetingUrl: string): { meetingNumber: string; passcode: string | null } | null {
  try {
    const parsed = new URL(meetingUrl.trim());
    if (!parsed.hostname.toLowerCase().includes('zoom.')) return null;
    const match = parsed.pathname.match(/\/(?:j|wc\/join|s)\/(\d{9,11})/);
    if (!match?.[1]) return null;
    const passcode = parsed.searchParams.get('pwd') || null;
    return { meetingNumber: match[1], passcode };
  } catch {
    return null;
  }
}

export async function getZoomStatus(): Promise<{ connected: boolean; hostEmail?: string; error?: string }> {
  try {
    const creds = await getS2SCreds();
    const token = await getS2SAccessToken(creds);
    const res = await withZoomRetry(() =>
      axios.get<{ email?: string }>(`https://api.zoom.us/v2/users/${encodeURIComponent(creds.hostUserId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 30000,
      }),
    );
    return { connected: true, hostEmail: res.data.email };
  } catch (err) {
    const mapped = mapZoomError(err);
    return { connected: false, error: mapped.message };
  }
}

export async function createZoomMeetingForSession(params: {
  topic: string;
  startTime: Date;
  endTime: Date;
}): Promise<ZoomMeetingDetails> {
  const creds = await getS2SCreds();
  const token = await getS2SAccessToken(creds);
  const duration = Math.max(15, Math.round((params.endTime.getTime() - params.startTime.getTime()) / 60_000));

  const res = await withZoomRetry(() =>
    axios.post<{ id: number | string; uuid: string; join_url: string; password?: string }>(
      `https://api.zoom.us/v2/users/${encodeURIComponent(creds.hostUserId)}/meetings`,
      {
        topic: params.topic,
        type: 2,
        start_time: params.startTime.toISOString(),
        duration,
        timezone: 'Asia/Kolkata',
        settings: {
          join_before_host: true,
          mute_upon_entry: true,
          waiting_room: false,
          participant_video: false,
          meeting_authentication: false,
        },
      },
      {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        timeout: 30000,
      },
    ),
  );

  const parsed = parseZoomUrl(res.data.join_url);
  return {
    meetingNumber: String(res.data.id),
    passcode: res.data.password ?? parsed?.passcode ?? null,
    joinUrl: res.data.join_url,
    uuid: res.data.uuid,
  };
}

// Legacy non-throwing helper used by createSession/updateSession autoCreateZoom flag
export async function createZoomMeeting(params: {
  topic: string;
  startTime: Date;
  endTime: Date;
}): Promise<{ meetingUrl: string; externalMeetingId: string; meetingNumber: string; passcode: string | null; uuid: string } | null> {
  try {
    const details = await createZoomMeetingForSession(params);
    return {
      meetingUrl: details.joinUrl,
      externalMeetingId: details.meetingNumber,
      meetingNumber: details.meetingNumber,
      passcode: details.passcode,
      uuid: details.uuid,
    };
  } catch (err) {
    logger.warn('Zoom auto-create failed; falling back to manual link if provided', {
      message: err instanceof Error ? err.message : 'Unknown Zoom error',
    });
    return null;
  }
}

export async function updateZoomMeeting(
  meetingNumber: string,
  params: { topic?: string; startTime?: Date; endTime?: Date },
): Promise<void> {
  const creds = await getS2SCreds();
  const token = await getS2SAccessToken(creds);
  const body: Record<string, unknown> = { timezone: 'Asia/Kolkata' };
  if (params.topic) body.topic = params.topic;
  if (params.startTime) body.start_time = params.startTime.toISOString();
  if (params.startTime && params.endTime) {
    body.duration = Math.max(15, Math.round((params.endTime.getTime() - params.startTime.getTime()) / 60_000));
  }

  await withZoomRetry(() =>
    axios.patch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingNumber)}`, body, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      timeout: 30000,
    }),
  );
}

export async function deleteZoomMeeting(meetingNumber: string): Promise<void> {
  try {
    const creds = await getS2SCreds();
    const token = await getS2SAccessToken(creds);
    await withZoomRetry(() =>
      axios.delete(`https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingNumber)}`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 30000,
      }),
    );
  } catch (err) {
    const mapped = mapZoomError(err);
    // Ignore 404 if the meeting was already deleted on Zoom
    if (mapped.statusCode !== 404) {
      logger.warn('Failed to delete Zoom meeting', { meetingNumber, message: mapped.message });
    }
  }
}

export function signMeetingSdkJwt(meetingNumber: string, role: 0 | 1 = 0): { sdkJwt: string; expiresInSeconds: number } {
  if (!env.ZOOM_SDK_KEY || !env.ZOOM_SDK_SECRET) {
    throw new AppError(500, 'ZOOM_API_ERROR', 'Zoom Meeting SDK credentials are not configured.');
  }
  const iat = Math.floor(Date.now() / 1000);
  const expiresInSeconds = 3600;
  const exp = iat + expiresInSeconds;

  const payload = {
    appKey: env.ZOOM_SDK_KEY,
    sdkKey: env.ZOOM_SDK_KEY,
    mn: meetingNumber,
    role,
    iat,
    exp,
    tokenExp: exp,
  };

  const sdkJwt = jwt.sign(payload, env.ZOOM_SDK_SECRET, {
    algorithm: 'HS256',
    header: { alg: 'HS256', typ: 'JWT' },
  });

  return { sdkJwt, expiresInSeconds };
}

export function verifyZoomWebhookSignature(rawBody: Buffer, timestamp: string | undefined, signature: string | undefined): boolean {
  if (!env.ZOOM_WEBHOOK_SECRET_TOKEN || !timestamp || !signature) return false;
  const message = `v0:${timestamp}:${rawBody.toString('utf8')}`;
  const hash = crypto.createHmac('sha256', env.ZOOM_WEBHOOK_SECRET_TOKEN).update(message).digest('hex');
  const expected = `v0=${hash}`;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signZoomValidationToken(plainToken: string): string {
  return crypto.createHmac('sha256', env.ZOOM_WEBHOOK_SECRET_TOKEN).update(plainToken).digest('hex');
}
