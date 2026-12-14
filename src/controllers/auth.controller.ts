import { NextFunction, Request, Response } from 'express';
import { loginOwner, loginSchema, registerOwner, registerSchema } from '../services/auth.service';
import { getDbPool } from '../utils/validation';

/**
 * Registers a new business and owner user.
 */
export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = registerSchema.parse(req.body);
    const result = await registerOwner(input, getDbPool(req));
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

/**
 * Logs in an existing owner/admin and returns a JWT scoped to their business_id.
 */
export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = loginSchema.parse(req.body);
    const result = await loginOwner(input, getDbPool(req));
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
