import type { NextFunction, Request, Response } from 'express';
import { sendWithEtag } from '../middleware/etag.js';
import * as materialService from '../services/material.service.js';
import { AppError } from '../utils/errors.js';

const paramId = (req: Request): string => String(req.params.id);

export async function listAdminMaterials(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await materialService.listAdminMaterials({
      batchId: typeof req.query.batchId === 'string' ? req.query.batchId : undefined,
      subject: typeof req.query.subject === 'string' ? req.query.subject : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function createAdminMaterial(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) throw new AppError(422, 'INVALID_FILE_TYPE');
    const data = await materialService.createMaterial(req.adminAuth!.adminId, req.body, req.file);
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
}

export async function downloadAdminMaterial(req: Request, res: Response, next: NextFunction) {
  try {
    const { fileName, buffer } = await materialService.getAdminMaterialDownload(paramId(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.status(200).send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function deleteAdminMaterial(req: Request, res: Response, next: NextFunction) {
  try {
    await materialService.deleteMaterial(paramId(req));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function listStudentMaterials(req: Request, res: Response, next: NextFunction) {
  try {
    const subject = typeof req.query.subject === 'string' ? req.query.subject : undefined;
    const data = await materialService.listStudentMaterials(req.studentAuth!.studentId, subject);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function downloadStudentMaterial(req: Request, res: Response, next: NextFunction) {
  try {
    const { fileName, buffer } = await materialService.getStudentMaterialDownload(
      req.studentAuth!.studentId,
      paramId(req),
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  } catch (err) {
    next(err);
  }
}
