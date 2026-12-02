import type { NextFunction, Request, Response } from 'express';
import * as zoomLiveService from '../services/zoomLive.service.js';

const sessionIdParam = (req: Request): string => String(req.params.sessionId);

export async function createSessionZoom(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await zoomLiveService.createSessionZoomMeeting(sessionIdParam(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateSessionZoom(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await zoomLiveService.updateSessionZoomMeeting(sessionIdParam(req)));
  } catch (err) {
    next(err);
  }
}

export async function deleteSessionZoom(req: Request, res: Response, next: NextFunction) {
  try {
    await zoomLiveService.removeSessionZoomMeeting(sessionIdParam(req));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function linkSessionZoom(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await zoomLiveService.linkExistingZoomUrl(sessionIdParam(req), req.body.meetingUrl));
  } catch (err) {
    next(err);
  }
}

export async function getZoomIntegrationStatus(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await zoomLiveService.getAdminZoomIntegrationStatus());
  } catch (err) {
    next(err);
  }
}

export async function getStudentLiveJoinToken(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(
      await zoomLiveService.issueStudentLiveJoinToken(req.studentAuth!.studentId, req.body.sessionId),
    );
  } catch (err) {
    next(err);
  }
}

export async function zoomWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
    const timestamp = req.header('x-zm-request-timestamp');
    const signature = req.header('x-zm-signature');
    const result = await zoomLiveService.handleZoomWebhook(rawBody, timestamp, signature);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
