import { PaymentMethod } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { createRazorpayClient, getRazorpayConfig } from '../providers/razorpay.provider.js';
import { storageProvider } from '../providers/storage.provider.js';
import { signQrPayload, verifyRazorpaySignature, verifyWebhookSignature } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { nextReceiptNumber } from '../utils/sequences.js';
import {
  addDaysIst,
  computeFeeStatus,
  enumerateDates,
  formatIstDate,
  formatIstIso,
  formatIstMonth,
  istDayRange,
  istMonthRange,
} from '../utils/time.js';
import { computeFocusStreak, evaluateBadgesForStudent } from './badge.service.js';
import { generateReceiptPdfBuffer } from './pdf.service.js';
import { Lang } from '../utils/i18n.js';

async function getWeeklyGoalMinutes(): Promise<number> {
  const settings = await prisma.systemSettings.findUnique({
    where: { id: 'default' },
    select: { weeklyFocusGoalMinutes: true },
  });
  return settings?.weeklyFocusGoalMinutes ?? env.WEEKLY_FOCUS_GOAL_MINUTES;
}

export async function getStudentProfile(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: { batch: true },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const validTill = formatIstDate(student.idCardValidTill);
  return {
    id: student.id,
    name: student.name,
    rollNo: student.rollNo,
    batch: student.batch.name,
    course: student.batch.course,
    mobile: student.mobile,
    email: student.email,
    avatarUrl: student.avatarUrl,
    guardianName: student.guardianName,
    language: student.language === 'hi' ? 'hi' : 'en',
    editableFields: ['email', 'avatar', 'language'],
    idCard: {
      qrPayload: signQrPayload({ studentId: student.id, rollNo: student.rollNo, validTill }),
      validTill,
    },
  };
}

export async function updateStudentProfile(
  studentId: string,
  input: Record<string, unknown>,
) {
  const allowed = new Set(['email', 'language']);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) {
      throw new AppError(422, 'FIELD_NOT_EDITABLE');
    }
  }

  const updateData: { email?: string | null; language?: string } = {};

  if ('email' in input) {
    if (input.email === null || input.email === '') {
      updateData.email = null;
    } else if (typeof input.email === 'string') {
      const trimmed = input.email.trim().toLowerCase();
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
      if (!emailOk) throw new AppError(422, 'INVALID_EMAIL');

      const clash = await prisma.student.findFirst({
        where: { email: trimmed, id: { not: studentId } },
        select: { id: true },
      });
      if (clash) throw new AppError(422, 'EMAIL_IN_USE');
      updateData.email = trimmed;
    } else {
      throw new AppError(422, 'INVALID_EMAIL');
    }
  }

  if ('language' in input) {
    if (input.language !== 'en' && input.language !== 'hi') {
      throw new AppError(422, 'VALIDATION_ERROR', 'Language must be en or hi');
    }
    updateData.language = input.language;
  }

  await prisma.student.update({
    where: { id: studentId },
    data: updateData,
  });

  return getStudentProfile(studentId);
}

function detectImageType(buf: Buffer): { mime: string; ext: 'jpg' | 'png' | 'webp' } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export async function uploadStudentAvatar(studentId: string, file: Express.Multer.File) {
  const detected = detectImageType(file.buffer);
  if (!detected) {
    throw new AppError(422, 'UNSUPPORTED_IMAGE');
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { avatarUrl: true },
  });

  const uploaded = await storageProvider.upload(
    `avatars/${studentId}.${detected.ext}`,
    file.buffer,
    detected.mime,
  );

  await prisma.student.update({
    where: { id: studentId },
    data: { avatarUrl: uploaded.url },
  });

  if (student?.avatarUrl && !student.avatarUrl.includes(`avatars/${studentId}.${detected.ext}`)) {
    await storageProvider.deleteByUrl(student.avatarUrl);
  }

  return { avatarUrl: uploaded.url };
}

export async function deleteStudentAvatar(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { avatarUrl: true },
  });
  if (student?.avatarUrl) {
    await storageProvider.deleteByUrl(student.avatarUrl);
  }
  await prisma.student.update({
    where: { id: studentId },
    data: { avatarUrl: null },
  });
}

