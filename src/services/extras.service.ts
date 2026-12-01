import path from 'node:path';
import { prisma } from '../config/prisma.js';
import { sendPushToStudents } from '../providers/push.provider.js';
import { storageProvider } from '../providers/storage.provider.js';
import { randomToken, verifyQrPayload } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { computeFeeStatus, formatIstDate, formatIstIso } from '../utils/time.js';

// 1. Recorded Video Lectures
export async function listAdminVideos(params: { batchId?: string; subject?: string }) {
  const items = await prisma.recordedLecture.findMany({
    where: {
      ...(params.batchId ? { batchId: params.batchId } : {}),
      ...(params.subject ? { subject: { equals: params.subject, mode: 'insensitive' } } : {}),
    },
    include: { batch: { select: { name: true } } },
    orderBy: { publishedAt: 'desc' },
  });
  return {
    items: items.map((v) => ({
      ...v,
      batchName: v.batch?.name ?? null,
      publishedAt: formatIstIso(v.publishedAt),
    })),
  };
}

export async function createVideo(input: {
  batchId?: string | null;
  subject: string;
  topic?: string | null;
  title: string;
  videoProvider: 'YOUTUBE' | 'VIMEO' | 'S3' | 'CUSTOM';
  videoUrl: string;
  thumbnailUrl?: string | null;
  durationSeconds?: number | null;
  isPublished?: boolean;
  notifyStudents?: boolean;
}) {
  const { notifyStudents, ...data } = input;
  const created = await prisma.recordedLecture.create({
    data: {
      ...data,
      batchId: data.batchId || null,
    },
  });

  if (notifyStudents && created.isPublished) {
    const targets = await prisma.student.findMany({
      where: { isActive: true, ...(created.batchId ? { batchId: created.batchId } : {}) },
      select: { id: true },
    });
    await sendPushToStudents(
      targets.map((s) => s.id),
      (lang) => ({
        title: lang === 'hi' ? `नया रिकॉर्डेड लेक्चर: ${created.subject}` : `New Lecture: ${created.subject}`,
        body: created.title,
        route: '/videos',
        extraData: { videoId: created.id },
      }),
    );
  }
  return created;
}

export async function updateVideo(id: string, input: Record<string, unknown>) {
  const { notifyStudents: _ignored, ...data } = input;
  return prisma.recordedLecture.update({ where: { id }, data });
}

export async function deleteVideo(id: string) {
  await prisma.recordedLecture.delete({ where: { id } });
}

export async function listStudentVideos(studentId: string, subject?: string) {
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { batchId: true } });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const items = await prisma.recordedLecture.findMany({
    where: {
      isPublished: true,
      OR: [{ batchId: student.batchId }, { batchId: null }],
      ...(subject ? { subject: { equals: subject, mode: 'insensitive' } } : {}),
    },
    orderBy: { publishedAt: 'desc' },
  });

  return {
    items: items.map((v) => ({
      id: v.id,
      subject: v.subject,
      topic: v.topic,
      title: v.title,
      videoProvider: v.videoProvider,
      videoUrl: v.videoUrl,
      thumbnailUrl: v.thumbnailUrl,
      durationSeconds: v.durationSeconds,
      publishedAt: formatIstIso(v.publishedAt),
    })),
  };
}

// 2. Gate QR Verification
export async function verifyGateQr(qrPayload: string) {
  const decoded = verifyQrPayload(qrPayload);
  if (!decoded) throw new AppError(400, 'QR_INVALID');

  const todayStr = formatIstDate(new Date());
  if (decoded.vt < todayStr) throw new AppError(400, 'QR_EXPIRED');

  const student = await prisma.student.findUnique({
    where: { id: decoded.sid },
    include: {
      batch: { select: { name: true, course: true } },
      installments: { where: { paidAt: null } },
    },
  });
  if (!student || !student.isActive) throw new AppError(404, 'NOT_FOUND', 'Student account inactive or missing.');

  const now = new Date();
  const hasOverdueFee = student.installments.some(
    (ins) => computeFeeStatus(ins.dueDate, ins.paidAt, now) === 'OVERDUE',
  );

  return {
    valid: true,
    verifiedAt: formatIstIso(now),
    student: {
      id: student.id,
      name: student.name,
      rollNo: student.rollNo,
      batch: student.batch.name,
      course: student.batch.course,
      avatarUrl: student.avatarUrl,
      validTill: formatIstDate(student.idCardValidTill),
      hasOverdueFee,
    },
  };
}

// 3. Student Leave Requests
export async function listStudentLeaves(studentId: string) {
  const items = await prisma.leaveRequest.findMany({
    where: { studentId },
    orderBy: { createdAt: 'desc' },
  });
  return {
    items: items.map((l) => ({
      id: l.id,
      fromDate: formatIstDate(l.fromDate),
      toDate: formatIstDate(l.toDate),
      reason: l.reason,
      status: l.status,
      adminRemark: l.adminRemark,
      createdAt: formatIstIso(l.createdAt),
    })),
  };
}

