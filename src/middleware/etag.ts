import type { Request, Response } from 'express';
import { sha256 } from '../utils/crypto.js';

export function sendWithEtag(req: Request, res: Response, payload: unknown): void {
  const body = JSON.stringify(payload);
  const etag = `"${sha256(body).slice(0, 24)}"`;

  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');

  const ifNoneMatch = req.header('If-None-Match');
  if (ifNoneMatch && ifNoneMatch.split(',').map((s) => s.trim()).includes(etag)) {
    res.status(304).end();
    return;
  }

  res.status(200).type('application/json').send(body);
}
