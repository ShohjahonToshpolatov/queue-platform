import { Router } from 'express';
import { getMyBusiness } from '../controllers/business.controller';
import { authenticateOwner } from '../middleware/auth';

export const businessRouter = Router();

businessRouter.use(authenticateOwner);
businessRouter.get('/me', getMyBusiness);