export async function getStudentDashboard(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: { batch: true },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const now = new Date();
  const weeklyGoal = await getWeeklyGoalMinutes();
  const [streak, nextSession, notices, reads, installments] = await Promise.all([
    computeFocusStreak(studentId, weeklyGoal),
    prisma.classSession.findFirst({
      where: {
        batchId: student.batchId,
        status: { not: 'CANCELLED' },
        endTime: { gt: now },
      },
      orderBy: { startTime: 'asc' },
    }),
    prisma.notice.findMany({
      where: { OR: [{ batchId: null }, { batchId: student.batchId }] },
      orderBy: { publishedAt: 'desc' },
    }),
    prisma.noticeRead.findMany({
      where: { studentId },
      select: { noticeId: true },
    }),
    prisma.feeInstallment.findMany({
      where: { studentId, paidAt: null },
      orderBy: { dueDate: 'asc' },
    }),
  ]);

  const readSet = new Set(reads.map((r) => r.noticeId));
  const unreadNoticeCount = notices.filter((n) => !readSet.has(n.id)).length;
  const urgentNoticeRow = notices.find((n) => n.priority === 'URGENT');

  let feeAlert: {
    installmentId: string;
    status: 'DUE_SOON' | 'OVERDUE';
    amountPaise: number;
    dueDate: string;
  } | null = null;

  for (const ins of installments) {
    const status = computeFeeStatus(ins.dueDate, ins.paidAt, now);
    if (status === 'OVERDUE' || status === 'DUE_SOON') {
      feeAlert = {
        installmentId: ins.id,
        status,
        amountPaise: ins.amountPaise,
        dueDate: formatIstDate(ins.dueDate),
      };
      break;
    }
  }

  return {
    student: {
      id: student.id,
      name: student.name,
      batch: student.batch.name,
      avatarUrl: student.avatarUrl,
    },
    streak,
    nextClass: nextSession
      ? {
        id: nextSession.id,
        type: nextSession.type,
        subject: nextSession.subject,
        topic: nextSession.topic,
        room: nextSession.room,
        faculty: nextSession.faculty,
        startTime: formatIstIso(nextSession.startTime),
        endTime: formatIstIso(nextSession.endTime),
        status: nextSession.status,
        meetingUrl: nextSession.status === 'CANCELLED' || !nextSession.meetingProvider ? null : nextSession.meetingUrl,
        meetingProvider: nextSession.status === 'CANCELLED' || !nextSession.meetingUrl ? null : nextSession.meetingProvider,
      }
      : null,
    urgentNotice: urgentNoticeRow ? { id: urgentNoticeRow.id, title: urgentNoticeRow.title } : null,
    unreadNoticeCount,
    feeAlert,
  };
}

export async function getStudentScheduleToday(studentId: string) {
  const today = formatIstDate(new Date());
  const range = await getStudentScheduleRange(studentId, today, today);
  return {
    date: today,
    items: range.days[0]?.items ?? [],
  };
}

