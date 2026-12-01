import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { getOtpProvider } from '../providers/otp.provider.js';
import { generateNumericOtp, maskMobile, randomToken, sha256 } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { getStudentProfile } from './student.service.js';

export async function requestMobileChangeOtp(
  studentId: string,
  input: { newMobile: string; currentPassword?: string },
) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { id: true, mobile: true, passwordHash: true, isActive: true },
  });
  if (!student || !student.isActive) throw new AppError(404, 'NOT_FOUND');

  if (student.passwordHash) {
    if (!input.currentPassword) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is required.');
    }
    const ok = await bcrypt.compare(input.currentPassword, student.passwordHash);
    if (!ok) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
    }
  }

  if (input.newMobile === student.mobile) {
    throw new AppError(400, 'SAME_MOBILE');
  }

  const clash = await prisma.student.findFirst({
    where: { mobile: input.newMobile, id: { not: studentId } },
    select: { id: true },
  });
  if (clash) {
    throw new AppError(409, 'MOBILE_ALREADY_IN_USE');
  }

  const otp =
    env.NODE_ENV === 'development' && env.DEV_FIXED_OTP
      ? env.DEV_FIXED_OTP
      : generateNumericOtp(6);

  const requestId = `otp_${randomToken(8)}`;
  await prisma.otpChallenge.create({
    data: {
      requestId,
      mobile: input.newMobile,
      pendingMobile: input.newMobile,
      studentId,
      purpose: 'MOBILE_CHANGE',
      otpHash: sha256(otp),
      expiresAt: new Date(Date.now() + 300 * 1000),
    },
  });

  await getOtpProvider().sendOtp(input.newMobile, otp);

  return {
    requestId,
    maskedMobile: maskMobile(input.newMobile),
    expiresInSeconds: 300,
    resendInSeconds: 30,
  };
}

export async function verifyMobileChangeOtp(
  studentId: string,
  input: { requestId: string; otp: string },
) {
  const challenge = await prisma.otpChallenge.findUnique({
    where: { requestId: input.requestId },
  });

  if (
    !challenge ||
    challenge.studentId !== studentId ||
    challenge.purpose !== 'MOBILE_CHANGE' ||
    challenge.verifiedAt ||
    !challenge.pendingMobile
  ) {
    throw new AppError(400, 'INVALID_OTP');
  }

  if (challenge.expiresAt < new Date()) {
    throw new AppError(410, 'OTP_EXPIRED');
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    throw new AppError(429, 'OTP_MAX_ATTEMPTS');
  }

  const isDevFixed =
    env.NODE_ENV === 'development' &&
    Boolean(env.DEV_FIXED_OTP) &&
    input.otp === env.DEV_FIXED_OTP;

  if (!isDevFixed && challenge.otpHash !== sha256(input.otp)) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError(400, 'INVALID_OTP');
  }

  const nextMobile = challenge.pendingMobile;
  await prisma.$transaction(async (tx) => {
    const clash = await tx.student.findFirst({
      where: { mobile: nextMobile, id: { not: studentId } },
      select: { id: true },
    });
    if (clash) {
      throw new AppError(409, 'MOBILE_ALREADY_IN_USE');
    }

    await tx.student.update({
      where: { id: studentId },
      data: { mobile: nextMobile },
    });

    await tx.otpChallenge.update({
      where: { id: challenge.id },
      data: { verifiedAt: new Date() },
    });
  });

  return getStudentProfile(studentId);
}
