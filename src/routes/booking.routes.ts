import { Router } from 'express';
import {
  availability,
  create,
  list,
  updateStatus,
} from '../controllers/booking.controller';
import { authenticateOwner } from '../middleware/auth';

export const bookingRouter = Router();

bookingRouter.use(authenticateOwner);
bookingRouter.get('/availability', availability);
bookingRouter.get('/', list);
bookingRouter.post('/', create);
bookingRouter.patch('/:id/status', updateStatus);
