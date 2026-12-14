import { Router } from 'express';
import { create, getById, list, remove, update } from '../controllers/service.controller';
import { authenticateOwner } from '../middleware/auth';

export const serviceRouter = Router();

serviceRouter.use(authenticateOwner);
serviceRouter.get('/', list);
serviceRouter.get('/:id', getById);
serviceRouter.post('/', create);
serviceRouter.patch('/:id', update);
serviceRouter.delete('/:id', remove);
