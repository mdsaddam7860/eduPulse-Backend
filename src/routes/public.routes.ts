import { Router } from 'express';
import { getPublicConfig } from '../controllers/settings.controller.js';

export const publicRouter = Router();

publicRouter.get('/config', getPublicConfig);
