import type { NextFunction, Request, Response } from 'express';
import * as authService from '../services/auth.service.js';
import { AppError } from '../utils/errors.js';

function requireDeviceId(req: Request): string {
  const id = req.deviceId?.trim();
  if (!id) throw new AppError(400, 'DEVICE_ID_REQUIRED');
  return id;
}

export async function requestOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.requestOtp(req.body.mobile);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function verifyOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const deviceId = requireDeviceId(req);
    const result = await authService.verifyOtp(req.body.requestId, req.body.otp, deviceId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function passwordLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const deviceId = requireDeviceId(req);
    const result = await authService.loginWithPassword(req.body.rollNo, req.body.password, deviceId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function passwordForgot(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.forgotPassword(req.body.rollNo);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function passwordReset(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.resetPassword(req.body.requestId, req.body.otp, req.body.newPassword);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    const deviceId = requireDeviceId(req);
    const result = await authService.refreshStudentTokens(req.body.refreshToken, deviceId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.logoutStudent(
      req.studentAuth!.studentId,
      req.studentAuth!.sessionId,
      req.body.refreshToken,
    );
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
