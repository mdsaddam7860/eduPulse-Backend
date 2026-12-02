import { Router } from 'express';
import multer from 'multer';
import * as adminController from '../controllers/admin.controller.js';
import * as extrasController from '../controllers/extras.controller.js';
import * as materialController from '../controllers/material.controller.js';
import * as settingsController from '../controllers/settings.controller.js';
import * as zoomLiveController from '../controllers/zoomLive.controller.js';
import { requireAdminAuth, requireAdminRole } from '../middleware/auth.js';
import { loginLimiter } from '../middleware/rateLimit.js';
import { validate, zIdParam } from '../middleware/validate.js';
import { AppError } from '../utils/errors.js';
import {
  adminChangePasswordSchema,
  adminLoginSchema,
  adminRefreshSchema,
  adminUpdateMeSchema,
  awardBadgeSchema,
  bulkAttendanceSchema,
  bulkExamScoresSchema,
  collectFeeSchema,
  convertEnquirySchema,
  createAdminUserSchema,
  createBadgeSchema,
  createBatchSchema,
  createEnquirySchema,
  createExamSchema,
  createInstallmentSchema,
  createNoticeSchema,
  createSessionSchema,
  createStudentSchema,
  remindFeesSchema,
  resetStudentPasswordSchema,
  updateAdminUserSchema,
  updateBatchSchema,
  updateEnquirySchema,
  updateExamSchema,
  updateNoticeSchema,
  updateSessionSchema,
  updateStudentSchema,
} from '../validators/admin.validator.js';
import {
  createAssignmentSchema,
  createVideoSchema,
  doubtReplySchema,
  gradeAssignmentSchema,
  reviewLeaveSchema,
  updateDoubtStatusSchema,
  updateVideoSchema,
  updateZoomSettingsSchema,
  verifyQrSchema,
} from '../validators/extras.validator.js';
import { createMaterialSchema } from '../validators/material.validator.js';
import { linkZoomSchema, sessionIdParamSchema } from '../validators/zoom.validator.js';
import {
  updateAuthSettingsSchema,
  updateBrandingSchema,
  updateCommsSettingsSchema,
  updateModulesSettingsSchema,
  updatePaymentSettingsSchema,
} from '../validators/settings.validator.js';

const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.mimetype);
    if (!ok) {
      cb(new AppError(422, 'UNSUPPORTED_IMAGE'));
      return;
    }
    cb(null, true);
  },
});

const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      cb(new AppError(422, 'INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export const adminRouter = Router();

// Public Admin Auth
adminRouter.post('/auth/login', loginLimiter, validate({ body: adminLoginSchema }), adminController.login);
adminRouter.post('/auth/refresh', validate({ body: adminRefreshSchema }), adminController.refresh);

// Protected Admin Routes
adminRouter.use(requireAdminAuth);
adminRouter.post('/auth/logout', adminController.logout);
adminRouter.get('/auth/me', adminController.getMe);
adminRouter.patch('/auth/me', validate({ body: adminUpdateMeSchema }), adminController.updateMe);
adminRouter.post('/auth/change-password', validate({ body: adminChangePasswordSchema }), adminController.changePassword);

// Admin User Management (SUPER_ADMIN only)
adminRouter.get('/users', requireAdminRole('SUPER_ADMIN'), adminController.listAdminUsers);
adminRouter.post('/users', requireAdminRole('SUPER_ADMIN'), validate({ body: createAdminUserSchema }), adminController.createAdminUser);
adminRouter.patch('/users/:id', requireAdminRole('SUPER_ADMIN'), validate({ params: zIdParam, body: updateAdminUserSchema }), adminController.updateAdminUser);

// Dashboard, Search & Gate QR Verification
adminRouter.get('/dashboard', adminController.getDashboard);
adminRouter.get('/search', adminController.globalSearch);
adminRouter.post('/gate/verify-qr', validate({ body: verifyQrSchema }), extrasController.verifyGateQr);

// Students & Enquiries (writes: SUPER_ADMIN, STAFF)
adminRouter.get('/students', adminController.listStudents);
adminRouter.post('/students', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ body: createStudentSchema }), adminController.createStudent);
adminRouter.get('/students/:id', validate({ params: zIdParam }), adminController.getStudent360);
adminRouter.patch('/students/:id', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ params: zIdParam, body: updateStudentSchema }), adminController.updateStudent);
adminRouter.post('/students/:id/reset-password', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ params: zIdParam, body: resetStudentPasswordSchema }), adminController.resetStudentPassword);