export async function getStudentScheduleRange(studentId: string, from: string, to: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new AppError(400, 'INVALID_RANGE');
  }
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T00:00:00.000Z`);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime()) || toDate < fromDate) {
    throw new AppError(400, 'INVALID_RANGE');
  }
  const diffDays = Math.round((toDate.getTime() - fromDate.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (diffDays > 42) {
    throw new AppError(400, 'INVALID_RANGE');
  }

  const todayStr = formatIstDate(new Date());
  const minAllowed = addDaysIst(todayStr, -90);
  const maxAllowed = addDaysIst(todayStr, 180);
  if (from < minAllowed || to > maxAllowed) {
    throw new AppError(422, 'RANGE_NOT_ALLOWED');
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { batchId: true },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const { start } = istDayRange(from);
  const { end } = istDayRange(to);
  const sessions = await prisma.classSession.findMany({
    where: {
      batchId: student.batchId,
      startTime: { gte: start, lte: end },
    },
    orderBy: { startTime: 'asc' },
  });

  const allDates = enumerateDates(from, to);
  const byDate = new Map<string, typeof sessions>();
  for (const d of allDates) byDate.set(d, []);
  for (const s of sessions) {
    const key = formatIstDate(s.startTime);
    byDate.get(key)?.push(s);
  }

  return {
    from,
    to,
    days: allDates.map((d) => ({
      date: d,
      items: (byDate.get(d) ?? []).map((s) => ({
        id: s.id,
        type: s.type,
        subject: s.subject,
        topic: s.topic,
        room: s.room,
        faculty: s.faculty,
        startTime: formatIstIso(s.startTime),
        endTime: formatIstIso(s.endTime),
        status: s.status,
        meetingUrl: s.status === 'CANCELLED' || !s.meetingProvider ? null : s.meetingUrl,
        meetingProvider: s.status === 'CANCELLED' || !s.meetingUrl ? null : s.meetingProvider,
      })),
    })),
  };
}

export async function getStudentAttendance(studentId: string, monthInput?: string) {
  const currentMonth = formatIstMonth(new Date());
  const month = monthInput ?? currentMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) {
    throw new AppError(400, 'INVALID_MONTH');
  }
  const monthNum = Number(month.slice(5, 7));
  if (monthNum < 1 || monthNum > 12) {
    throw new AppError(400, 'INVALID_MONTH');
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { joinedAt: true },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const joinedMonth = formatIstMonth(student.joinedAt);
  if (month > currentMonth || month < joinedMonth) {
    throw new AppError(422, 'MONTH_NOT_AVAILABLE');
  }

  const { start, end } = istMonthRange(month);
  const now = new Date();
  const effectiveEnd = end > now ? now : end;

  const records = await prisma.attendanceRecord.findMany({
    where: {
      studentId,
      session: {
        type: 'CLASS',
        status: { not: 'CANCELLED' },
        startTime: { gte: start, lte: effectiveEnd },
      },
    },
    include: {
      session: {
        select: { id: true, subject: true, topic: true, startTime: true },
      },
    },
    orderBy: { session: { startTime: 'asc' } },
  });

  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  let excusedCount = 0;

  const subjectMap = new Map<string, { attended: number; total: number }>();

  for (const r of records) {
    if (r.status === 'PRESENT') presentCount += 1;
    else if (r.status === 'LATE') lateCount += 1;
    else if (r.status === 'ABSENT') absentCount += 1;
    else if (r.status === 'EXCUSED') excusedCount += 1;

    const subj = subjectMap.get(r.session.subject) ?? { attended: 0, total: 0 };
    if (r.status !== 'EXCUSED') {
      subj.total += 1;
      if (r.status === 'PRESENT' || r.status === 'LATE') {
        subj.attended += 1;
      }
    }
    subjectMap.set(r.session.subject, subj);
  }

  const totalSessions = records.length;
  const denom = totalSessions - excusedCount;
  const attendancePct = denom > 0 ? Math.round(((presentCount + lateCount) / denom) * 100) : 100;

  return {
    month,
    summary: {
      attendancePct,
      totalSessions,
      presentCount,
      lateCount,
      absentCount,
      excusedCount,
    },
    bySubject: Array.from(subjectMap.entries()).map(([subject, s]) => ({
      subject,
      attendancePct: s.total > 0 ? Math.round((s.attended / s.total) * 100) : 100,
      attended: s.attended,
      total: s.total,
    })),
    records: records.map((r) => ({
      id: r.id,
      classId: r.session.id,
      date: formatIstDate(r.session.startTime),
      subject: r.session.subject,
      topic: r.session.topic,
      startTime: formatIstIso(r.session.startTime),
      status: r.status,
    })),
  };
}

export async function getStudentProgress(studentId: string) {
  const weeklyGoal = await getWeeklyGoalMinutes();
  const [attendance, streak, examResults, badgeDefs, unlockedBadges, focusCount] = await Promise.all([
    getStudentAttendance(studentId),
    computeFocusStreak(studentId, weeklyGoal),
    prisma.examResult.findMany({
      where: { studentId, exam: { isPublished: true } },
      include: { exam: true },
      orderBy: { exam: { date: 'asc' } },
    }),
    prisma.badgeDefinition.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.studentBadge.findMany({ where: { studentId } }),
    prisma.focusSession.count({ where: { studentId } }),
  ]);

  const clampedExams = examResults.map((r) => ({
    id: r.exam.id,
    title: r.exam.title,
    date: formatIstDate(r.exam.date),
    score: r.score,
    maxScore: r.maxScore,
    percentage: Math.max(0, Math.min(100, Number(r.percentage.toFixed(1)))),
    batchRank: r.batchRank,
    batchSize: r.batchSize,
  }));

  const latestTestPct =
    clampedExams.length > 0 ? clampedExams[clampedExams.length - 1]!.percentage : null;

  const unlockedMap = new Map(unlockedBadges.map((b) => [b.badgeId, b]));
  const badges = badgeDefs.map((def) => {
    const hit = unlockedMap.get(def.id);
    let progressPct = hit ? 100 : 0;
    if (!hit) {
      if (def.ruleType === 'STREAK_7') {
        progressPct = Math.min(99, Math.round((streak.current / 7) * 100));
      } else if (def.ruleType === 'EARLY_BIRD') {
        progressPct = Math.min(99, Math.round((focusCount / 5) * 100));
      } else if (def.ruleType === 'PHYSICS_ACE') {
        const bestPhy = examResults
          .filter((r) => r.exam.subject.toLowerCase().includes('physics') || r.exam.title.toLowerCase().includes('physics'))
          .reduce((m, r) => Math.max(m, r.percentage), 0);
        progressPct = Math.min(99, Math.round((bestPhy / 85) * 100));
      }
    }
    return {
      id: def.id,
      title: def.title,
      description: def.description,
      icon: def.icon,
      unlocked: Boolean(hit),
      unlockedAt: hit ? formatIstIso(hit.unlockedAt) : null,
      progressPct,
    };
  });

  return {
    rings: {
      attendancePct: attendance.summary.attendancePct,
      focusGoalPct: streak.weeklyGoalPct,
      latestTestPct,
    },
    exams: clampedExams.slice(-8),
    badges,
  };
}

export async function getStudentExams(studentId: string, limit: number, cursor?: string) {
  const results = await prisma.examResult.findMany({
    where: { studentId, exam: { isPublished: true } },
    include: { exam: true },
    orderBy: [{ exam: { date: 'desc' } }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = results.length > limit;
  const slice = hasMore ? results.slice(0, limit) : results;

  return {
    items: slice.map((r) => ({
      id: r.exam.id,
      title: r.exam.title,
      date: formatIstDate(r.exam.date),
      score: r.score,
      maxScore: r.maxScore,
      percentage: Math.max(0, Math.min(100, Number(r.percentage.toFixed(1)))),
      batchRank: r.batchRank,
      batchSize: r.batchSize,
    })),
    nextCursor: hasMore ? slice[slice.length - 1]!.id : null,
  };
}

export async function getStudentExamDetail(studentId: string, examId: string) {
  const result = await prisma.examResult.findFirst({
    where: { studentId, examId, exam: { isPublished: true } },
    include: {
      exam: true,
      sections: true,
    },
  });
  if (!result) throw new AppError(404, 'NOT_FOUND');

  const allBatchResults = await prisma.examResult.findMany({
    where: { examId },
    include: { sections: true },
  });

  const batchAverage =
    allBatchResults.length > 0
      ? Number(
        (allBatchResults.reduce((sum, r) => sum + r.score, 0) / allBatchResults.length).toFixed(1),
      )
      : null;

  const topperScore =
    allBatchResults.length > 0
      ? allBatchResults.reduce((max, r) => Math.max(max, r.score), 0)
      : null;

  const sectionAvgMap = new Map<string, number>();
  for (const sec of result.sections) {
    const matching = allBatchResults
      .flatMap((r) => r.sections)
      .filter((s) => s.subject === sec.subject);
    if (matching.length > 0 && sec.maxScore > 0) {
      const avgPct =
        matching.reduce((sum, s) => sum + Math.max(0, Math.min(100, (s.score / s.maxScore) * 100)), 0) /
        matching.length;
      sectionAvgMap.set(sec.subject, Number(avgPct.toFixed(1)));
    }
  }

  return {
    id: result.exam.id,
    title: result.exam.title,
    date: formatIstDate(result.exam.date),
    score: result.score,
    maxScore: result.maxScore,
    percentage: Math.max(0, Math.min(100, Number(result.percentage.toFixed(1)))),
    batchRank: result.batchRank,
    batchSize: result.batchSize,
    batchAverage,
    topperScore,
    sections: result.sections.map((s) => ({
      subject: s.subject,
      score: s.score,
      maxScore: s.maxScore,
      percentage: s.maxScore > 0 ? Math.max(0, Math.min(100, Math.round((s.score / s.maxScore) * 100))) : 0,
      correct: s.correct,
      incorrect: s.incorrect,
      unattempted: s.unattempted,
      batchAveragePct: sectionAvgMap.get(s.subject) ?? null,
    })),
    publishedAt: formatIstIso(result.exam.publishedAt ?? result.exam.updatedAt),
  };
}

export async function recordFocusSession(
  studentId: string,
  input: {
    clientSessionId: string;
    startedAt: string;
    completedAt: string;
    focusMinutes: number;
    pausedSeconds: number;
    breakMinutes: number;
  },
) {
  const weeklyGoal = await getWeeklyGoalMinutes();
  const existing = await prisma.focusSession.findUnique({
    where: {
      studentId_clientSessionId: {
        studentId,
        clientSessionId: input.clientSessionId,
      },
    },
  });

  if (existing) {
    const streak = await computeFocusStreak(studentId, weeklyGoal);
    return {
      clientSessionId: existing.clientSessionId,
      countedTowardStreak: existing.countedTowardStreak,
      streak,
    };
  }

  const startedAt = new Date(input.startedAt);
  const completedAt = new Date(input.completedAt);
  const now = new Date();

  if (completedAt <= startedAt) {
    throw new AppError(422, 'FOCUS_INVALID', 'completedAt must be after startedAt.');
  }

  // Allow 2 minutes clock skew into the future
  if (completedAt.getTime() > now.getTime() + 120_000) {
    throw new AppError(422, 'FOCUS_INVALID', 'completedAt cannot be in the future.');
  }

  // Reject older than 7 days
  if (now.getTime() - completedAt.getTime() > 7 * 24 * 60 * 60 * 1000) {
    throw new AppError(422, 'FOCUS_INVALID', 'Focus session is older than the 7-day sync window.');
  }

  const elapsedSeconds = (completedAt.getTime() - startedAt.getTime()) / 1000;
  if (input.pausedSeconds > 3600 || input.pausedSeconds > elapsedSeconds) {
    throw new AppError(422, 'FOCUS_INVALID', 'Paused duration is invalid.');
  }

  const activeSeconds = elapsedSeconds - input.pausedSeconds;
  const expectedSeconds = input.focusMinutes * 60;
  // Allow +/- 15 seconds tolerance
  if (Math.abs(activeSeconds - expectedSeconds) > 15) {
    throw new AppError(422, 'FOCUS_INVALID', 'Focus duration does not match timestamps.');
  }

  // Overlap check across full span [startedAt, completedAt]
  const overlapping = await prisma.focusSession.findFirst({
    where: {
      studentId,
      startedAt: { lt: completedAt },
      completedAt: { gt: startedAt },
    },
    select: { id: true },
  });
  if (overlapping) {
    throw new AppError(422, 'FOCUS_INVALID', 'Focus session overlaps with an existing session.');
  }

  const countedTowardStreak = input.focusMinutes >= 25;
  const streakDate = formatIstDate(completedAt);

  await prisma.focusSession.create({
    data: {
      studentId,
      clientSessionId: input.clientSessionId,
      startedAt,
      completedAt,
      focusMinutes: input.focusMinutes,
      pausedSeconds: input.pausedSeconds,
      breakMinutes: input.breakMinutes,
      countedTowardStreak,
      streakDate,
    },
  });

  await evaluateBadgesForStudent(studentId);
  const streak = await computeFocusStreak(studentId, weeklyGoal);

  return {
    clientSessionId: input.clientSessionId,
    countedTowardStreak,
    streak,
  };
}

export async function getStudentNotices(studentId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { batchId: true },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const [notices, reads] = await Promise.all([
    prisma.notice.findMany({
      where: { OR: [{ batchId: null }, { batchId: student.batchId }] },
      orderBy: { publishedAt: 'desc' },
    }),
    prisma.noticeRead.findMany({
      where: { studentId },
      select: { noticeId: true },
    }),
  ]);

  const readSet = new Set(reads.map((r) => r.noticeId));
  return {
    items: notices.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      category: n.category,
      priority: n.priority,
      publishedAt: formatIstIso(n.publishedAt),
      isRead: readSet.has(n.id),
    })),
  };
}

export async function markNoticeRead(studentId: string, noticeId: string) {
  const notice = await prisma.notice.findUnique({ where: { id: noticeId }, select: { id: true } });
  if (!notice) throw new AppError(404, 'NOT_FOUND');

  await prisma.noticeRead.upsert({
    where: { noticeId_studentId: { noticeId, studentId } },
    create: { noticeId, studentId },
    update: {},
  });
}

export async function getStudentFees(studentId: string) {
  const [installments, receipts] = await Promise.all([
    prisma.feeInstallment.findMany({
      where: { studentId },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.feeReceipt.findMany({
      where: { studentId },
      include: { installment: { select: { title: true } } },
      orderBy: { paidAt: 'desc' },
    }),
  ]);

  const now = new Date();
  let totalPaise = 0;
  let paidPaise = 0;
  let duePaise = 0;

  const formattedInstallments = installments.map((ins) => {
    const status = computeFeeStatus(ins.dueDate, ins.paidAt, now);
    totalPaise += ins.amountPaise;
    if (status === 'PAID') paidPaise += ins.amountPaise;
    if (status === 'DUE_SOON' || status === 'OVERDUE') duePaise += ins.amountPaise;
    return {
      id: ins.id,
      title: ins.title,
      amountPaise: ins.amountPaise,
      dueDate: formatIstDate(ins.dueDate),
      status,
    };
  });

  return {
    currency: 'INR',
    summary: { totalPaise, paidPaise, duePaise },
    installments: formattedInstallments,
    receipts: receipts.map((r) => ({
      id: r.id,
      number: r.number,
      installmentId: r.installmentId,
      installmentTitle: r.installment.title,
      amountPaise: r.amountPaise,
      paidAt: formatIstIso(r.paidAt),
      method: r.method,
      paymentId: r.paymentId,
    })),
  };
}

export async function createFeeOrder(studentId: string, installmentId: string) {
  try {
    // --- Load & validate installment ---
    const installment = await prisma.feeInstallment.findFirst({
      where: { id: installmentId, studentId },
      include: { student: true },
    });

    if (!installment) {
      throw new AppError(404, 'NOT_FOUND', 'Installment not found.');
    }
    if (installment.paidAt) {
      throw new AppError(409, 'ALREADY_PAID', 'This installment is already paid.');
    }

    const existingReceipt = await prisma.feeReceipt.findUnique({
      where: { installmentId: installment.id },
      select: { id: true },
    });
    if (existingReceipt) {
      throw new AppError(409, 'ALREADY_PAID', 'This installment is already paid.');
    }

    // Validate amount BEFORE calling Razorpay
    if (
      typeof installment.amountPaise !== 'number' ||
      !Number.isInteger(installment.amountPaise)
    ) {
      throw new AppError(
        422,
        'VALIDATION_ERROR',
        'Installment amount must be an integer number of paise.',
      );
    }
    if (installment.amountPaise < 100) {
      throw new AppError(
        422,
        'VALIDATION_ERROR',
        'Installment amount must be at least INR 1.00 (100 paise).',
      );
    }

    const cfg = await getRazorpayConfig();

    // --- Reuse existing open order only if mode & amount still match ---
    const existingOrder = await prisma.paymentOrder.findFirst({
      where: {
        installmentId,
        studentId,
        status: 'CREATED',
        isMock: cfg.isMock,
        amountPaise: installment.amountPaise,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingOrder) {
      return {
        orderId: existingOrder.razorpayOrderId,
        installmentId: installment.id,
        amountPaise: existingOrder.amountPaise,
        currency: 'INR',
        keyId: cfg.keyId,
        description: installment.title,
        prefill: {
          name: installment.student.name,
          email: installment.student.email ?? '',
          contact: installment.student.mobile,
        },
      };
    }

    // --- Create Razorpay order ---
    let razorpayOrderId: string;

    if (cfg.isMock) {
      razorpayOrderId = `order_mock_${Date.now()}_${installment.id.slice(-4)}`;
    } else {
      try {
        const rzp = createRazorpayClient(cfg);
        const created = await rzp.orders.create({
          amount: installment.amountPaise,
          currency: 'INR',
          receipt: `ins_${installment.id}`.slice(0, 40),
          notes: {
            studentId: installment.studentId,
            installmentId: installment.id,
          },
        });
        razorpayOrderId = created.id;
      } catch (error) {
        const rzpMsg =
          (error as { error?: { description?: string } })?.error?.description ||
          (error instanceof Error ? error.message : 'Failed to create Razorpay order.');
        throw new AppError(502, 'INTERNAL_ERROR', `Failed to create Razorpay order: ${rzpMsg}`);
      }
    }

    // --- Persist the order ---
    await prisma.paymentOrder.create({
      data: {
        installmentId: installment.id,
        studentId,
        razorpayOrderId,
        amountPaise: installment.amountPaise,
        currency: 'INR',
        status: 'CREATED',
        isMock: cfg.isMock,
      },
    });

    return {
      orderId: razorpayOrderId,
      installmentId: installment.id,
      amountPaise: installment.amountPaise,
      currency: 'INR',
      keyId: cfg.keyId,
      description: installment.title,
      prefill: {
        name: installment.student.name,
        email: installment.student.email ?? '',
        contact: installment.student.mobile,
      },
    };
  } catch (err) {
    if (err instanceof AppError) throw err;

    throw new AppError(
      500,
      'INTERNAL_ERROR',
      err instanceof Error
        ? err.message
        : 'Unexpected error while creating fee order.',
    );
  }
}

export async function settleInstallmentPayment(params: {
  studentId: string;
  installmentId: string;
  razorpayOrderId?: string;
  paymentId: string;
  method: PaymentMethod;
}) {
  return prisma.$transaction(async (tx) => {
    const existingReceipt = await tx.feeReceipt.findUnique({
      where: { installmentId: params.installmentId },
      include: { installment: { select: { title: true } } },
    });

    if (existingReceipt) {
      return {
        status: 'PAID' as const,
        receipt: {
          id: existingReceipt.id,
          number: existingReceipt.number,
          installmentId: existingReceipt.installmentId,
          installmentTitle: existingReceipt.installment.title,
          amountPaise: existingReceipt.amountPaise,
          paidAt: formatIstIso(existingReceipt.paidAt),
          method: existingReceipt.method,
          paymentId: existingReceipt.paymentId,
        },
      };
    }

    const installment = await tx.feeInstallment.findUnique({
      where: { id: params.installmentId },
    });
    if (!installment || installment.studentId !== params.studentId) {
      throw new AppError(404, 'NOT_FOUND');
    }

    const paidAt = new Date();
    const number = await nextReceiptNumber(tx);

    await tx.feeInstallment.update({
      where: { id: installment.id },
      data: { paidAt },
    });

    if (params.razorpayOrderId) {
      await tx.paymentOrder.updateMany({
        where: { razorpayOrderId: params.razorpayOrderId },
        data: { status: 'PAID' },
      });
    }

    const receipt = await tx.feeReceipt.create({
      data: {
        number,
        installmentId: installment.id,
        studentId: params.studentId,
        amountPaise: installment.amountPaise,
        paidAt,
        method: params.method,
        paymentId: params.paymentId,
      },
    });

    return {
      status: 'PAID' as const,
      receipt: {
        id: receipt.id,
        number: receipt.number,
        installmentId: receipt.installmentId,
        installmentTitle: installment.title,
        amountPaise: receipt.amountPaise,
        paidAt: formatIstIso(receipt.paidAt),
        method: receipt.method,
        paymentId: receipt.paymentId,
      },
    };
  });
}

export async function verifyFeePayment(
  studentId: string,
  input: {
    installmentId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  },
) {
  const order = await prisma.paymentOrder.findFirst({
    where: {
      razorpayOrderId: input.razorpayOrderId,
      installmentId: input.installmentId,
      studentId,
    },
  });
  if (!order) throw new AppError(404, 'NOT_FOUND');

  // Idempotent return if already settled
  const existingReceipt = await prisma.feeReceipt.findUnique({
    where: { installmentId: input.installmentId },
    include: { installment: { select: { title: true } } },
  });
  if (existingReceipt) {
    return {
      status: 'PAID' as const,
      receipt: {
        id: existingReceipt.id,
        number: existingReceipt.number,
        installmentId: existingReceipt.installmentId,
        installmentTitle: existingReceipt.installment.title,
        amountPaise: existingReceipt.amountPaise,
        paidAt: formatIstIso(existingReceipt.paidAt),
        method: existingReceipt.method,
        paymentId: existingReceipt.paymentId,
      },
    };
  }

  const cfg = await getRazorpayConfig();
  let method: PaymentMethod = 'UPI';

  if (!order.isMock && !cfg.isMock) {
    const sigOk = verifyRazorpaySignature(
      input.razorpayOrderId,
      input.razorpayPaymentId,
      input.razorpaySignature,
      cfg.keySecret,
    );
    if (!sigOk) {
      throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID');
    }

    const rzp = createRazorpayClient(cfg);
    let payment = await rzp.payments.fetch(input.razorpayPaymentId);
    if (payment.status === 'authorized') {
      payment = await rzp.payments.capture(input.razorpayPaymentId, order.amountPaise, 'INR');
    }
    if (payment.status !== 'captured') {
      throw new AppError(503, 'PAYMENT_PENDING_CAPTURE');
    }
    if (payment.method === 'card') method = 'CARD';
    else if (payment.method === 'netbanking') method = 'BANK_TRANSFER';
    else if (payment.method === 'upi') method = 'UPI';
    else method = 'RAZORPAY';
  }

  return settleInstallmentPayment({
    studentId,
    installmentId: input.installmentId,
    razorpayOrderId: input.razorpayOrderId,
    paymentId: input.razorpayPaymentId,
    method,
  });
}

export async function handleRazorpayWebhook(rawBody: Buffer, signature: string | undefined) {
  const cfg = await getRazorpayConfig();
  if (!cfg.isMock) {
    if (!signature || !verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) {
      throw new AppError(401, 'PAYMENT_SIGNATURE_INVALID');
    }
  }

  const event = JSON.parse(rawBody.toString('utf8')) as {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          status?: string;
          method?: string;
          notes?: { studentId?: string; installmentId?: string };
        };
      };
      order?: {
        entity?: {
          id?: string;
          notes?: { studentId?: string; installmentId?: string };
        };
      };
    };
  };

  console.log('[RAZORPAY WEBHOOK]', event.event, {
    orderId: event.payload?.payment?.entity?.order_id ?? event.payload?.order?.entity?.id,
    paymentId: event.payload?.payment?.entity?.id,
  });

  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    const payEntity = event.payload?.payment?.entity;
    const ordEntity = event.payload?.order?.entity;
    const orderId = payEntity?.order_id ?? ordEntity?.id;
    const paymentId = payEntity?.id ?? `webhook_${orderId}`;
    if (!orderId) return { ok: true };

    const order = await prisma.paymentOrder.findUnique({
      where: { razorpayOrderId: orderId },
    });
    const studentId = order?.studentId ?? payEntity?.notes?.studentId ?? ordEntity?.notes?.studentId;
    const installmentId = order?.installmentId ?? payEntity?.notes?.installmentId ?? ordEntity?.notes?.installmentId;

    if (studentId && installmentId) {
      await settleInstallmentPayment({
        studentId,
        installmentId,
        razorpayOrderId: orderId,
        paymentId,
        method:
          payEntity?.method === 'card'
            ? 'CARD'
            : payEntity?.method === 'netbanking'
              ? 'BANK_TRANSFER'
              : 'UPI',
      });
    }
  }

  return { ok: true };
}

export async function getStudentReceiptPdf(studentId: string, receiptId: string, lang: Lang) {
  const receipt = await prisma.feeReceipt.findFirst({
    where: { id: receiptId, studentId },
    include: {
      student: { include: { batch: true } },
      installment: true,
    },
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

export async function registerDeviceToken(
  studentId: string,
  sessionId: string,
  input: { token: string; tokenType: 'FCM' | 'APNS'; platform: 'android' | 'ios'; appVersion: string },
) {
  await prisma.deviceToken.upsert({
    where: { token: input.token },
    create: {
      studentId,
      sessionId,
      token: input.token,
      tokenType: input.tokenType,
      platform: input.platform,
      appVersion: input.appVersion,
    },
    update: {
      studentId,
      sessionId,
      tokenType: input.tokenType,
      platform: input.platform,
      appVersion: input.appVersion,
    },
  });
}

export async function removeDeviceToken(studentId: string, token: string) {
  await prisma.deviceToken.deleteMany({
    where: { studentId, token },
  });
}
