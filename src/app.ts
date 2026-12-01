import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { corsOrigins, env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { requestContext } from './middleware/requestContext.js';
import { adminRouter } from './routes/admin.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { publicRouter } from './routes/public.routes.js';
import { studentRouter } from './routes/student.routes.js';
import { webhookRouter } from './routes/webhook.routes.js';

export const app = express();

import swaggerUi from 'swagger-ui-express';
import { openApiSpec } from './config/swagger.js';
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow native mobile apps, curl, REST Client (no Origin header)
      if (!origin) return callback(null, true);
      if (env.NODE_ENV === 'development' || corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Device-Id',
      'X-App-Version',
      'X-Platform',
      'X-Request-Id',
      'Accept-Language',
      'Idempotency-Key',
      'If-None-Match',
    ],
    exposedHeaders: ['ETag', 'X-Request-Id'],
    optionsSuccessStatus: 204,
  }),
);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
// app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      // Always allow native mobile requests with no Origin header
      if (!origin) return callback(null, true);
      if (corsOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    exposedHeaders: ['ETag', 'X-Request-Id'],
  }),
);
app.use(requestContext);

// Raw body for Razorpay webhook signature verification
app.use('/api/v1/webhooks/razorpay', express.raw({ type: 'application/json' }), webhookRouter);

app.use(express.json({ limit: '2mb' }));
app.use(apiLimiter);

// Serve local uploaded logos/avatars
app.use('/uploads', express.static(path.resolve(process.cwd(), env.UPLOAD_DIR)));

app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

app.get('/health', async (_req, res) => {
  try {
    const start = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ status: 'ok', db: 'up', latencyMs: Date.now() - start });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'down' });
  }
});

app.use('/api/v1/public', publicRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/student', studentRouter);
app.use('/api/v1/admin', adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);
