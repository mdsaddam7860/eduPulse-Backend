import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { requireStudentAuth } from '../middleware/auth.js';
import { loginLimiter, otpRequestLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  logoutSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordForgotSchema,
  passwordLoginSchema,
  passwordResetSchema,
  refreshSchema,
} from '../validators/auth.validator.js';

export const authRouter = Router();

authRouter.post('/otp/request', otpRequestLimiter, validate({ body: otpRequestSchema }), authController.requestOtp);
authRouter.post('/otp/verify', loginLimiter, validate({ body: otpVerifySchema }), authController.verifyOtp);
authRouter.post('/password/login', loginLimiter, validate({ body: passwordLoginSchema }), authController.passwordLogin);
authRouter.post('/password/forgot', otpRequestLimiter, validate({ body: passwordForgotSchema }), authController.passwordForgot);
authRouter.post('/password/reset', loginLimiter, validate({ body: passwordResetSchema }), authController.passwordReset);
authRouter.post('/refresh', validate({ body: refreshSchema }), authController.refresh);
authRouter.post('/logout', requireStudentAuth, validate({ body: logoutSchema }), authController.logout);
