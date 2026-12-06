import { AdminRole, EnquiryStage, PaymentMethod } from '@prisma/client';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { dispatchEmailAndWhatsapp } from '../providers/comms.provider.js';
import { sendPushToStudents } from '../providers/push.provider.js';
import { createZoomMeeting, deleteZoomMeeting, parseZoomUrl, updateZoomMeeting } from '../providers/zoom.provider.js';
import { encryptSecret, randomToken, sha256, signQrPayload } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { Lang } from '../utils/i18n.js';
import { nextReceiptNumber, nextRollNumber } from '../utils/sequences.js';
import {
  computeFeeStatus,
  formatIstDate,
  formatIstIso,
  formatIstMonth,
  istDayRange,
  istMonthRange,
} from '../utils/time.js';
import { computeFocusStreak, evaluateBadgesForStudent } from './badge.service.js';
import { generateReceiptPdfBuffer } from './pdf.service.js';

const ADMIN_ACCESS_TTL = '15m';
const ADMIN_REFRESH_DAYS = 7;

function signAdminAccessToken(admin: { id: string; role: AdminRole; email: string }): string {
  return jwt.sign(
    { sub: admin.id, role: admin.role, email: admin.email, typ: 'admin_access' },
    env.JWT_ADMIN_ACCESS_SECRET,
    { expiresIn: ADMIN_ACCESS_TTL },
  );
}

export async function adminLogin(email: string, password: string) {
  const admin = await prisma.adminUser.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!admin || !admin.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  const ok = await bcrypt.compare(password, admin.passwordHash);
  if (!ok) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const refreshRaw = `adm_${randomToken(36)}`;
  const now = new Date();
  await prisma.$transaction([
    prisma.adminUser.update({ where: { id: admin.id }, data: { lastLoginAt: now } }),
    prisma.adminRefreshToken.create({
      data: {
        adminId: admin.id,
        tokenHash: sha256(refreshRaw),
        expiresAt: new Date(now.getTime() + ADMIN_REFRESH_DAYS * 24 * 60 * 60 * 1000),
      },
    }),
  ]);

  return {
    accessToken: signAdminAccessToken(admin),
    refreshToken: refreshRaw,
    admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
  };
}

export async function adminRefresh(refreshToken: string) {
  const tokenHash = sha256(refreshToken);
  const existing = await prisma.adminRefreshToken.findUnique({
    where: { tokenHash },
    include: { admin: true },
  });
  if (!existing || existing.expiresAt < new Date() || !existing.admin.isActive) {
    throw new AppError(401, 'UNAUTHORIZED');
  }

  const now = new Date();
  if (existing.revokedAt) {
    if (existing.graceUntil && existing.graceUntil > now) {
      const nextRaw = `adm_${randomToken(36)}`;
      await prisma.adminRefreshToken.create({
        data: {
          adminId: existing.adminId,
          tokenHash: sha256(nextRaw),
          expiresAt: new Date(now.getTime() + ADMIN_REFRESH_DAYS * 24 * 60 * 60 * 1000),
        },
      });
      return { accessToken: signAdminAccessToken(existing.admin), refreshToken: nextRaw };
    }
    throw new AppError(401, 'UNAUTHORIZED');
  }

  const nextRaw = `adm_${randomToken(36)}`;
  const nextHash = sha256(nextRaw);
  await prisma.$transaction([
    prisma.adminRefreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: now, graceUntil: new Date(now.getTime() + 30_000), replacedByHash: nextHash },
    }),
    prisma.adminRefreshToken.create({
      data: {
        adminId: existing.adminId,
        tokenHash: nextHash,
        expiresAt: new Date(now.getTime() + ADMIN_REFRESH_DAYS * 24 * 60 * 60 * 1000),
      },
    }),
  ]);

  return { accessToken: signAdminAccessToken(existing.admin), refreshToken: nextRaw };
}

