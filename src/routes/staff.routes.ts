import { Router } from 'express';
import {
  create,
  getById,
  list,
  remove,
  setServices,
  update,
} from '../controllers/staff.controller';
import { authenticateOwner } from '../middleware/auth';

export const staffRouter = Router();

staffRouter.use(authenticateOwner);
staffRouter.get('/', list);
staffRouter.get('/:id', getById);
staffRouter.post('/', create);
staffRouter.patch('/:id', update);
staffRouter.put('/:id/services', setServices);
staffRouter.delete('/:id', remove);
