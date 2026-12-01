import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { getOtpProvider } from '../providers/otp.provider.js';
import { AppError } from '../utils/errors.js';
import { generateNumericOtp, maskMobile, randomToken, sha256 } from '../utils/crypto.js';

const STUDENT_ACCESS_TTL = '15m';
const STUDENT_REFRESH_DAYS = 30;
const GRACE_WINDOW_MS = 30_000;

function signStudentAccessToken(studentId: string, sessionId: string, deviceId: string): string {
  return jwt.sign(
    { sub: studentId, sid: sessionId, did: deviceId, typ: 'student_access' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: STUDENT_ACCESS_TTL },
  );
}

async function createSessionTokens(studentId: string, deviceId: string) {
  const now = new Date();
  const refreshRaw = `st_${randomToken(36)}`;
  const refreshHash = sha256(refreshRaw);
  const expiresAt = new Date(now.getTime() + STUDENT_REFRESH_DAYS * 24 * 60 * 60 * 1000);

  const session = await prisma.$transaction(async (tx) => {
    if (env.ENFORCE_SINGLE_DEVICE) {
      const oldSessions = await tx.studentSession.findMany({
        where: { studentId, isRevoked: false },
        select: { id: true },
      });
      if (oldSessions.length > 0) {
        const oldIds = oldSessions.map((s) => s.id);
        await tx.studentSession.updateMany({
          where: { id: { in: oldIds } },
          data: { isRevoked: true, revokedAt: now },
        });
        await tx.studentRefreshToken.updateMany({
          where: { sessionId: { in: oldIds }, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.deviceToken.deleteMany({
          where: { sessionId: { in: oldIds } },
        });
      }
    }

    const createdSession = await tx.studentSession.create({
      data: { studentId, deviceId },
    });

    await tx.studentRefreshToken.create({
      data: {
        sessionId: createdSession.id,
        studentId,
        tokenHash: refreshHash,
        expiresAt,
      },
    });

    return createdSession;
  });

  const accessToken = signStudentAccessToken(studentId, session.id, deviceId);
  return { accessToken, refreshToken: refreshRaw };
}

export async function requestOtp(mobile: string) {
  const normalized = mobile.trim();
  const student = await prisma.student.findFirst({
    where: { mobile: normalized, isActive: true },
    select: { id: true, mobile: true },
  });

  const otp =
    env.NODE_ENV === 'development' && env.DEV_FIXED_OTP
      ? env.DEV_FIXED_OTP
      : generateNumericOtp(6);

  const requestId = `otp_${randomToken(8)}`;
  const expiresAt = new Date(Date.now() + 300 * 1000);

  await prisma.otpChallenge.create({
    data: {
      requestId,
      mobile: normalized,
      studentId: student?.id ?? null,
      purpose: 'LOGIN',
      otpHash: sha256(otp),
      expiresAt,
    },
  });

  if (student) {
    await getOtpProvider().sendOtp(normalized, otp);
  }

  return {
    requestId,
    maskedMobile: maskMobile(normalized),
    expiresInSeconds: 300,
    resendInSeconds: 30,
  };
}

export async function verifyOtp(requestId: string, otp: string, deviceId: string) {
  const challenge = await prisma.otpChallenge.findUnique({ where: { requestId } });
  if (!challenge || challenge.purpose !== 'LOGIN' || challenge.verifiedAt) {
    throw new AppError(400, 'INVALID_OTP');
  }
  if (challenge.expiresAt < new Date()) {
    throw new AppError(400, 'OTP_EXPIRED');
  }
  if (challenge.attempts >= challenge.maxAttempts) {
    throw new AppError(400, 'OTP_ATTEMPTS_EXCEEDED');
  }

  const isDevFixed =
    env.NODE_ENV === 'development' &&
    Boolean(env.DEV_FIXED_OTP) &&
    otp === env.DEV_FIXED_OTP &&
    challenge.studentId !== null;

  if (!isDevFixed && challenge.otpHash !== sha256(otp)) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError(400, 'INVALID_OTP');
  }

  if (!challenge.studentId) {
    throw new AppError(400, 'INVALID_OTP');
  }

  const student = await prisma.student.findUnique({
    where: { id: challenge.studentId },
    select: { id: true, name: true, isActive: true },
  });
  if (!student || !student.isActive) {
    throw new AppError(400, 'INVALID_OTP');
  }

  await prisma.otpChallenge.update({
    where: { id: challenge.id },
    data: { verifiedAt: new Date() },
  });

  const tokens = await createSessionTokens(student.id, deviceId);
  return {
    ...tokens,
    student: { id: student.id, name: student.name },
  };
}

export async function loginWithPassword(rollNo: string, password: string, deviceId: string) {
  const student = await prisma.student.findUnique({
    where: { rollNo: rollNo.trim() },
    select: {
      id: true,
      name: true,
      passwordHash: true,
      isActive: true,
      failedLoginAttempts: true,
      lockedUntil: true,
    },
  });

  if (!student || !student.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS');
  }

  if (student.lockedUntil && student.lockedUntil > new Date()) {
    throw new AppError(401, 'ACCOUNT_LOCKED');
  }

  const valid = await bcrypt.compare(password, student.passwordHash);
  if (!valid) {
    const nextAttempts = student.failedLoginAttempts + 1;
    await prisma.student.update({
      where: { id: student.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil: nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
      },
    });
    throw new AppError(401, 'INVALID_CREDENTIALS');
  }

  if (student.failedLoginAttempts > 0 || student.lockedUntil) {
    await prisma.student.update({
      where: { id: student.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  const tokens = await createSessionTokens(student.id, deviceId);
  return {
    ...tokens,
    student: { id: student.id, name: student.name },
  };
}

export async function forgotPassword(rollNo: string) {
  const student = await prisma.student.findUnique({
    where: { rollNo: rollNo.trim() },
    select: { id: true, mobile: true, isActive: true },
  });

  const otp =
    env.NODE_ENV === 'development' && env.DEV_FIXED_OTP
      ? env.DEV_FIXED_OTP
      : generateNumericOtp(6);

  const requestId = `otp_${randomToken(8)}`;
  const mobile = student?.mobile ?? '+910000000000';

  await prisma.otpChallenge.create({
    data: {
      requestId,
      mobile,
      studentId: student?.isActive ? student.id : null,
      purpose: 'PASSWORD_RESET',
      otpHash: sha256(otp),
      expiresAt: new Date(Date.now() + 300 * 1000),
    },
  });

  if (student?.isActive) {
    await getOtpProvider().sendOtp(student.mobile, otp);
  }

  return {
    requestId,
    maskedMobile: maskMobile(mobile),
    expiresInSeconds: 300,
    resendInSeconds: 30,
  };
}

export async function resetPassword(requestId: string, otp: string, newPassword: string) {
  const challenge = await prisma.otpChallenge.findUnique({ where: { requestId } });
  if (!challenge || challenge.purpose !== 'PASSWORD_RESET' || challenge.verifiedAt) {
    throw new AppError(400, 'INVALID_OTP');
  }
  if (challenge.expiresAt < new Date()) {
    throw new AppError(400, 'OTP_EXPIRED');
  }
  if (challenge.attempts >= challenge.maxAttempts) {
    throw new AppError(400, 'OTP_ATTEMPTS_EXCEEDED');
  }

  const isDevFixed =
    env.NODE_ENV === 'development' &&
    Boolean(env.DEV_FIXED_OTP) &&
    otp === env.DEV_FIXED_OTP &&
    challenge.studentId !== null;

  if (!isDevFixed && challenge.otpHash !== sha256(otp)) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError(400, 'INVALID_OTP');
  }

  if (!challenge.studentId) {
    throw new AppError(400, 'INVALID_OTP');
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const now = new Date();

  await prisma.$transaction([
    prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { verifiedAt: now },
    }),
    prisma.student.update({
      where: { id: challenge.studentId },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    }),
    prisma.studentSession.updateMany({
      where: { studentId: challenge.studentId, isRevoked: false },
      data: { isRevoked: true, revokedAt: now },
    }),
    prisma.studentRefreshToken.updateMany({
      where: { studentId: challenge.studentId, revokedAt: null },
      data: { revokedAt: now },
    }),
    prisma.deviceToken.deleteMany({
      where: { studentId: challenge.studentId },
    }),
  ]);
}

export async function refreshStudentTokens(refreshToken: string, deviceId: string) {
  const tokenHash = sha256(refreshToken);
  const existing = await prisma.studentRefreshToken.findUnique({
    where: { tokenHash },
    include: { session: true },
  });

  if (!existing || existing.expiresAt < new Date()) {
    throw new AppError(401, 'UNAUTHORIZED');
  }

  if (existing.session.isRevoked) {
    throw new AppError(401, 'SESSION_REVOKED');
  }

  if (env.ENFORCE_SINGLE_DEVICE && existing.session.deviceId !== deviceId) {
    throw new AppError(401, 'SESSION_REVOKED');
  }

  const now = new Date();
  if (existing.revokedAt) {
    // Allow 30s reuse grace window for the same device
    if (existing.graceUntil && existing.graceUntil > now && existing.session.deviceId === deviceId) {
      const nextRaw = `st_${randomToken(36)}`;
      const nextHash = sha256(nextRaw);
      await prisma.studentRefreshToken.create({
        data: {
          sessionId: existing.sessionId,
          studentId: existing.studentId,
          tokenHash: nextHash,
          expiresAt: new Date(now.getTime() + STUDENT_REFRESH_DAYS * 24 * 60 * 60 * 1000),
        },
      });
      return {
        accessToken: signStudentAccessToken(existing.studentId, existing.sessionId, deviceId),
        refreshToken: nextRaw,
      };
    }

    // Reuse outside grace window -> revoke session
    await prisma.$transaction([
      prisma.studentSession.update({
        where: { id: existing.sessionId },
        data: { isRevoked: true, revokedAt: now },
      }),
      prisma.studentRefreshToken.updateMany({
        where: { sessionId: existing.sessionId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);
    throw new AppError(401, 'SESSION_REVOKED');
  }

  const nextRaw = `st_${randomToken(36)}`;
  const nextHash = sha256(nextRaw);
  const expiresAt = new Date(now.getTime() + STUDENT_REFRESH_DAYS * 24 * 60 * 60 * 1000);

  await prisma.$transaction([
    prisma.studentRefreshToken.update({
      where: { id: existing.id },
      data: {
        revokedAt: now,
        graceUntil: new Date(now.getTime() + GRACE_WINDOW_MS),
        replacedByHash: nextHash,
      },
    }),
    prisma.studentRefreshToken.create({
      data: {
        sessionId: existing.sessionId,
        studentId: existing.studentId,
        tokenHash: nextHash,
        expiresAt,
      },
    }),
  ]);

  return {
    accessToken: signStudentAccessToken(existing.studentId, existing.sessionId, deviceId),
    refreshToken: nextRaw,
  };
}

export async function logoutStudent(studentId: string, sessionId: string, refreshToken: string) {
  const tokenHash = sha256(refreshToken);
  const now = new Date();
  await prisma.$transaction([
    prisma.studentRefreshToken.updateMany({
      where: { studentId, tokenHash, revokedAt: null },
      data: { revokedAt: now },
    }),
    prisma.studentSession.updateMany({
      where: { id: sessionId, studentId, isRevoked: false },
      data: { isRevoked: true, revokedAt: now },
    }),
    prisma.deviceToken.deleteMany({
      where: { studentId, sessionId },
    }),
  ]);
}
