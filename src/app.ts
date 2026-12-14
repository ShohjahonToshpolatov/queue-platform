import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { Pool } from 'pg';
import { loadConfig } from './config/env';
import { pool } from './db/pool';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './routes/auth.routes';
import { bookingRouter } from './routes/booking.routes';
import { healthRouter } from './routes/health.routes';
import { serviceRouter } from './routes/service.routes';
import { staffRouter } from './routes/staff.routes';
import { workingHoursRouter } from './routes/workingHours.routes';

export interface CreateAppOptions {
  dbPool?: Pool;
  enableRateLimit?: boolean;
}

/**
 * Creates the Express application with security headers, CORS, routes, and error middleware.
 */
export function createApp(options: CreateAppOptions = {}) {
  const app = express();
  const config = loadConfig();

  app.locals.dbPool = options.dbPool ?? pool;

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin ? config.corsOrigin.split(',').map((o) => o.trim()) : true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '100kb' }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts, please try again later' },
  });

  app.use('/health', healthRouter);
  if (options.enableRateLimit !== false) {
    app.use('/api/auth', authLimiter, authRouter);
  } else {
    app.use('/api/auth', authRouter);
  }

  app.use('/api/services', serviceRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/working-hours', workingHoursRouter);
  app.use('/api/bookings', bookingRouter);

  app.use(errorHandler);
  return app;
}
