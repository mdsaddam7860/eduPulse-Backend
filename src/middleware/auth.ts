import type { AdminRole } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';

interface StudentJwtPayload {
  sub: string;
  sid: string;
  did: string;
  typ: 'student_access';
}

interface AdminJwtPayload {
  sub: string;
  role: AdminRole;
  email: string;
  typ: 'admin_access';
}

export async function requireStudentAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED');
    }
    const token = authHeader.slice(7).trim();
    let decoded: StudentJwtPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as StudentJwtPayload;
    } catch {
      throw new AppError(401, 'UNAUTHORIZED');
    }
    if (decoded.typ !== 'student_access' || !decoded.sub || !decoded.sid) {
      throw new AppError(401, 'UNAUTHORIZED');
    }

    const session = await prisma.studentSession.findUnique({
      where: { id: decoded.sid },
      select: { id: true, studentId: true, deviceId: true, isRevoked: true, student: { select: { isActive: true } } },
    });

    if (!session || !session.student.isActive) {
      throw new AppError(401, 'UNAUTHORIZED');
    }

    if (session.isRevoked) {
      throw new AppError(401, 'SESSION_REVOKED');
    }

    if (env.ENFORCE_SINGLE_DEVICE && req.deviceId && req.deviceId !== session.deviceId) {
      throw new AppError(401, 'SESSION_REVOKED');
    }

    req.studentAuth = {
      studentId: session.studentId,
      sessionId: session.id,
      deviceId: session.deviceId,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAdminAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED');
    }
    const token = authHeader.slice(7).trim();
    let decoded: AdminJwtPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ADMIN_ACCESS_SECRET) as AdminJwtPayload;
    } catch {
      throw new AppError(401, 'UNAUTHORIZED');
    }
    if (decoded.typ !== 'admin_access' || !decoded.sub) {
      throw new AppError(401, 'UNAUTHORIZED');
    }

    const admin = await prisma.adminUser.findUnique({
      where: { id: decoded.sub },
      select: { id: true, role: true, email: true, isActive: true },
    });
    if (!admin || !admin.isActive) {
      throw new AppError(401, 'UNAUTHORIZED');
    }

    req.adminAuth = {
      adminId: admin.id,
      role: admin.role,
      email: admin.email,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdminRole(...allowed: AdminRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.adminAuth || !allowed.includes(req.adminAuth.role)) {
      next(new AppError(403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}
