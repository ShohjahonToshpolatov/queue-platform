import { Request } from 'express';
import { z } from 'zod';
import { HttpError } from '../middleware/errorHandler';
import { AuthContext } from '../types/express';

export const uuidSchema = z.string().uuid('Invalid UUID format');

/**
 * Extracts verified tenant auth context from the request.
 */
export function getAuthContext(req: Request): AuthContext {
  if (!req.auth?.businessId || !req.auth?.userId) {
    throw new HttpError(401, 'Authentication required');
  }
  return req.auth;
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
