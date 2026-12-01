import path from 'node:path';
import { prisma } from '../config/prisma.js';
import { sendPushToStudents } from '../providers/push.provider.js';
import { storageProvider } from '../providers/storage.provider.js';
import { randomToken } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { formatIstIso } from '../utils/time.js';

function sanitizePdfFileName(original: string): string {
  const base = path.basename(original || 'material.pdf').replace(/[^a-zA-Z0-9._-]/g, '-');
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export function assertValidPdfBuffer(buffer: Buffer): void {
  if (buffer.length < 5 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new AppError(422, 'INVALID_FILE_TYPE');
  }
}

export async function listAdminMaterials(params: { batchId?: string; subject?: string; q?: string }) {
  const items = await prisma.studyMaterial.findMany({
    where: {
      ...(params.batchId ? { batchId: params.batchId } : {}),
      ...(params.subject ? { subject: { equals: params.subject, mode: 'insensitive' } } : {}),
      ...(params.q
        ? {
            OR: [
              { title: { contains: params.q, mode: 'insensitive' } },
              { subject: { contains: params.q, mode: 'insensitive' } },
              { topic: { contains: params.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: {
      batch: { select: { name: true } },
      uploadedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return {
    items: items.map((m) => ({
      id: m.id,
      title: m.title,
      subject: m.subject,
      topic: m.topic,
      batchId: m.batchId,
      batchName: m.batch?.name ?? null,
      fileName: m.fileName,
      fileSizeBytes: m.fileSizeBytes,
      uploadedBy: m.uploadedBy,
      uploadedAt: formatIstIso(m.createdAt),
      downloadUrl: `/api/v1/admin/materials/${m.id}/download`,
    })),
  };
}

export async function createMaterial(
  adminId: string,
  input: { title: string; subject: string; topic: string | null; batchId: string | null; notifyStudents: boolean },
  file: Express.Multer.File,
) {
  assertValidPdfBuffer(file.buffer);

  if (input.batchId) {
    const batch = await prisma.batch.findUnique({ where: { id: input.batchId }, select: { id: true } });
    if (!batch) throw new AppError(404, 'NOT_FOUND', 'Batch not found.');
  }

  const fileName = sanitizePdfFileName(file.originalname);
  const storageKey = `materials/${Date.now()}-${randomToken(6)}-${fileName}`;
  await storageProvider.upload(storageKey, file.buffer, 'application/pdf');

  const created = await prisma.studyMaterial.create({
    data: {
      title: input.title,
      subject: input.subject,
      topic: input.topic,
      batchId: input.batchId,
      fileName,
      mimeType: 'application/pdf',
      fileSizeBytes: file.buffer.length,
      storageKey,
      uploadedByAdminId: adminId,
    },
    include: {
      batch: { select: { name: true } },
      uploadedBy: { select: { id: true, name: true } },
    },
  });

  if (input.notifyStudents) {
    const targets = await prisma.student.findMany({
      where: { isActive: true, ...(input.batchId ? { batchId: input.batchId } : {}) },
      select: { id: true },
    });
    await sendPushToStudents(
      targets.map((s) => s.id),
      (lang) => ({
        title: lang === 'hi' ? `नई अध्ययन सामग्री: ${created.subject}` : `New Study Material: ${created.subject}`,
        body: created.title,
        route: '/materials',
        extraData: { materialId: created.id },
      }),
    );
  }

  return {
    id: created.id,
    title: created.title,
    subject: created.subject,
    topic: created.topic,
    batchId: created.batchId,
    batchName: created.batch?.name ?? null,
    fileName: created.fileName,
    fileSizeBytes: created.fileSizeBytes,
    uploadedBy: created.uploadedBy,
    uploadedAt: formatIstIso(created.createdAt),
    downloadUrl: `/api/v1/admin/materials/${created.id}/download`,
  };
}

export async function getAdminMaterialDownload(id: string) {
  const mat = await prisma.studyMaterial.findUnique({ where: { id } });
  if (!mat) throw new AppError(404, 'MATERIAL_NOT_FOUND');

  const buffer = await storageProvider.getBuffer(mat.storageKey);
  if (!buffer) throw new AppError(404, 'MATERIAL_NOT_FOUND');

  return { fileName: mat.fileName, buffer };
}

export async function deleteMaterial(id: string) {
  const mat = await prisma.studyMaterial.findUnique({ where: { id } });
  if (!mat) throw new AppError(404, 'MATERIAL_NOT_FOUND');

  await prisma.studyMaterial.delete({ where: { id } });
  await storageProvider.deleteByKey(mat.storageKey);
}

export async function listStudentMaterials(studentId: string, subject?: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { batchId: true },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const items = await prisma.studyMaterial.findMany({
    where: {
      OR: [{ batchId: student.batchId }, { batchId: null }],
      ...(subject ? { subject: { equals: subject, mode: 'insensitive' } } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });

  return {
    items: items.map((m) => ({
      id: m.id,
      title: m.title,
      subject: m.subject,
      topic: m.topic,
      fileName: m.fileName,
      fileSizeBytes: m.fileSizeBytes,
      uploadedAt: formatIstIso(m.createdAt),
      downloadUrl: `/api/v1/student/materials/${m.id}/download`,
    })),
  };
}

export async function getStudentMaterialDownload(studentId: string, materialId: string) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { batchId: true },
  });
  if (!student) throw new AppError(404, 'NOT_FOUND');

  const mat = await prisma.studyMaterial.findFirst({
    where: {
      id: materialId,
      OR: [{ batchId: student.batchId }, { batchId: null }],
    },
  });
  if (!mat) throw new AppError(404, 'MATERIAL_NOT_FOUND');

  const buffer = await storageProvider.getBuffer(mat.storageKey);
  if (!buffer) throw new AppError(404, 'MATERIAL_NOT_FOUND');

  return { fileName: mat.fileName, buffer };
}
