import { Router } from 'express';
import {
  bulkUpsert,
  getById,
  list,
  remove,
  update,
  upsert,
} from '../controllers/workingHours.controller';
import { authenticateOwner } from '../middleware/auth';

export const workingHoursRouter = Router();

workingHoursRouter.use(authenticateOwner);
workingHoursRouter.get('/', list);
workingHoursRouter.get('/:id', getById);
workingHoursRouter.post('/', upsert);
workingHoursRouter.put('/bulk', bulkUpsert);
workingHoursRouter.patch('/:id', update);
workingHoursRouter.delete('/:id', remove);
