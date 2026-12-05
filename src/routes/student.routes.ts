import { Router } from 'express';
import multer from 'multer';
import * as extrasController from '../controllers/extras.controller.js';
import * as materialController from '../controllers/material.controller.js';
import * as studentController from '../controllers/student.controller.js';
import * as zoomLiveController from '../controllers/zoomLive.controller.js';
import { requireStudentAuth } from '../middleware/auth.js';
import { liveJoinLimiter, mobileChangeLimiter } from '../middleware/rateLimit.js';
import { validate, zIdParam } from '../middleware/validate.js';
import { AppError } from '../utils/errors.js';
import {
  createDoubtSchema,
  createLeaveSchema,
  doubtReplySchema,
} from '../validators/extras.validator.js';
import { requestMobileOtpSchema, verifyMobileOtpSchema } from '../validators/material.validator.js';
import { joinTokenSchema } from '../validators/zoom.validator.js';
import {
  attendanceQuerySchema,
  createOrderSchema,
  deleteDeviceTokenSchema,
  deviceTokenSchema,
  examListQuerySchema,
  focusSessionInputSchema,
  profileUpdateInputSchema,
  scheduleRangeQuerySchema,
  verifyPaymentSchema,
} from '../validators/student.validator.js';

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.toLowerCase();
    const extOk = /\.(jpe?g|png|webp)$/i.test(file.originalname || '');
    const ok =
      ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime) ||
      (mime === 'application/octet-stream' && extOk);
    if (!ok) {
      cb(new AppError(422, 'UNSUPPORTED_IMAGE'));
      return;
    }
    cb(null, true);
  },
});

const assignmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    if (!ok) {
      cb(new AppError(422, 'INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export const studentRouter = Router();
studentRouter.use(requireStudentAuth);

studentRouter.get('/profile', studentController.getProfile);
studentRouter.patch('/profile', validate({ body: profileUpdateInputSchema }), studentController.updateProfile);
studentRouter.post('/profile/mobile/request-otp', mobileChangeLimiter, validate({ body: requestMobileOtpSchema }), studentController.requestMobileOtp);
studentRouter.post('/profile/mobile/verify', validate({ body: verifyMobileOtpSchema }), studentController.verifyMobileOtp);
studentRouter.post('/profile/avatar', avatarUpload.single('file'), studentController.uploadAvatar);
studentRouter.delete('/profile/avatar', studentController.deleteAvatar);

studentRouter.get('/dashboard', studentController.getDashboard);
studentRouter.get('/schedule/today', studentController.getScheduleToday);
studentRouter.get('/schedule', validate({ query: scheduleRangeQuerySchema }), studentController.getScheduleRange);
studentRouter.post('/live/join-token', liveJoinLimiter, validate({ body: joinTokenSchema }), zoomLiveController.getStudentLiveJoinToken);
studentRouter.get('/attendance', validate({ query: attendanceQuerySchema }), studentController.getAttendance);
studentRouter.get('/progress', studentController.getProgress);
studentRouter.get('/exams', validate({ query: examListQuerySchema }), studentController.getExams);
studentRouter.get('/exams/:id', validate({ params: zIdParam }), studentController.getExamDetail);

studentRouter.post('/focus-sessions', validate({ body: focusSessionInputSchema }), studentController.postFocusSession);
studentRouter.get('/notices', studentController.getNotices);
studentRouter.post('/notices/:id/read', validate({ params: zIdParam }), studentController.markNoticeRead);

studentRouter.get('/materials', materialController.listStudentMaterials);
studentRouter.get('/materials/:id/download', validate({ params: zIdParam }), materialController.downloadStudentMaterial);

studentRouter.get('/videos', extrasController.listStudentVideos);

studentRouter.get('/leaves', extrasController.listStudentLeaves);
studentRouter.post('/leaves', validate({ body: createLeaveSchema }), extrasController.createStudentLeave);

studentRouter.get('/doubts', extrasController.listStudentDoubts);
studentRouter.post('/doubts', validate({ body: createDoubtSchema }), extrasController.createStudentDoubt);
studentRouter.post('/doubts/:id/replies', validate({ params: zIdParam, body: doubtReplySchema }), extrasController.replyStudentDoubt);

studentRouter.get('/assignments', extrasController.listStudentAssignments);
studentRouter.post('/assignments/:id/submit', validate({ params: zIdParam }), assignmentUpload.single('file'), extrasController.submitStudentAssignment);

studentRouter.get('/fees', studentController.getFees);
studentRouter.post('/fees/create-order', validate({ body: createOrderSchema }), studentController.createFeeOrder);
studentRouter.post('/fees/verify-payment', validate({ body: verifyPaymentSchema }), studentController.verifyFeePayment);
studentRouter.get('/receipts/:id/pdf', validate({ params: zIdParam }), studentController.getReceiptPdf);

studentRouter.post('/device-token', validate({ body: deviceTokenSchema }), studentController.registerDeviceToken);
studentRouter.delete('/device-token', validate({ body: deleteDeviceTokenSchema }), studentController.deleteDeviceToken);
