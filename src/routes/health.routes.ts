import { Router } from 'express';
import { getHealth, getLiveness, getReadiness } from '../controllers/health.controller';

export const healthRouter = Router();

healthRouter.get('/live', getLiveness);
healthRouter.get('/ready', getReadiness);
healthRouter.get('/', getHealth);