adminRouter.get('/enquiries', adminController.listEnquiries);
adminRouter.post('/enquiries', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ body: createEnquirySchema }), adminController.createEnquiry);
adminRouter.patch('/enquiries/:id', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ params: zIdParam, body: updateEnquirySchema }), adminController.updateEnquiry);
adminRouter.post('/enquiries/:id/convert', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ params: zIdParam, body: convertEnquirySchema }), adminController.convertEnquiry);

// Batches, Sessions, Attendance, Videos, Materials, Leaves, Doubts, Assignments (writes: SUPER_ADMIN, FACULTY)
adminRouter.get('/batches', adminController.listBatches);
adminRouter.post('/batches', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: createBatchSchema }), adminController.createBatch);
adminRouter.patch('/batches/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: updateBatchSchema }), adminController.updateBatch);

adminRouter.get('/sessions', adminController.listSessions);
adminRouter.post('/sessions', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: createSessionSchema }), adminController.createSession);
adminRouter.patch('/sessions/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: updateSessionSchema }), adminController.updateSession);
adminRouter.delete('/sessions/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam }), adminController.deleteSession);

// Zoom Live Classes & Integration Status
adminRouter.post('/live-classes/:sessionId/zoom', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: sessionIdParamSchema }), zoomLiveController.createSessionZoom);
adminRouter.patch('/live-classes/:sessionId/zoom', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: sessionIdParamSchema }), zoomLiveController.updateSessionZoom);
adminRouter.delete('/live-classes/:sessionId/zoom', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: sessionIdParamSchema }), zoomLiveController.deleteSessionZoom);
adminRouter.post('/live-classes/:sessionId/zoom/link', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: sessionIdParamSchema, body: linkZoomSchema }), zoomLiveController.linkSessionZoom);
adminRouter.get('/integrations/zoom/status', zoomLiveController.getZoomIntegrationStatus);

adminRouter.get('/attendance', adminController.getAttendance);
adminRouter.post('/attendance/bulk', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: bulkAttendanceSchema }), adminController.bulkAttendance);

adminRouter.get('/materials', materialController.listAdminMaterials);
adminRouter.post('/materials', requireAdminRole('SUPER_ADMIN', 'FACULTY'), pdfUpload.single('file'), validate({ body: createMaterialSchema }), materialController.createAdminMaterial);
adminRouter.get('/materials/:id/download', validate({ params: zIdParam }), materialController.downloadAdminMaterial);
adminRouter.delete('/materials/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam }), materialController.deleteAdminMaterial);

adminRouter.get('/videos', extrasController.listAdminVideos);
adminRouter.post('/videos', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: createVideoSchema }), extrasController.createVideo);
adminRouter.patch('/videos/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: updateVideoSchema }), extrasController.updateVideo);
adminRouter.delete('/videos/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam }), extrasController.deleteVideo);

adminRouter.get('/leaves', extrasController.listAdminLeaves);
adminRouter.patch('/leaves/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY', 'STAFF'), validate({ params: zIdParam, body: reviewLeaveSchema }), extrasController.reviewLeave);

adminRouter.get('/doubts', extrasController.listAdminDoubts);
adminRouter.post('/doubts/:id/replies', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: doubtReplySchema }), extrasController.replyAdminDoubt);
adminRouter.patch('/doubts/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: updateDoubtStatusSchema }), extrasController.updateDoubtStatus);

adminRouter.get('/assignments', extrasController.listAdminAssignments);
adminRouter.post('/assignments', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: createAssignmentSchema }), extrasController.createAssignment);
adminRouter.delete('/assignments/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam }), extrasController.deleteAssignment);
adminRouter.get('/assignments/:id/submissions', validate({ params: zIdParam }), extrasController.listAssignmentSubmissions);
adminRouter.patch('/assignments/submissions/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: gradeAssignmentSchema }), extrasController.gradeSubmission);

// Exams & Badges (writes: SUPER_ADMIN, FACULTY)
adminRouter.get('/exams', adminController.listExams);
adminRouter.post('/exams', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: createExamSchema }), adminController.createExam);
adminRouter.patch('/exams/:id', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: updateExamSchema }), adminController.updateExam);
adminRouter.post('/exams/:id/scores', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ params: zIdParam, body: bulkExamScoresSchema }), adminController.upsertExamScores);

