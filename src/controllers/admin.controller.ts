import type { EnquiryStage } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import * as adminService from '../services/admin.service.js';

const paramId = (req: Request): string => String(req.params.id);

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.adminLogin(req.body.email, req.body.password));
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.adminRefresh(req.body.refreshToken));
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    await adminService.adminLogout(req.adminAuth!.adminId, req.body?.refreshToken);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.getAdminMe(req.adminAuth!.adminId));
  } catch (err) {
    next(err);
  }
}

export async function updateMe(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.updateAdminMe(req.adminAuth!.adminId, req.body.name));
  } catch (err) {
    next(err);
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction) {
  try {
    await adminService.changeAdminPassword(
      req.adminAuth!.adminId,
      req.body.currentPassword,
      req.body.newPassword,
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function listAdminUsers(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json({ items: await adminService.listAdminUsers() });
  } catch (err) {
    next(err);
  }
}

export async function createAdminUser(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createAdminUser(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateAdminUser(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(
      await adminService.updateAdminUser(req.adminAuth!.adminId, paramId(req), req.body),
    );
  } catch (err) {
    next(err);
  }
}

export async function getDashboard(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.getAdminDashboard());
  } catch (err) {
    next(err);
  }
}

export async function globalSearch(req: Request, res: Response, next: NextFunction) {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.status(200).json(await adminService.globalSearch(q));
  } catch (err) {
    next(err);
  }
}

export async function listStudents(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(
      await adminService.listStudents({
        batchId: typeof req.query.batchId === 'string' ? req.query.batchId : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function createStudent(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createStudent(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateStudent(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.updateStudent(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function getStudent360(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.getStudent360(paramId(req)));
  } catch (err) {
    next(err);
  }
}

export async function resetStudentPassword(req: Request, res: Response, next: NextFunction) {
  try {
    await adminService.resetStudentPasswordAdmin(paramId(req), req.body.newPassword);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function listEnquiries(req: Request, res: Response, next: NextFunction) {
  try {
    const stage = typeof req.query.stage === 'string' ? (req.query.stage as EnquiryStage) : undefined;
    res.status(200).json({ items: await adminService.listEnquiries(stage) });
  } catch (err) {
    next(err);
  }
}

export async function createEnquiry(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createEnquiry(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateEnquiry(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.updateEnquiry(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function convertEnquiry(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.convertEnquiry(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function listBatches(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json({ items: await adminService.listBatches() });
  } catch (err) {
    next(err);
  }
}

export async function createBatch(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createBatch(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateBatch(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.updateBatch(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function listSessions(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json({
      items: await adminService.listSessions({
        batchId: typeof req.query.batchId === 'string' ? req.query.batchId : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function createSession(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createSession(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateSession(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.updateSession(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteSession(req: Request, res: Response, next: NextFunction) {
  try {
    await adminService.deleteSession(paramId(req));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function getAttendance(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json({
      items: await adminService.getAttendanceAdmin({
        batchId: typeof req.query.batchId === 'string' ? req.query.batchId : undefined,
        date: typeof req.query.date === 'string' ? req.query.date : undefined,
        sessionId: typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined,
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function bulkAttendance(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.bulkUpsertAttendance(req.adminAuth!.adminId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function listExams(req: Request, res: Response, next: NextFunction) {
  try {
    const batchId = typeof req.query.batchId === 'string' ? req.query.batchId : undefined;
    res.status(200).json({ items: await adminService.listExams(batchId) });
  } catch (err) {
    next(err);
  }
}

export async function createExam(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createExam(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateExam(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.updateExam(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function upsertExamScores(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.upsertExamScores(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function listBadges(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json({ items: await adminService.listBadges() });
  } catch (err) {
    next(err);
  }
}

export async function createBadge(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createBadge(req.body));
  } catch (err) {
    next(err);
  }
}

export async function awardBadge(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(
      await adminService.awardBadge(req.adminAuth!.adminId, req.body.studentId, req.body.badgeId),
    );
  } catch (err) {
    next(err);
  }
}

export async function listInstallments(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json({
      items: await adminService.listAdminInstallments({
        studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      }),
    });
  } catch (err) {
    next(err);
  }
}

export async function createInstallment(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createInstallmentAdmin(req.body));
  } catch (err) {
    next(err);
  }
}

export async function collectFee(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.collectFeeOffline(req.body));
  } catch (err) {
    next(err);
  }
}

export async function getReceiptPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const { number, pdf } = await adminService.getAdminReceiptPdf(paramId(req), req.lang);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${number}.pdf"`);
    res.status(200).send(pdf);
  } catch (err) {
    next(err);
  }
}

export async function remindFees(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.remindFeeDues(req.body));
  } catch (err) {
    next(err);
  }
}

export async function listNotices(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json({ items: await adminService.listNoticesAdmin() });
  } catch (err) {
    next(err);
  }
}

export async function createNotice(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await adminService.createNoticeAdmin(req.adminAuth!.adminId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateNotice(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await adminService.updateNoticeAdmin(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteNotice(req: Request, res: Response, next: NextFunction) {
  try {
    await adminService.deleteNoticeAdmin(paramId(req));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
