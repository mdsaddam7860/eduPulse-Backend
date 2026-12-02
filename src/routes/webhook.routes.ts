import { Router } from 'express';
import { handleRazorpayWebhook } from '../services/student.service.js';
import { zoomWebhook } from '../controllers/zoomLive.controller.js';

export const webhookRouter = Router();

webhookRouter.post('/', async (req, res, next) => {
  try {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
    const signature = req.header('x-razorpay-signature');
    const result = await handleRazorpayWebhook(rawBody, signature);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

webhookRouter.post('/zoom', zoomWebhook);