export async function adminLogout(adminId: string, refreshToken?: string) {
  if (refreshToken) {
    await prisma.adminRefreshToken.updateMany({
      where: { adminId, tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

export async function getAdminMe(adminId: string) {
  const admin = await prisma.adminUser.findUnique({
    where: { id: adminId },
    select: { id: true, name: true, email: true, role: true, lastLoginAt: true, createdAt: true },
  });
  if (!admin) throw new AppError(404, 'NOT_FOUND');
  return admin;
}

export async function updateAdminMe(adminId: string, name: string) {
  return prisma.adminUser.update({
    where: { id: adminId },
    data: { name },
    select: { id: true, name: true, email: true, role: true },
  });
}

export async function changeAdminPassword(adminId: string, currentPassword: string, newPassword: string) {
  const admin = await prisma.adminUser.findUnique({ where: { id: adminId } });
  if (!admin) throw new AppError(404, 'NOT_FOUND');
  const ok = await bcrypt.compare(currentPassword, admin.passwordHash);
  if (!ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction([
    prisma.adminUser.update({ where: { id: adminId }, data: { passwordHash } }),
    prisma.adminRefreshToken.updateMany({
      where: { adminId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
}

export async function listAdminUsers() {
  return prisma.adminUser.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'asc' },
  });
}

export async function createAdminUser(input: {
  name: string;
  email: string;
  password: string;
  role: AdminRole;
  isActive?: boolean;
}) {
  const email = input.email.toLowerCase().trim();
  const existing = await prisma.adminUser.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    throw new AppError(409, 'EMAIL_IN_USE', 'An admin account with this email already exists.');
  }
  const passwordHash = await bcrypt.hash(input.password, 10);
  return prisma.adminUser.create({
    data: {
      name: input.name,
      email,
      passwordHash,
      role: input.role,
      isActive: input.isActive ?? true,
    },
    select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
  });
}

export async function updateAdminUser(
  actingAdminId: string,
  targetAdminId: string,
  input: { name?: string; role?: AdminRole; isActive?: boolean; password?: string },
) {
  const target = await prisma.adminUser.findUnique({ where: { id: targetAdminId } });
  if (!target) throw new AppError(404, 'NOT_FOUND');
  if (actingAdminId === targetAdminId && input.isActive === false) {
    throw new AppError(422, 'VALIDATION_ERROR', 'You cannot deactivate your own account.');
  }
  if (actingAdminId === targetAdminId && input.role && input.role !== 'SUPER_ADMIN') {
    throw new AppError(422, 'VALIDATION_ERROR', 'You cannot change your own role.');
  }
  const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : undefined;
  const updated = await prisma.adminUser.update({
    where: { id: targetAdminId },
    data: {
      name: input.name,
      role: input.role,
      isActive: input.isActive,
      ...(passwordHash ? { passwordHash } : {}),
    },
    select: { id: true, name: true, email: true, role: true, isActive: true, lastLoginAt: true, updatedAt: true },
  });
  if (input.isActive === false || passwordHash) {
    await prisma.adminRefreshToken.updateMany({
      where: { adminId: targetAdminId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  return updated;
}

export async function getAdminDashboard() {
  const now = new Date();
  const todayStr = formatIstDate(now);
  const { start: todayStart, end: todayEnd } = istDayRange(todayStr);

  const [activeStudents, allInstallments, allReceipts, todaySessions, todayAttendance] = await Promise.all([
    prisma.student.count({ where: { isActive: true } }),
    prisma.feeInstallment.findMany({
      include: { student: { select: { id: true, name: true, rollNo: true, batch: { select: { name: true } } } } },
    }),
    prisma.feeReceipt.findMany(),
    prisma.classSession.findMany({
      where: { startTime: { gte: todayStart, lte: todayEnd } },
      include: { batch: { select: { name: true } } },
      orderBy: { startTime: 'asc' },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        session: { startTime: { gte: todayStart, lte: todayEnd }, type: 'CLASS', status: { not: 'CANCELLED' } },
      },
    }),
  ]);

  let totalFeePaise = 0;
  let collectedFeePaise = 0;
  let pendingDuesPaise = 0;
  let overdueCount = 0;
  const dueItems: Array<{
    installmentId: string;
    studentId: string;
    studentName: string;
    rollNo: string;
    batchName: string;
    title: string;
    amountPaise: number;
    dueDate: string;
    status: 'DUE_SOON' | 'OVERDUE';
  }> = [];

  for (const ins of allInstallments) {
    totalFeePaise += ins.amountPaise;
    const status = computeFeeStatus(ins.dueDate, ins.paidAt, now);
    if (status === 'PAID') {
      collectedFeePaise += ins.amountPaise;
    } else {
      pendingDuesPaise += ins.amountPaise;
      if (status === 'OVERDUE') overdueCount += 1;
      if (status === 'OVERDUE' || status === 'DUE_SOON') {
        dueItems.push({
          installmentId: ins.id,
          studentId: ins.student.id,
          studentName: ins.student.name,
          rollNo: ins.student.rollNo,
          batchName: ins.student.batch.name,
          title: ins.title,
          amountPaise: ins.amountPaise,
          dueDate: formatIstDate(ins.dueDate),
          status,
        });
      }
    }
  }

  const presentToday = todayAttendance.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
  const totalToday = todayAttendance.filter((a) => a.status !== 'EXCUSED').length;
  const todayAttendancePct = totalToday > 0 ? Math.round((presentToday / totalToday) * 100) : 100;

  // 6-month Fee Collection vs Pending Trends
  const trends: Array<{ month: string; collectedPaise: number; pendingPaise: number }> = [];
  const currentMonth = formatIstMonth(now);
  const [curYear, curMon] = currentMonth.split('-').map(Number);

  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(curYear!, curMon! - 1 - i, 1));
    const mStr = d.toISOString().slice(0, 7);
    const { start, end } = istMonthRange(mStr);
    const collectedPaise = allReceipts
      .filter((r) => r.paidAt >= start && r.paidAt <= end)
      .reduce((s, r) => s + r.amountPaise, 0);
    const pendingPaise = allInstallments
      .filter((ins) => !ins.paidAt && ins.dueDate >= start && ins.dueDate <= end)
      .reduce((s, ins) => s + ins.amountPaise, 0);
    trends.push({ month: mStr, collectedPaise, pendingPaise });
  }

  return {
    kpis: {
      activeStudents: {
        count: activeStudents,
        sparkline: [Math.max(0, activeStudents - 8), Math.max(0, activeStudents - 5), Math.max(0, activeStudents - 3), activeStudents],
      },
      feesCollected: {
        amountPaise: collectedFeePaise,
        targetPct: totalFeePaise > 0 ? Math.round((collectedFeePaise / totalFeePaise) * 100) : 100,
      },
      pendingDues: {
        amountPaise: pendingDuesPaise,
        overdueCount,
        sparkline: trends.slice(-4).map((t) => t.pendingPaise),
      },
      todayAttendance: {
        percentage: todayAttendancePct,
        presentCount: presentToday,
        totalCount: totalToday,
      },
    },
    feeTrends: trends,
    todayLiveBatches: todaySessions.map((s) => ({
      id: s.id,
      batchId: s.batchId,
      batchName: s.batch.name,
      type: s.type,
      subject: s.subject,
      topic: s.topic,
      room: s.room,
      faculty: s.faculty,
      startTime: formatIstIso(s.startTime),
      endTime: formatIstIso(s.endTime),
      status: s.status,
    })),
    upcomingDues: dueItems.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 20),
  };
}

export async function globalSearch(q: string) {
  const query = q.trim();
  if (!query) return { students: [], batches: [], receipts: [] };

  const [students, batches, receipts] = await Promise.all([
    prisma.student.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { rollNo: { contains: query, mode: 'insensitive' } },
          { mobile: { contains: query } },
        ],
      },
      include: { batch: { select: { name: true } } },
      take: 10,
    }),
    prisma.batch.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { course: { contains: query, mode: 'insensitive' } },
        ],
      },
      take: 5,
    }),
    prisma.feeReceipt.findMany({
      where: {
        OR: [
          { number: { contains: query, mode: 'insensitive' } },
          { paymentId: { contains: query, mode: 'insensitive' } },
        ],
      },
      include: { student: { select: { name: true, rollNo: true } } },
      take: 10,
    }),
  ]);

  return {
    students: students.map((s) => ({
      id: s.id,
      name: s.name,
      rollNo: s.rollNo,
      batchName: s.batch.name,
      mobile: s.mobile,
    })),
    batches: batches.map((b) => ({ id: b.id, name: b.name, course: b.course })),
    receipts: receipts.map((r) => ({
      id: r.id,
      number: r.number,
      amountPaise: r.amountPaise,
      studentName: r.student.name,
      rollNo: r.student.rollNo,
    })),
  };
}

