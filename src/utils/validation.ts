import { Request } from 'express';
import { Pool } from 'pg';
import { z } from 'zod';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';
import { AuthContext } from '../types/express';

export const uuidSchema = z.string().uuid('Invalid UUID format');

/**
 * Returns the injected database pool (used in tests) or the default PostgreSQL pool.
 */
export function getDbPool(req: Request): Pool {
  return (req.app.locals.dbPool as Pool | undefined) ?? pool;
}

export interface OwnerAuthContext {
  userId: string;
  businessId: string;
  role: string;
}

/**
 * Extracts verified tenant auth context from the request.
 */
export function getAuthContext(req: Request): OwnerAuthContext {
  if (!req.auth?.businessId || !req.auth?.userId) {
    throw new HttpError(401, 'Authentication required');
  }
  return {
    userId: req.auth.userId,
    businessId: req.auth.businessId,
    role: req.auth.role,
  };
}

/**
 * Parses a route parameter as a strict UUID.
 */
export function parseUuidParam(value: unknown, label = 'id'): string {
  const result = uuidSchema.safeParse(value);
  if (!result.success) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  return result.data;
}
