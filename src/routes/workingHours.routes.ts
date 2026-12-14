import { Router } from 'express';
import {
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
workingHoursRouter.patch('/:id', update);
workingHoursRouter.delete('/:id', remove);