export async function listStudents(params: { batchId?: string; q?: string; page?: number; limit?: number }) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 25));
  const where = {
    ...(params.batchId ? { batchId: params.batchId } : {}),
    ...(params.q
      ? {
        OR: [
          { name: { contains: params.q, mode: 'insensitive' as const } },
          { rollNo: { contains: params.q, mode: 'insensitive' as const } },
          { mobile: { contains: params.q } },
        ],
      }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      include: { batch: { select: { id: true, name: true, course: true } } },
      orderBy: { rollNo: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    total,
    page,
    limit,
    items: items.map((s) => ({
      id: s.id,
      name: s.name,
      rollNo: s.rollNo,
      batchId: s.batchId,
      batchName: s.batch.name,
      mobile: s.mobile,
      email: s.email,
      guardianName: s.guardianName,
      isActive: s.isActive,
      joinedAt: formatIstDate(s.joinedAt),
    })),
  };
}

export async function createStudent(input: {
  name: string;
  batchId: string;
  mobile: string;
  email?: string | null;
  guardianName: string;
  password?: string;
  language?: 'en' | 'hi';
  idCardValidTill?: string;
}) {
  const batch = await prisma.batch.findUnique({ where: { id: input.batchId } });
  if (!batch) throw new AppError(404, 'NOT_FOUND', 'Batch not found.');

  const passwordHash = await bcrypt.hash(input.password ?? 'Student@123', 10);
  const validTill = input.idCardValidTill
    ? new Date(`${input.idCardValidTill}T23:59:59+05:30`)
    : new Date(`${batch.academicYear}-05-31T23:59:59+05:30`);

  const student = await prisma.$transaction(async (tx) => {
    const rollNo = await nextRollNumber(tx, batch.academicYear);
    return tx.student.create({
      data: {
        name: input.name,
        rollNo,
        batchId: batch.id,
        mobile: input.mobile,
        email: input.email ?? null,
        passwordHash,
        guardianName: input.guardianName,
        language: input.language ?? 'en',
        idCardValidTill: validTill,
      },
      include: { batch: true },
    });
  });

  return {
    id: student.id,
    name: student.name,
    rollNo: student.rollNo,
    batchId: student.batchId,
    batchName: student.batch.name,
    mobile: student.mobile,
    email: student.email,
    guardianName: student.guardianName,
    isActive: student.isActive,
  };
}

export async function updateStudent(studentId: string, input: Record<string, unknown>) {
  const data = { ...input } as Record<string, unknown>;
  if (typeof data.idCardValidTill === 'string') {
    data.idCardValidTill = new Date(`${data.idCardValidTill}T23:59:59+05:30`);
  }
  const student = await prisma.student.update({
    where: { id: studentId },
    data,
    include: { batch: true },
  });
  return {
    id: student.id,
    name: student.name,
    rollNo: student.rollNo,
    batchId: student.batchId,
    batchName: student.batch.name,
    mobile: student.mobile,
    email: student.email,
    guardianName: student.guardianName,
    isActive: student.isActive,
  };
}

export async function getStudent360(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      batch: true,
      installments: { orderBy: { dueDate: 'asc' } },
      receipts: { include: { installment: { select: { title: true } } }, orderBy: { paidAt: 'desc' } },
      attendance: { include: { session: true }, orderBy: { markedAt: 'desc' }, take: 30 },
      examResults: { include: { exam: true, sections: true }, orderBy: { exam: { date: 'desc' } } },
      badges: { include: { badge: true } },
    },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const now = new Date();
  const streak = await computeFocusStreak(studentId);
  const validTill = formatIstDate(student.idCardValidTill);

  return {
    profile: {
      id: student.id,
      name: student.name,
      rollNo: student.rollNo,
      batchId: student.batchId,
      batchName: student.batch.name,
      course: student.batch.course,
      mobile: student.mobile,
      email: student.email,
      guardianName: student.guardianName,
      avatarUrl: student.avatarUrl,
      language: student.language,
      isActive: student.isActive,
      idCard: {
        qrPayload: signQrPayload({ studentId: student.id, rollNo: student.rollNo, validTill }),
        validTill,
      },
    },
    streak,
    installments: student.installments.map((ins) => ({
      id: ins.id,
      title: ins.title,
      amountPaise: ins.amountPaise,
      dueDate: formatIstDate(ins.dueDate),
      status: computeFeeStatus(ins.dueDate, ins.paidAt, now),
    })),
    receipts: student.receipts.map((r) => ({
      id: r.id,
      number: r.number,
      installmentTitle: r.installment.title,
      amountPaise: r.amountPaise,
      paidAt: formatIstIso(r.paidAt),
      method: r.method,
      paymentId: r.paymentId,
    })),
    recentAttendance: student.attendance.map((a) => ({
      id: a.id,
      date: formatIstDate(a.session.startTime),
      subject: a.session.subject,
      status: a.status,
    })),
    examResults: student.examResults.map((r) => ({
      examId: r.examId,
      title: r.exam.title,
      date: formatIstDate(r.exam.date),
      score: r.score,
      maxScore: r.maxScore,
      percentage: r.percentage,
      batchRank: r.batchRank,
      batchSize: r.batchSize,
      sections: r.sections,
    })),
    badges: student.badges.map((b) => ({
      id: b.badge.id,
      title: b.badge.title,
      icon: b.badge.icon,
      unlockedAt: formatIstIso(b.unlockedAt),
    })),
  };
}

