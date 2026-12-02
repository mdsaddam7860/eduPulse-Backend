import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { parseZoomUrl, signMeetingSdkJwt } from '../src/providers/zoom.provider.js';
import { AppError } from '../src/utils/errors.js';

test('parseZoomUrl extracts 9-11 digit meetingNumber and pwd', () => {
  const parsed = parseZoomUrl('https://us06web.zoom.us/j/1234567890?pwd=SecretPass123');
  assert.deepEqual(parsed, { meetingNumber: '1234567890', passcode: 'SecretPass123' });

  assert.equal(parseZoomUrl('https://meet.google.com/abc-defg-hij'), null);
  assert.equal(parseZoomUrl('https://zoom.us/j/123'), null);
});

test('signMeetingSdkJwt signs HS256 JWT with required Zoom Meeting SDK claims and never leaks secret', () => {
  process.env.ZOOM_SDK_KEY = process.env.ZOOM_SDK_KEY || 'test_sdk_key_123';
  process.env.ZOOM_SDK_SECRET = process.env.ZOOM_SDK_SECRET || 'test_sdk_secret_xyz';
  (env as { ZOOM_SDK_KEY: string; ZOOM_SDK_SECRET: string }).ZOOM_SDK_KEY = process.env.ZOOM_SDK_KEY;
  (env as { ZOOM_SDK_KEY: string; ZOOM_SDK_SECRET: string }).ZOOM_SDK_SECRET = process.env.ZOOM_SDK_SECRET;

  const { sdkJwt, expiresInSeconds } = signMeetingSdkJwt('1234567890', 0);
  assert.equal(expiresInSeconds, 3600);
  assert.ok(!sdkJwt.includes(env.ZOOM_SDK_SECRET));

  const decoded = jwt.verify(sdkJwt, env.ZOOM_SDK_SECRET, { algorithms: ['HS256'] }) as Record<string, unknown>;
  assert.equal(decoded.appKey, env.ZOOM_SDK_KEY);
  assert.equal(decoded.sdkKey, env.ZOOM_SDK_KEY);
  assert.equal(decoded.mn, '1234567890');
  assert.equal(decoded.role, 0);
  assert.equal(decoded.exp, decoded.tokenExp);
  assert.equal(Number(decoded.exp) - Number(decoded.iat), 3600);
});

test('AppError serializes MEETING_NOT_ACTIVE with opensAt and keeps raw error shape', () => {
  const opensAt = '2026-12-02T15:15:00.000Z';
  const err = new AppError(409, 'MEETING_NOT_ACTIVE', undefined, undefined, { opensAt });
  const body = err.toResponse('en');
  assert.equal(body.error.code, 'MEETING_NOT_ACTIVE');
  assert.equal(body.error.opensAt, opensAt);
});

test('AppError returns NOT_ENROLLED and MEETING_CANCELLED with proper codes', () => {
  assert.equal(new AppError(403, 'NOT_ENROLLED').toResponse('en').error.code, 'NOT_ENROLLED');
  assert.equal(new AppError(409, 'MEETING_CANCELLED').toResponse('en').error.code, 'MEETING_CANCELLED');
});
