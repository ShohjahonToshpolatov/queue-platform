import express from 'express';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './routes/auth.routes';
import { healthRouter } from './routes/health.routes';
import { serviceRouter } from './routes/service.routes';
import { staffRouter } from './routes/staff.routes';
import { workingHoursRouter } from './routes/workingHours.routes';

/**
 * Creates the Express application with JSON parsing, routes, and error middleware.
 */
export function createApp() {
  const app = express();

  app.use(express.json());
  app.use('/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/services', serviceRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/working-hours', workingHoursRouter);

  app.use(errorHandler);
  return app;
}
