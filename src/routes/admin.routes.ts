import { Router } from 'express';
import {
  createBusiness,
  listBusinesses,
  patchBusinessStatus,
} from '../controllers/admin.controller';
import { authenticateSuperAdmin } from '../middleware/auth';

export const adminRouter = Router();

adminRouter.use(authenticateSuperAdmin);
adminRouter.get('/businesses', listBusinesses);
adminRouter.post('/businesses', createBusiness);
adminRouter.patch('/businesses/:id/status', patchBusinessStatus);
