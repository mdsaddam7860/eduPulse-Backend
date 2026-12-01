import type { NextFunction, Request, Response } from 'express';
import { sendWithEtag } from '../middleware/etag.js';
import * as extrasService from '../services/extras.service.js';
import * as settingsService from '../services/settings.service.js';
import { AppError } from '../utils/errors.js';

const paramId = (req: Request): string => String(req.params.id);

// Videos
export async function listAdminVideos(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(
      await extrasService.listAdminVideos({
        batchId: typeof req.query.batchId === 'string' ? req.query.batchId : undefined,
        subject: typeof req.query.subject === 'string' ? req.query.subject : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function createVideo(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await extrasService.createVideo(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateVideo(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await extrasService.updateVideo(paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteVideo(req: Request, res: Response, next: NextFunction) {
  try {
    await extrasService.deleteVideo(paramId(req));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function listStudentVideos(req: Request, res: Response, next: NextFunction) {
  try {
    const subject = typeof req.query.subject === 'string' ? req.query.subject : undefined;
    const data = await extrasService.listStudentVideos(req.studentAuth!.studentId, subject);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

// Gate QR
export async function verifyGateQr(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await extrasService.verifyGateQr(req.body.qrPayload));
  } catch (err) {
    next(err);
  }
}

// Leaves
export async function listStudentLeaves(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await extrasService.listStudentLeaves(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function createStudentLeave(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await extrasService.createStudentLeave(req.studentAuth!.studentId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function listAdminLeaves(req: Request, res: Response, next: NextFunction) {
  try {
    const status = typeof req.query.status === 'string' ? (req.query.status as 'PENDING' | 'APPROVED' | 'REJECTED') : undefined;
    res.status(200).json(await extrasService.listAdminLeaves(status));
  } catch (err) {
    next(err);
  }
}

export async function reviewLeave(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await extrasService.reviewLeave(req.adminAuth!.adminId, paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

// Doubts
export async function listStudentDoubts(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await extrasService.listStudentDoubts(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function createStudentDoubt(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await extrasService.createStudentDoubt(req.studentAuth!.studentId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function replyStudentDoubt(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await extrasService.replyStudentDoubt(req.studentAuth!.studentId, paramId(req), req.body.message));
  } catch (err) {
    next(err);
  }
}

export async function listAdminDoubts(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(
      await extrasService.listAdminDoubts({
        batchId: typeof req.query.batchId === 'string' ? req.query.batchId : undefined,
        status: typeof req.query.status === 'string' ? (req.query.status as 'OPEN' | 'ANSWERED' | 'CLOSED') : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function replyAdminDoubt(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await extrasService.replyAdminDoubt(req.adminAuth!.adminId, paramId(req), req.body.message));
  } catch (err) {
    next(err);
  }
}

export async function updateDoubtStatus(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await extrasService.updateDoubtStatus(paramId(req), req.body.status));
  } catch (err) {
    next(err);
  }
}

// Assignments
export async function listAdminAssignments(req: Request, res: Response, next: NextFunction) {
  try {
    const batchId = typeof req.query.batchId === 'string' ? req.query.batchId : undefined;
    res.status(200).json(await extrasService.listAdminAssignments(batchId));
  } catch (err) {
    next(err);
  }
}

export async function createAssignment(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await extrasService.createAssignment(req.adminAuth!.adminId, req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteAssignment(req: Request, res: Response, next: NextFunction) {
  try {
    await extrasService.deleteAssignment(paramId(req));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function listAssignmentSubmissions(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await extrasService.listAssignmentSubmissions(paramId(req)));
  } catch (err) {
    next(err);
  }
}

export async function gradeSubmission(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await extrasService.gradeAssignmentSubmission(req.adminAuth!.adminId, paramId(req), req.body));
  } catch (err) {
    next(err);
  }
}

export async function listStudentAssignments(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await extrasService.listStudentAssignments(req.studentAuth!.studentId);
    sendWithEtag(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function submitStudentAssignment(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) throw new AppError(422, 'INVALID_FILE_TYPE');
    const notes = typeof req.body?.notes === 'string' ? req.body.notes : undefined;
    res.status(201).json(await extrasService.submitStudentAssignment(req.studentAuth!.studentId, paramId(req), req.file, notes));
  } catch (err) {
    next(err);
  }
}

// Live Classes Zoom Settings
export async function getLiveClassesSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getLiveClassesSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateLiveClassesSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.updateLiveClassesSettings(req.body));
  } catch (err) {
    next(err);
  }
}
