import { Router } from 'express';
import { list } from '../controllers/client.controller';
import { authenticateOwner } from '../middleware/auth';

export const clientRouter = Router();

clientRouter.use(authenticateOwner);
clientRouter.get('/', list);
