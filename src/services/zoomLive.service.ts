import { prisma } from '../config/prisma.js';
import {
  createZoomMeetingForSession,
  deleteZoomMeeting,
  getZoomStatus,
  parseZoomUrl,
  signMeetingSdkJwt,
  signZoomValidationToken,
  updateZoomMeeting,
  verifyZoomWebhookSignature,
} from '../providers/zoom.provider.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export async function createSessionZoomMeeting(sessionId: string) {
  const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Class session not found.');
  if (session.status === 'CANCELLED') {
    throw new AppError(409, 'MEETING_CANCELLED', 'Cannot attach a Zoom meeting to a cancelled session.');
  }

  const details = await createZoomMeetingForSession({
    topic: `${session.subject}: ${session.topic}`,
    startTime: session.startTime,
    endTime: session.endTime,
  });

  await prisma.classSession.update({
    where: { id: sessionId },
    data: {
      meetingProvider: 'ZOOM',
      meetingNumber: details.meetingNumber,
      meetingPasscode: details.passcode ? encryptSecret(details.passcode) : null,
      meetingUrl: details.joinUrl,
      zoomMeetingUuid: details.uuid,
      externalMeetingId: details.meetingNumber,
    },
  });

  return {
    sessionId,
    meetingNumber: details.meetingNumber,
    passcode: details.passcode,
    meetingUrl: details.joinUrl,
  };
}

export async function updateSessionZoomMeeting(sessionId: string) {
  const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
  if (!session || !session.meetingNumber) {
    throw new AppError(404, 'NOT_FOUND', 'Zoom meeting not found for this session.');
  }

  await updateZoomMeeting(session.meetingNumber, {
    topic: `${session.subject}: ${session.topic}`,
    startTime: session.startTime,
    endTime: session.endTime,
  });

  return {
    sessionId,
    meetingNumber: session.meetingNumber,
    passcode: decryptSecret(session.meetingPasscode),
    meetingUrl: session.meetingUrl,
  };
}

export async function removeSessionZoomMeeting(sessionId: string) {
  const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Class session not found.');

  if (session.meetingNumber) {
    await deleteZoomMeeting(session.meetingNumber);
  }

  await prisma.classSession.update({
    where: { id: sessionId },
    data: {
      meetingProvider: null,
      meetingNumber: null,
      meetingPasscode: null,
      meetingUrl: null,
      zoomMeetingUuid: null,
      externalMeetingId: null,
    },
  });
}

export async function linkExistingZoomUrl(sessionId: string, meetingUrl: string) {
  const session = await prisma.classSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Class session not found.');

  const parsed = parseZoomUrl(meetingUrl);
  if (!parsed) {
    throw new AppError(422, 'INVALID_ZOOM_URL');
  }

  await prisma.classSession.update({
    where: { id: sessionId },
    data: {
      meetingProvider: 'ZOOM',
      meetingNumber: parsed.meetingNumber,
      meetingPasscode: parsed.passcode ? encryptSecret(parsed.passcode) : null,
      meetingUrl: meetingUrl.trim(),
      externalMeetingId: parsed.meetingNumber,
    },
  });

  return {
    sessionId,
    meetingNumber: parsed.meetingNumber,
    passcode: parsed.passcode,
    meetingUrl: meetingUrl.trim(),
  };
}

export async function getAdminZoomIntegrationStatus() {
  return getZoomStatus();
}

export async function issueStudentLiveJoinToken(studentId: string, sessionId: string) {
  const session = await prisma.classSession.findUnique({
    where: { id: sessionId },
  });
  if (!session || !session.meetingNumber) {
    throw new AppError(404, 'NOT_FOUND', 'Live meeting not found for this session.');
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, name: true, rollNo: true, batchId: true, isActive: true },
  });
  if (!student || !student.isActive) {
    throw new AppError(401, 'UNAUTHORIZED');
  }

  if (session.batchId !== student.batchId) {
    throw new AppError(403, 'NOT_ENROLLED');
  }

  if (session.status === 'CANCELLED' || !session.meetingProvider || !session.meetingUrl) {
    throw new AppError(409, 'MEETING_CANCELLED');
  }

  const now = new Date();
  const opensAtDate = new Date(session.startTime.getTime() - 15 * 60 * 1000);
  const closesAtDate = new Date(session.endTime.getTime() + 30 * 60 * 1000);

  if (now < opensAtDate || now > closesAtDate) {
    throw new AppError(
      409,
      'MEETING_NOT_ACTIVE',
      undefined,
      undefined,
      { opensAt: opensAtDate.toISOString() },
    );
  }

  const { sdkJwt, expiresInSeconds } = signMeetingSdkJwt(session.meetingNumber, 0);
  const passcode = decryptSecret(session.meetingPasscode) ?? '';

  await prisma.liveJoinAuditLog.create({
    data: {
      studentId: student.id,
      sessionId: session.id,
    },
  });

  return {
    sessionId: session.id,
    provider: 'ZOOM' as const,
    meetingNumber: session.meetingNumber,
    passcode,
    userName: `${student.name} (${student.rollNo})`,
    sdkJwt,
    expiresInSeconds,
    joinUrl: session.meetingUrl,
    joinToken: null,
  };
}

export async function handleZoomWebhook(
  rawBody: Buffer,
  timestamp: string | undefined,
  signature: string | undefined,
) {
  const body = JSON.parse(rawBody.toString('utf8')) as {
    event?: string;
    payload?: {
      plainToken?: string;
      object?: { id?: number | string; uuid?: string };
    };
  };

  if (body.event === 'endpoint.url_validation' && body.payload?.plainToken) {
    return {
      plainToken: body.payload.plainToken,
      encryptedToken: signZoomValidationToken(body.payload.plainToken),
    };
  }

  if (!verifyZoomWebhookSignature(rawBody, timestamp, signature)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid Zoom webhook signature.');
  }

  const meetingId = body.payload?.object?.id ? String(body.payload.object.id) : undefined;
  const uuid = body.payload?.object?.uuid;

  if (meetingId || uuid) {
    const where = {
      OR: [
        ...(uuid ? [{ zoomMeetingUuid: uuid }] : []),
        ...(meetingId ? [{ meetingNumber: meetingId }] : []),
      ],
    };

    if (body.event === 'meeting.started') {
      await prisma.classSession.updateMany({ where, data: { status: 'ONGOING' } });
    } else if (body.event === 'meeting.ended') {
      await prisma.classSession.updateMany({ where, data: { status: 'COMPLETED' } });
    }
  }

  return { ok: true };
}