export async function createStudentLeave(
  studentId: string,
  input: { fromDate: string; toDate: string; reason: string },
) {
  if (input.toDate < input.fromDate) throw new AppError(400, 'INVALID_RANGE');
  const from = new Date(`${input.fromDate}T00:00:00+05:30`);
  const to = new Date(`${input.toDate}T23:59:59+05:30`);

  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      studentId,
      status: { not: 'REJECTED' },
      fromDate: { lte: to },
      toDate: { gte: from },
    },
    select: { id: true },
  });
  if (overlap) throw new AppError(409, 'LEAVE_OVERLAP');

  const created = await prisma.leaveRequest.create({
    data: { studentId, fromDate: from, toDate: to, reason: input.reason },
  });
  return {
    id: created.id,
    fromDate: formatIstDate(created.fromDate),
    toDate: formatIstDate(created.toDate),
    reason: created.reason,
    status: created.status,
    adminRemark: created.adminRemark,
    createdAt: formatIstIso(created.createdAt),
  };
}

export async function listAdminLeaves(status?: 'PENDING' | 'APPROVED' | 'REJECTED') {
  const items = await prisma.leaveRequest.findMany({
    where: status ? { status } : undefined,
    include: {
      student: { select: { id: true, name: true, rollNo: true, batch: { select: { name: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  });
  return {
    items: items.map((l) => ({
      id: l.id,
      studentId: l.studentId,
      studentName: l.student.name,
      rollNo: l.student.rollNo,
      batchName: l.student.batch.name,
      fromDate: formatIstDate(l.fromDate),
      toDate: formatIstDate(l.toDate),
      reason: l.reason,
      status: l.status,
      adminRemark: l.adminRemark,
      createdAt: formatIstIso(l.createdAt),
    })),
  };
}

export async function reviewLeave(
  adminId: string,
  leaveId: string,
  input: { status: 'APPROVED' | 'REJECTED'; adminRemark?: string | null },
) {
  const updated = await prisma.leaveRequest.update({
    where: { id: leaveId },
    data: {
      status: input.status,
      adminRemark: input.adminRemark ?? null,
      reviewedById: adminId,
      reviewedAt: new Date(),
    },
  });

  await sendPushToStudents([updated.studentId], (lang) => ({
    title: lang === 'hi' ? 'अवकाश अनुरोध अपडेट' : 'Leave Request Update',
    body:
      lang === 'hi'
        ? `आपका अवकाश अनुरोध ${updated.status === 'APPROVED' ? 'स्वीकृत' : 'अस्वीकृत'} किया गया है।`
        : `Your leave request was ${updated.status.toLowerCase()}.`,
    route: '/leaves',
  }));

  return updated;
}

// 4. Doubts / Faculty Q&A
export async function listStudentDoubts(studentId: string) {
  const items = await prisma.doubtTicket.findMany({
    where: { studentId },
    include: {
      replies: {
        include: { admin: { select: { name: true } } },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return {
    items: items.map((d) => ({
      id: d.id,
      subject: d.subject,
      title: d.title,
      description: d.description,
      attachmentUrl: d.attachmentUrl,
      status: d.status,
      createdAt: formatIstIso(d.createdAt),
      replies: d.replies.map((r) => ({
        id: r.id,
        authorName: r.admin?.name ?? 'You',
        isStaff: Boolean(r.adminId),
        message: r.message,
        createdAt: formatIstIso(r.createdAt),
      })),
    })),
  };
}

export async function createStudentDoubt(
  studentId: string,
  input: { subject: string; title: string; description: string; attachmentUrl?: string | null },
) {
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { batchId: true } });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  return prisma.doubtTicket.create({
    data: {
      studentId,
      batchId: student.batchId,
      subject: input.subject,
      title: input.title,
      description: input.description,
      attachmentUrl: input.attachmentUrl ?? null,
    },
  });
}

export async function replyStudentDoubt(studentId: string, ticketId: string, message: string) {
  const ticket = await prisma.doubtTicket.findFirst({ where: { id: ticketId, studentId } });
  if (!ticket) throw new AppError(404, 'NOT_FOUND');

  return prisma.$transaction([
    prisma.doubtReply.create({ data: { ticketId, studentId, message } }),
    prisma.doubtTicket.update({ where: { id: ticketId }, data: { status: 'OPEN' } }),
  ]);
}

export async function listAdminDoubts(params: { batchId?: string; status?: 'OPEN' | 'ANSWERED' | 'CLOSED' }) {
  const items = await prisma.doubtTicket.findMany({
    where: {
      ...(params.batchId ? { batchId: params.batchId } : {}),
      ...(params.status ? { status: params.status } : {}),
    },
    include: {
      student: { select: { id: true, name: true, rollNo: true } },
      batch: { select: { name: true } },
      replies: {
        include: { admin: { select: { name: true } } },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return { items };
}

export async function replyAdminDoubt(adminId: string, ticketId: string, message: string) {
  const ticket = await prisma.doubtTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new AppError(404, 'NOT_FOUND');

  const [reply] = await prisma.$transaction([
    prisma.doubtReply.create({ data: { ticketId, adminId, message } }),
    prisma.doubtTicket.update({ where: { id: ticketId }, data: { status: 'ANSWERED' } }),
  ]);

  await sendPushToStudents([ticket.studentId], (lang) => ({
    title: lang === 'hi' ? 'आपके संदेह का उत्तर मिला' : 'Your Doubt Has a Reply',
    body: ticket.title,
    route: '/doubts',
    extraData: { ticketId },
  }));

  return reply;
}

export async function updateDoubtStatus(ticketId: string, status: 'OPEN' | 'ANSWERED' | 'CLOSED') {
  return prisma.doubtTicket.update({ where: { id: ticketId }, data: { status } });
}

// 5. Homework / Assignments
export async function listAdminAssignments(batchId?: string) {
  const items = await prisma.assignment.findMany({
    where: batchId ? { batchId } : undefined,
    include: {
      batch: { select: { name: true } },
      _count: { select: { submissions: true } },
    },
    orderBy: { dueDate: 'desc' },
  });
  return { items };
}

export async function createAssignment(
  adminId: string,
  input: {
    batchId?: string | null;
    subject: string;
    title: string;
    description: string;
    attachmentUrl?: string | null;
    dueDate: string;
    maxScore?: number | null;
    notifyStudents?: boolean;
  },
) {
  const { notifyStudents, ...rest } = input;
  const created = await prisma.assignment.create({
    data: {
      ...rest,
      batchId: rest.batchId || null,
      dueDate: new Date(`${rest.dueDate}T23:59:59+05:30`),
      createdByAdminId: adminId,
    },
  });

  if (notifyStudents !== false) {
    const targets = await prisma.student.findMany({
      where: { isActive: true, ...(created.batchId ? { batchId: created.batchId } : {}) },
      select: { id: true },
    });
    await sendPushToStudents(
      targets.map((s) => s.id),
      (lang) => ({
        title: lang === 'hi' ? `नया असाइनमेंट: ${created.subject}` : `New Assignment: ${created.subject}`,
        body: created.title,
        route: '/assignments',
        extraData: { assignmentId: created.id },
      }),
    );
  }
  return created;
}

export async function deleteAssignment(id: string) {
  await prisma.assignment.delete({ where: { id } });
}

export async function listAssignmentSubmissions(assignmentId: string) {
  return {
    items: await prisma.assignmentSubmission.findMany({
      where: { assignmentId },
      include: { student: { select: { id: true, name: true, rollNo: true } } },
      orderBy: { submittedAt: 'desc' },
    }),
  };
}

export async function gradeAssignmentSubmission(
  adminId: string,
  submissionId: string,
  input: { score?: number | null; feedback?: string | null },
) {
  return prisma.assignmentSubmission.update({
    where: { id: submissionId },
    data: {
      score: input.score ?? null,
      feedback: input.feedback ?? null,
      gradedById: adminId,
      gradedAt: new Date(),
    },
  });
}

export async function listStudentAssignments(studentId: string) {
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { batchId: true } });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const items = await prisma.assignment.findMany({
    where: { OR: [{ batchId: student.batchId }, { batchId: null }] },
    include: { submissions: { where: { studentId } } },
    orderBy: { dueDate: 'asc' },
  });

  return {
    items: items.map((a) => {
      const sub = a.submissions[0] ?? null;
      return {
        id: a.id,
        subject: a.subject,
        title: a.title,
        description: a.description,
        attachmentUrl: a.attachmentUrl,
        dueDate: formatIstDate(a.dueDate),
        maxScore: a.maxScore,
        submission: sub
          ? {
              id: sub.id,
              fileUrl: sub.fileUrl,
              fileName: sub.fileName,
              score: sub.score,
              feedback: sub.feedback,
              submittedAt: formatIstIso(sub.submittedAt),
            }
          : null,
      };
    }),
  };
}

export async function submitStudentAssignment(
  studentId: string,
  assignmentId: string,
  file: Express.Multer.File,
  notes?: string,
) {
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { batchId: true } });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const assignment = await prisma.assignment.findFirst({
    where: { id: assignmentId, OR: [{ batchId: student.batchId }, { batchId: null }] },
  });
  if (!assignment) throw new AppError(404, 'NOT_FOUND');

  const safeName = path.basename(file.originalname || 'submission.pdf').replace(/[^a-zA-Z0-9._-]/g, '-');
  const key = `assignments/${assignmentId}/${studentId}-${randomToken(4)}-${safeName}`;
  const uploaded = await storageProvider.upload(key, file.buffer, file.mimetype);

  return prisma.assignmentSubmission.upsert({
    where: { assignmentId_studentId: { assignmentId, studentId } },
    create: {
      assignmentId,
      studentId,
      fileUrl: uploaded.url,
      fileName: safeName,
      notes: notes ?? null,
    },
    update: {
      fileUrl: uploaded.url,
      fileName: safeName,
      notes: notes ?? null,
      submittedAt: new Date(),
    },
  });
}
