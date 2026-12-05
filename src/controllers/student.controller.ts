import type { NextFunction, Request, Response } from 'express';
import { sendWithEtag } from '../middleware/etag.js';
import * as mobileService from '../services/mobile.service.js';
import * as studentService from '../services/student.service.js';
import { AppError } from '../utils/errors.js';

const paramId = (req: Request): string => String(req.params.id);

export async function getProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.getStudentProfile(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.updateStudentProfile(req.studentAuth!.studentId, req.body);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function requestMobileOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await mobileService.requestMobileChangeOtp(req.studentAuth!.studentId, req.body);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function verifyMobileOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await mobileService.verifyMobileChangeOtp(req.studentAuth!.studentId, req.body);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function uploadAvatar(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) {
      throw new AppError(422, 'UNSUPPORTED_IMAGE', undefined, [
        { field: 'file', message: 'No file received in multipart field "file".' },
      ]);
    }
    const data = await studentService.uploadStudentAvatar(req.studentAuth!.studentId, req.file);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function deleteAvatar(req: Request, res: Response, next: NextFunction) {
  try {
    await studentService.deleteStudentAvatar(req.studentAuth!.studentId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function getDashboard(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.getStudentDashboard(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function getScheduleToday(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.getStudentScheduleToday(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function getScheduleRange(req: Request, res: Response, next: NextFunction) {
  try {
    const { from, to } = req.query as { from: string; to: string };
    const data = await studentService.getStudentScheduleRange(req.studentAuth!.studentId, from, to);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function getAttendance(req: Request, res: Response, next: NextFunction) {
  try {
    const { month } = req.query as { month?: string };
    const data = await studentService.getStudentAttendance(req.studentAuth!.studentId, month);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function getProgress(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.getStudentProgress(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function getExams(req: Request, res: Response, next: NextFunction) {
  try {
    const { limit, cursor } = req.query as unknown as { limit: number; cursor?: string };
    const data = await studentService.getStudentExams(req.studentAuth!.studentId, limit, cursor);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function getExamDetail(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.getStudentExamDetail(req.studentAuth!.studentId, paramId(req));
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function postFocusSession(req: Request, res: Response, next: NextFunction) {
  try {
    const headerKey = req.header('Idempotency-Key')?.trim();
    const body = {
      ...req.body,
      clientSessionId: headerKey || req.body.clientSessionId,
    };
    const data = await studentService.recordFocusSession(req.studentAuth!.studentId, body);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function getNotices(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.getStudentNotices(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function markNoticeRead(req: Request, res: Response, next: NextFunction) {
  try {
    await studentService.markNoticeRead(req.studentAuth!.studentId, paramId(req));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function getFees(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.getStudentFees(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function createFeeOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.createFeeOrder(req.studentAuth!.studentId, req.body.installmentId);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function verifyFeePayment(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await studentService.verifyFeePayment(req.studentAuth!.studentId, req.body);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
}

export async function getReceiptPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const { number, pdf } = await studentService.getStudentReceiptPdf(
      req.studentAuth!.studentId,
      paramId(req),
      req.lang,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${number}.pdf"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(pdf);
  } catch (err) {
    next(err);
  }
}

export async function registerDeviceToken(req: Request, res: Response, next: NextFunction) {
  try {
    await studentService.registerDeviceToken(
      req.studentAuth!.studentId,
      req.studentAuth!.sessionId,
      req.body,
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function deleteDeviceToken(req: Request, res: Response, next: NextFunction) {
  try {
    await studentService.removeDeviceToken(req.studentAuth!.studentId, req.body.token);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
