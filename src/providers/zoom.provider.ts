import axios from 'axios';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';
import { decryptSecret } from '../utils/crypto.js';

export interface ZoomMeetingResult {
  meetingUrl: string;
  externalMeetingId: string;
}

export async function createZoomMeeting(params: {
  topic: string;
  startTime: Date;
  endTime: Date;
}): Promise<ZoomMeetingResult | null> {
  const settings = await prisma.systemSettings.findUnique({ where: { id: 'default' } });
  if (!settings?.liveClassesZoomEnabled) return null;

  const accountId = decryptSecret(settings.zoomAccountIdEnc);
  const clientId = decryptSecret(settings.zoomClientIdEnc);
  const clientSecret = decryptSecret(settings.zoomClientSecretEnc);
  if (!accountId || !clientId || !clientSecret) return null;

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const tokenRes = await axios.post<{ access_token: string }>(
      `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`,
      undefined,
      { headers: { Authorization: `Basic ${basic}` }, timeout: 30000 },
    );

    const durationMin = Math.max(
      15,
      Math.round((params.endTime.getTime() - params.startTime.getTime()) / 60_000),
    );

    const meetingRes = await axios.post<{ id: number | string; join_url: string }>(
      'https://api.zoom.us/v2/users/me/meetings',
      {
        topic: params.topic,
        type: 2,
        start_time: params.startTime.toISOString(),
        duration: durationMin,
        timezone: 'Asia/Kolkata',
      },
      {
        headers: {
          Authorization: `Bearer ${tokenRes.data.access_token}`,
          'Content-Type': 'application/json',
        },
        timeout: 30000,
      },
    );

    return {
      meetingUrl: meetingRes.data.join_url,
      externalMeetingId: String(meetingRes.data.id),
    };
  } catch (err) {
    logger.warn('Zoom auto-create failed; falling back to manual link if provided', {
      message: err instanceof Error ? err.message : 'Unknown Zoom error',
    });
    return null;
  }
}
