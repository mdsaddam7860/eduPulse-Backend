import type { NextFunction, Request, Response } from 'express';
import * as settingsService from '../services/settings.service.js';
import { AppError } from '../utils/errors.js';

export async function getBranding(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getBrandingSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateBranding(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.updateBrandingSettings(req.body));
  } catch (err) {
    next(err);
  }
}

export async function uploadBrandingLogo(req: Request, res: Response, next: NextFunction) {
  try {
    const mode = req.body?.mode === 'dark' ? 'dark' : 'light';
    if (!req.file) throw new AppError(422, 'UNSUPPORTED_IMAGE');
    res.status(200).json(await settingsService.uploadBrandingLogo(mode, req.file));
  } catch (err) {
    next(err);
  }
}

export async function getAuthSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getAuthSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateAuthSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.updateAuthSettings(req.body));
  } catch (err) {
    next(err);
  }
}

export async function getPaymentSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getPaymentSettings());
  } catch (err) {
    next(err);
  }
}

export async function updatePaymentSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.updatePaymentSettings(req.body));
  } catch (err) {
    next(err);
  }
}

export async function testRazorpay(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.testRazorpayConnection());
  } catch (err) {
    next(err);
  }
}

export async function getSystemHealth(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getSystemHealth());
  } catch (err) {
    next(err);
  }
}

export async function getCommsSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getCommsSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateCommsSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.updateCommsSettings(req.body));
  } catch (err) {
    next(err);
  }
}

export async function testSmtp(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.testSmtpConnection());
  } catch (err) {
    next(err);
  }
}

export async function getModulesSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getModulesSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateModulesSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.updateModulesSettings(req.body));
  } catch (err) {
    next(err);
  }
}

export async function getPublicConfig(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await settingsService.getPublicConfig());
  } catch (err) {
    next(err);
  }
}