adminRouter.get('/badges', adminController.listBadges);
adminRouter.post('/badges', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: createBadgeSchema }), adminController.createBadge);
adminRouter.post('/badges/award', requireAdminRole('SUPER_ADMIN', 'FACULTY'), validate({ body: awardBadgeSchema }), adminController.awardBadge);

// Fees & Notices (writes: SUPER_ADMIN, STAFF)
adminRouter.get('/fees/installments', adminController.listInstallments);
adminRouter.post('/fees/installments', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ body: createInstallmentSchema }), adminController.createInstallment);
adminRouter.post('/fees/collect', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ body: collectFeeSchema }), adminController.collectFee);
adminRouter.get('/receipts/:id/pdf', validate({ params: zIdParam }), adminController.getReceiptPdf);
adminRouter.post('/fees/remind', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ body: remindFeesSchema }), adminController.remindFees);

adminRouter.get('/notices', adminController.listNotices);
adminRouter.post('/notices', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ body: createNoticeSchema }), adminController.createNotice);
adminRouter.patch('/notices/:id', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ params: zIdParam, body: updateNoticeSchema }), adminController.updateNotice);
adminRouter.delete('/notices/:id', requireAdminRole('SUPER_ADMIN', 'STAFF'), validate({ params: zIdParam }), adminController.deleteNotice);

// Settings & Read-Only System Health (SUPER_ADMIN only)
adminRouter.get('/settings/branding', requireAdminRole('SUPER_ADMIN'), settingsController.getBranding);
adminRouter.patch('/settings/branding', requireAdminRole('SUPER_ADMIN'), validate({ body: updateBrandingSchema }), settingsController.updateBranding);
adminRouter.post('/settings/branding/logo', requireAdminRole('SUPER_ADMIN'), logoUpload.single('file'), settingsController.uploadBrandingLogo);

adminRouter.get('/settings/auth', requireAdminRole('SUPER_ADMIN'), settingsController.getAuthSettings);
adminRouter.patch('/settings/auth', requireAdminRole('SUPER_ADMIN'), validate({ body: updateAuthSettingsSchema }), settingsController.updateAuthSettings);

adminRouter.get('/settings/payments', requireAdminRole('SUPER_ADMIN'), settingsController.getPaymentSettings);
adminRouter.patch('/settings/payments', requireAdminRole('SUPER_ADMIN'), validate({ body: updatePaymentSettingsSchema }), settingsController.updatePaymentSettings);
adminRouter.post('/settings/payments/razorpay/test', requireAdminRole('SUPER_ADMIN'), settingsController.testRazorpay);

adminRouter.get('/settings/live-classes', requireAdminRole('SUPER_ADMIN'), extrasController.getLiveClassesSettings);
adminRouter.patch('/settings/live-classes', requireAdminRole('SUPER_ADMIN'), validate({ body: updateZoomSettingsSchema }), extrasController.updateLiveClassesSettings);

adminRouter.get('/system/health', requireAdminRole('SUPER_ADMIN'), settingsController.getSystemHealth);

adminRouter.get('/settings/communications', requireAdminRole('SUPER_ADMIN'), settingsController.getCommsSettings);
adminRouter.patch('/settings/communications', requireAdminRole('SUPER_ADMIN'), validate({ body: updateCommsSettingsSchema }), settingsController.updateCommsSettings);
adminRouter.post('/settings/communications/smtp/test', requireAdminRole('SUPER_ADMIN'), settingsController.testSmtp);

adminRouter.get('/settings/modules', requireAdminRole('SUPER_ADMIN'), settingsController.getModulesSettings);
adminRouter.patch('/settings/modules', requireAdminRole('SUPER_ADMIN'), validate({ body: updateModulesSettingsSchema }), settingsController.updateModulesSettings);