export async function resetStudentPasswordAdmin(studentId: string, newPassword: string) {
  const passwordHash = await bcrypt.hash(newPassword, 10);
  const now = new Date();
  await prisma.$transaction([
    prisma.student.update({
      where: { id: studentId },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    }),
    prisma.studentSession.updateMany({
      where: { studentId, isRevoked: false },
      data: { isRevoked: true, revokedAt: now },
    }),
    prisma.studentRefreshToken.updateMany({
      where: { studentId, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);
}

export async function listEnquiries(stage?: EnquiryStage) {
  return prisma.enquiry.findMany({
    where: stage ? { stage } : undefined,
    include: { batch: { select: { id: true, name: true } } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createEnquiry(input: {
  studentName: string;
  mobile: string;
  email?: string | null;
  guardianName: string;
  courseInterest: string;
  batchId?: string | null;
  stage?: EnquiryStage;
  notes?: string | null;
}) {
  return prisma.enquiry.create({ data: input });
}

export async function updateEnquiry(id: string, input: Record<string, unknown>) {
  return prisma.enquiry.update({ where: { id }, data: input });
}

export async function convertEnquiry(
  enquiryId: string,
  input: {
    batchId: string;
    totalFeePaise: number;
    installmentCount: number;
    firstDueDate?: string;
    interval: 'MONTHLY' | 'QUARTERLY';
    customDueDates?: string[];
    password?: string;
  },
) {
  const enquiry = await prisma.enquiry.findUnique({ where: { id: enquiryId } });
  if (!enquiry) throw new AppError(404, 'NOT_FOUND');
  if (enquiry.stage === 'CONVERTED' && enquiry.convertedStudentId) {
    throw new AppError(409, 'ALREADY_CONVERTED', 'Enquiry is already converted.');
  }

  const batch = await prisma.batch.findUnique({ where: { id: input.batchId } });
  if (!batch) throw new AppError(404, 'NOT_FOUND', 'Batch not found.');

  const baseDateStr = input.firstDueDate ?? formatIstDate(new Date());
  const dueDates: string[] = [];
  if (input.customDueDates && input.customDueDates.length === input.installmentCount) {
    dueDates.push(...input.customDueDates);
  } else {
    const start = new Date(`${baseDateStr}T00:00:00.000Z`);
    const stepMonths = input.interval === 'QUARTERLY' ? 3 : 1;
    for (let i = 0; i < input.installmentCount; i += 1) {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i * stepMonths, start.getUTCDate()));
      dueDates.push(d.toISOString().slice(0, 10));
    }
  }

  const baseAmount = Math.floor(input.totalFeePaise / input.installmentCount);
  const remainder = input.totalFeePaise - baseAmount * input.installmentCount;
  const passwordHash = await bcrypt.hash(input.password ?? 'Student@123', 10);

  return prisma.$transaction(async (tx) => {
    const rollNo = await nextRollNumber(tx, batch.academicYear);
    const student = await tx.student.create({
      data: {
        name: enquiry.studentName,
        rollNo,
        batchId: batch.id,
        mobile: enquiry.mobile,
        email: enquiry.email ?? null,
        passwordHash,
        guardianName: enquiry.guardianName,
        idCardValidTill: new Date(`${batch.academicYear}-05-31T23:59:59+05:30`),
      },
    });

    for (let i = 0; i < input.installmentCount; i += 1) {
      const isLast = i === input.installmentCount - 1;
      await tx.feeInstallment.create({
        data: {
          studentId: student.id,
          title: `Installment ${i + 1}`,
          amountPaise: isLast ? baseAmount + remainder : baseAmount,
          dueDate: new Date(`${dueDates[i]}T12:00:00+05:30`),
        },
      });
    }

    await tx.enquiry.update({
      where: { id: enquiry.id },
      data: { stage: 'CONVERTED', convertedStudentId: student.id, batchId: batch.id },
    });

    return { student, installmentCount: input.installmentCount };
  });
}

export async function listBatches() {
  return prisma.batch.findMany({
    include: { _count: { select: { students: true, sessions: true, exams: true } } },
    orderBy: { academicYear: 'desc' },
  });
}

export async function createBatch(input: { name: string; course: string; academicYear: number; isActive?: boolean }) {
  return prisma.batch.create({ data: input });
}

export async function updateBatch(id: string, input: Record<string, unknown>) {
  return prisma.batch.update({ where: { id }, data: input });
}

export async function listSessions(params: { batchId?: string; from?: string; to?: string }) {
  return prisma.classSession.findMany({
    where: {
      ...(params.batchId ? { batchId: params.batchId } : {}),
      ...(params.from || params.to
        ? {
          startTime: {
            ...(params.from ? { gte: istDayRange(params.from).start } : {}),
            ...(params.to ? { lte: istDayRange(params.to).end } : {}),
          },
        }
        : {}),
    },
    include: { batch: { select: { name: true } } },
    orderBy: { startTime: 'asc' },
  });
}

export async function createSession(input: {
  batchId: string;
  type: 'CLASS' | 'STUDY_SPRINT' | 'TEST';
  subject: string;
  topic: string;
  room?: string | null;
  faculty?: string | null;
  startTime: string;
  endTime: string;
  status?: 'SCHEDULED' | 'CANCELLED' | 'RESCHEDULED';
  meetingUrl?: string | null;
  meetingProvider?: 'ZOOM' | 'MEET' | 'YOUTUBE_LIVE' | 'CUSTOM' | null;
  autoCreateZoom?: boolean;
}) {
  const { autoCreateZoom, ...rest } = input;
  const startTime = new Date(input.startTime);
  const endTime = new Date(input.endTime);
  let meetingUrl = rest.meetingUrl ?? null;
  let meetingProvider = rest.meetingProvider ?? null;
  let meetingNumber: string | null = null;
  let meetingPasscode: string | null = null;
  let zoomMeetingUuid: string | null = null;
  let externalMeetingId: string | null = null;

  if (rest.status !== 'CANCELLED') {
    if (!meetingUrl && autoCreateZoom) {
      const zoom = await createZoomMeeting({
        topic: `${input.subject}: ${input.topic}`,
        startTime,
        endTime,
      });
      if (zoom) {
        meetingUrl = zoom.meetingUrl;
        meetingProvider = 'ZOOM';
        meetingNumber = zoom.meetingNumber;
        meetingPasscode = zoom.passcode ? encryptSecret(zoom.passcode) : null;
        zoomMeetingUuid = zoom.uuid;
        externalMeetingId = zoom.externalMeetingId;
      }
    } else if (meetingUrl) {
      const parsed = parseZoomUrl(meetingUrl);
      if (parsed) {
        meetingProvider = meetingProvider ?? 'ZOOM';
        meetingNumber = parsed.meetingNumber;
        meetingPasscode = parsed.passcode ? encryptSecret(parsed.passcode) : null;
        externalMeetingId = parsed.meetingNumber;
      }
    }
  } else {
    meetingUrl = null;
    meetingProvider = null;
  }

  return prisma.classSession.create({
    data: {
      ...rest,
      startTime,
      endTime,
      meetingUrl,
      meetingProvider,
      meetingNumber,
      meetingPasscode,
      zoomMeetingUuid,
      externalMeetingId,
    },
  });
}

export async function updateSession(id: string, input: Record<string, unknown>) {
  const { autoCreateZoom, ...data } = input;
  if (typeof data.startTime === 'string') data.startTime = new Date(data.startTime);
  if (typeof data.endTime === 'string') data.endTime = new Date(data.endTime);

  const existing = await prisma.classSession.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'NOT_FOUND');

  const isCancellingOrOffline =
    data.status === 'CANCELLED' || data.meetingProvider === null || data.meetingUrl === null;

  if (isCancellingOrOffline) {
    if (existing.meetingNumber) {
      await deleteZoomMeeting(existing.meetingNumber);
    }
    data.meetingUrl = null;
    data.meetingProvider = null;
    data.meetingNumber = null;
    data.meetingPasscode = null;
    data.zoomMeetingUuid = null;
    data.externalMeetingId = null;
  } else if (autoCreateZoom === true && !data.meetingUrl && !existing.meetingNumber) {
    const startTime = (data.startTime as Date | undefined) ?? existing.startTime;
    const endTime = (data.endTime as Date | undefined) ?? existing.endTime;
    const subject = (data.subject as string | undefined) ?? existing.subject;
    const topic = (data.topic as string | undefined) ?? existing.topic;
    const zoom = await createZoomMeeting({
      topic: `${subject}: ${topic}`,
      startTime,
      endTime,
    });
    if (zoom) {
      data.meetingUrl = zoom.meetingUrl;
      data.meetingProvider = 'ZOOM';
      data.meetingNumber = zoom.meetingNumber;
      data.meetingPasscode = zoom.passcode ? encryptSecret(zoom.passcode) : null;
      data.zoomMeetingUuid = zoom.uuid;
      data.externalMeetingId = zoom.externalMeetingId;
    }
  } else if (typeof data.meetingUrl === 'string') {
    const parsed = parseZoomUrl(data.meetingUrl);
    if (parsed) {
      data.meetingProvider = data.meetingProvider ?? 'ZOOM';
      data.meetingNumber = parsed.meetingNumber;
      data.meetingPasscode = parsed.passcode ? encryptSecret(parsed.passcode) : null;
      data.externalMeetingId = parsed.meetingNumber;
    }
  } else if (existing.meetingNumber && (data.startTime || data.endTime || data.subject || data.topic)) {
    const startTime = (data.startTime as Date | undefined) ?? existing.startTime;
    const endTime = (data.endTime as Date | undefined) ?? existing.endTime;
    const subject = (data.subject as string | undefined) ?? existing.subject;
    const topic = (data.topic as string | undefined) ?? existing.topic;
    await updateZoomMeeting(existing.meetingNumber, {
      topic: `${subject}: ${topic}`,
      startTime,
      endTime,
    }).catch(() => { });
  }

  return prisma.classSession.update({ where: { id }, data });
}

export async function deleteSession(id: string) {
  await prisma.classSession.delete({ where: { id } });
}

export async function getAttendanceAdmin(params: { batchId?: string; date?: string; sessionId?: string }) {
  return prisma.attendanceRecord.findMany({
    where: {
      ...(params.sessionId ? { sessionId: params.sessionId } : {}),
      ...(params.batchId || params.date
        ? {
          session: {
            ...(params.batchId ? { batchId: params.batchId } : {}),
            ...(params.date
              ? { startTime: { gte: istDayRange(params.date).start, lte: istDayRange(params.date).end } }
              : {}),
          },
        }
        : {}),
    },
    include: {
      student: { select: { id: true, name: true, rollNo: true } },
      session: { select: { id: true, subject: true, topic: true, startTime: true } },
    },
  });
}

export async function bulkUpsertAttendance(
  adminId: string,
  input: {
    sessionId: string;
    records: Array<{ studentId: string; status: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED' }>;
    notifyAbsent: boolean;
  },
) {
  const session = await prisma.classSession.findUnique({ where: { id: input.sessionId } });
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Session not found.');

  await prisma.$transaction(
    input.records.map((r) =>
      prisma.attendanceRecord.upsert({
        where: { sessionId_studentId: { sessionId: input.sessionId, studentId: r.studentId } },
        create: {
          sessionId: input.sessionId,
          studentId: r.studentId,
          status: r.status,
          markedById: adminId,
        },
        update: {
          status: r.status,
          markedById: adminId,
          markedAt: new Date(),
        },
      }),
    ),
  );

  if (input.notifyAbsent) {
    const absentIds = input.records.filter((r) => r.status === 'ABSENT').map((r) => r.studentId);
    if (absentIds.length > 0) {
      await sendPushToStudents(absentIds, (lang) => ({
        title: lang === 'hi' ? 'अनुपस्थिति सूचना' : 'Attendance Alert',
        body:
          lang === 'hi'
            ? `आपको आज के ${session.subject} सत्र में अनुपस्थित चिह्नित किया गया है।`
            : `You were marked absent for today's ${session.subject} session.`,
        route: '/notices',
      }));
      const absentStudents = await prisma.student.findMany({
        where: { id: { in: absentIds } },
        select: { email: true, mobile: true, name: true },
      });
      await dispatchEmailAndWhatsapp({
        students: absentStudents,
        subject: `Attendance Alert: ${session.subject}`,
        bodyText: `You were marked absent for today's ${session.subject} (${session.topic}) session.`,
      });
    }
  }

  return { updated: input.records.length };
}

export async function listExams(batchId?: string) {
  return prisma.exam.findMany({
    where: batchId ? { batchId } : undefined,
    include: { batch: { select: { name: true } }, _count: { select: { results: true } } },
    orderBy: { date: 'desc' },
  });
}

export async function createExam(input: {
  batchId: string;
  title: string;
  subject: string;
  date: string;
  maxScore: number;
  isPublished?: boolean;
}) {
  return prisma.exam.create({
    data: {
      batchId: input.batchId,
      title: input.title,
      subject: input.subject,
      date: new Date(`${input.date}T10:00:00+05:30`),
      maxScore: input.maxScore,
      isPublished: input.isPublished ?? false,
      publishedAt: input.isPublished ? new Date() : null,
    },
  });
}

export async function updateExam(id: string, input: Record<string, unknown>) {
  const data = { ...input };
  if (typeof data.date === 'string') data.date = new Date(`${data.date}T10:00:00+05:30`);
  if (data.isPublished === true) data.publishedAt = new Date();
  return prisma.exam.update({ where: { id }, data });
}

export async function upsertExamScores(
  examId: string,
  input: {
    publish: boolean;
    scores: Array<{
      studentId: string;
      score: number;
      sections?: Array<{
        subject: string;
        score: number;
        maxScore: number;
        correct: number;
        incorrect: number;
        unattempted: number;
      }>;
    }>;
  },
) {
  const exam = await prisma.exam.findUnique({ where: { id: examId } });
  if (!exam) throw new AppError(404, 'NOT_FOUND');

  const batchSize = input.scores.length;
  const sorted = [...input.scores].sort((a, b) => b.score - a.score);
  const rankMap = new Map<string, number>();
  sorted.forEach((s, idx) => rankMap.set(s.studentId, idx + 1));

  await prisma.$transaction(async (tx) => {
    for (const s of input.scores) {
      const pct = Math.max(0, Math.min(100, Number(((s.score / exam.maxScore) * 100).toFixed(1))));
      const result = await tx.examResult.upsert({
        where: { examId_studentId: { examId, studentId: s.studentId } },
        create: {
          examId,
          studentId: s.studentId,
          score: s.score,
          maxScore: exam.maxScore,
          percentage: pct,
          batchRank: rankMap.get(s.studentId) ?? null,
          batchSize,
        },
        update: {
          score: s.score,
          maxScore: exam.maxScore,
          percentage: pct,
          batchRank: rankMap.get(s.studentId) ?? null,
          batchSize,
        },
      });

      if (s.sections && s.sections.length > 0) {
        await tx.examSectionResult.deleteMany({ where: { examResultId: result.id } });
        await tx.examSectionResult.createMany({
          data: s.sections.map((sec) => ({
            examResultId: result.id,
            subject: sec.subject,
            score: sec.score,
            maxScore: sec.maxScore,
            correct: sec.correct,
            incorrect: sec.incorrect,
            unattempted: sec.unattempted,
          })),
        });
      }
    }

    if (input.publish) {
      await tx.exam.update({
        where: { id: examId },
        data: { isPublished: true, publishedAt: new Date() },
      });
    }
  });

  if (input.publish) {
    await Promise.all(input.scores.map((s) => evaluateBadgesForStudent(s.studentId)));
  }

  return { examId, processed: input.scores.length, published: input.publish };
}

export async function listBadges() {
  return prisma.badgeDefinition.findMany({
    include: { _count: { select: { unlocks: true } } },
    orderBy: { createdAt: 'asc' },
  });
}

export async function createBadge(input: {
  code: string;
  title: string;
  description: string;
  icon: 'sun' | 'flame' | 'trophy' | 'rocket' | 'medal';
  ruleType?: string;
  threshold?: number;
}) {
  return prisma.badgeDefinition.create({
    data: {
      code: input.code,
      title: input.title,
      description: input.description,
      icon: input.icon,
      ruleType: input.ruleType ?? 'MANUAL',
      threshold: input.threshold ?? 0,
    },
  });
}

export async function awardBadge(adminId: string, studentId: string, badgeId: string) {
  return prisma.studentBadge.upsert({
    where: { studentId_badgeId: { studentId, badgeId } },
    create: { studentId, badgeId, awardedById: adminId },
    update: {},
  });
}

export async function listAdminInstallments(params: { studentId?: string; status?: string }) {
  const rows = await prisma.feeInstallment.findMany({
    where: params.studentId ? { studentId: params.studentId } : undefined,
    include: {
      student: { select: { id: true, name: true, rollNo: true, batch: { select: { name: true } } } },
      receipt: true,
    },
    orderBy: { dueDate: 'asc' },
  });
  const now = new Date();
  return rows
    .map((ins) => ({
      id: ins.id,
      studentId: ins.studentId,
      studentName: ins.student.name,
      rollNo: ins.student.rollNo,
      batchName: ins.student.batch.name,
      title: ins.title,
      amountPaise: ins.amountPaise,
      dueDate: formatIstDate(ins.dueDate),
      status: computeFeeStatus(ins.dueDate, ins.paidAt, now),
      receiptId: ins.receipt?.id ?? null,
      receiptNumber: ins.receipt?.number ?? null,
    }))
    .filter((r) => (!params.status ? true : r.status === params.status));
}

export async function createInstallmentAdmin(input: {
  studentId: string;
  title: string;
  amountPaise: number;
  dueDate: string;
}) {
  return prisma.feeInstallment.create({
    data: {
      studentId: input.studentId,
      title: input.title,
      amountPaise: input.amountPaise,
      dueDate: new Date(`${input.dueDate}T12:00:00+05:30`),
    },
  });
}

export async function collectFeeOffline(input: {
  installmentId: string;
  method: PaymentMethod;
  paymentId?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const ins = await tx.feeInstallment.findUnique({ where: { id: input.installmentId } });
    if (!ins) throw new AppError(404, 'NOT_FOUND');
    if (ins.paidAt) throw new AppError(409, 'ALREADY_PAID');

    const paidAt = new Date();
    const number = await nextReceiptNumber(tx);
    await tx.feeInstallment.update({ where: { id: ins.id }, data: { paidAt } });

    const receipt = await tx.feeReceipt.create({
      data: {
        number,
        installmentId: ins.id,
        studentId: ins.studentId,
        amountPaise: ins.amountPaise,
        paidAt,
        method: input.method,
        paymentId: input.paymentId ?? `OFFLINE_${number}`,
      },
    });
    return receipt;
  });
}

export async function getAdminReceiptPdf(receiptId: string, lang: Lang) {
  const receipt = await prisma.feeReceipt.findUnique({
    where: { id: receiptId },
    include: { student: { include: { batch: true } }, installment: true },
  });
  if (!receipt) throw new AppError(404, 'NOT_FOUND');

  const pdf = await generateReceiptPdfBuffer(
    {
      number: receipt.number,
      paidAt: receipt.paidAt,
      studentName: receipt.student.name,
      rollNo: receipt.student.rollNo,
      batchName: receipt.student.batch.name,
      installmentTitle: receipt.installment.title,
      amountPaise: receipt.amountPaise,
      method: receipt.method,
      paymentId: receipt.paymentId,
    },
    lang,
  );
  return { number: receipt.number, pdf };
}

export async function remindFeeDues(input: { installmentIds?: string[]; studentIds?: string[] }) {
  const now = new Date();
  const unpaid = await prisma.feeInstallment.findMany({
    where: {
      paidAt: null,
      ...(input.installmentIds?.length ? { id: { in: input.installmentIds } } : {}),
      ...(input.studentIds?.length ? { studentId: { in: input.studentIds } } : {}),
    },
  });

  const targetIds = Array.from(
    new Set(
      unpaid
        .filter((ins) => {
          const st = computeFeeStatus(ins.dueDate, ins.paidAt, now);
          return st === 'DUE_SOON' || st === 'OVERDUE';
        })
        .map((ins) => ins.studentId),
    ),
  );

  await sendPushToStudents(targetIds, (lang) => ({
    title: lang === 'hi' ? 'शुल्क भुगतान अनुस्मारक' : 'Fee Payment Reminder',
    body:
      lang === 'hi'
        ? 'आपकी आगामी शुल्क किस्त देय है। कृपया समय पर भुगतान करें।'
        : 'You have an upcoming or overdue fee installment. Please complete payment.',
    route: '/fees',
  }));

  if (targetIds.length > 0) {
    const students = await prisma.student.findMany({
      where: { id: { in: targetIds } },
      select: { email: true, mobile: true, name: true },
    });
    await dispatchEmailAndWhatsapp({
      students,
      subject: 'Fee Payment Reminder',
      bodyText: 'You have an upcoming or overdue fee installment. Please complete payment in the EduPulse app.',
    });
  }

  return { notifiedStudents: targetIds.length };
}

export async function listNoticesAdmin() {
  return prisma.notice.findMany({
    include: { batch: { select: { name: true } }, _count: { select: { reads: true } } },
    orderBy: { publishedAt: 'desc' },
  });
}

export async function createNoticeAdmin(
  adminId: string,
  input: {
    title: string;
    body: string;
    category: string;
    priority?: 'NORMAL' | 'URGENT';
    batchId?: string | null;
    sendPush?: boolean;
  },
) {
  const notice = await prisma.notice.create({
    data: {
      title: input.title,
      body: input.body,
      category: input.category,
      priority: input.priority ?? 'NORMAL',
      batchId: input.batchId ?? null,
      createdById: adminId,
    },
  });

  if (input.sendPush !== false) {
    void (async () => {
      try {
        const students = await prisma.student.findMany({
          where: { isActive: true, ...(input.batchId ? { batchId: input.batchId } : {}) },
          select: { id: true, email: true, mobile: true, name: true },
        });
        await sendPushToStudents(
          students.map((s) => s.id),
          () => ({
            title: notice.title,
            body: notice.body.slice(0, 140),
            route: '/notices',
          }),
        );
        await dispatchEmailAndWhatsapp({
          students,
          subject: `[${notice.priority}] ${notice.title}`,
          bodyText: notice.body,
        });
      } catch (err) {
        console.error('Notice notification dispatch failed:', err);
      }
    })();
  }

  return notice;
}

export async function updateNoticeAdmin(id: string, input: Record<string, unknown>) {
  return prisma.notice.update({ where: { id }, data: input });
}

export async function deleteNoticeAdmin(id: string) {
  await prisma.notice.delete({ where: { id } });
}
