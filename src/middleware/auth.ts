import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { Pool } from 'pg';
import { requireJwtSecret } from '../config/env';
import { pool } from '../db/pool';

interface TokenClaims extends JwtPayload {
  user_id?: string;
  business_id?: string | null;
  role?: string;
}

function parseToken(req: Request, res: Response, next: NextFunction): TokenClaims | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }

  let secret: string;
  try {
    secret = requireJwtSecret();
  } catch (error) {
    next(error);
    return null;
  }

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] }) as TokenClaims;
    if (!decoded.user_id || !decoded.role) {
      res.status(401).json({ error: 'Invalid token payload' });
      return null;
    }
    return decoded;
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
    return null;
  }
}

/**
 * Verifies the Bearer JWT for a business owner/admin and attaches business_id to the request.
 */
export async function authenticateOwner(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const decoded = parseToken(req, res, next);
  if (!decoded) return;

  if (
    decoded.role !== 'owner' &&
    decoded.role !== 'admin'
  ) {
    res.status(403).json({ error: 'Business owner access required' });
    return;
  }

  if (!decoded.business_id) {
    res.status(403).json({ error: 'Business owner access required' });
    return;
  }

  try {
    const dbPool = (req.app.locals.dbPool as Pool | undefined) ?? pool;
    const business = await dbPool.query<{ is_active: boolean }>(
      'SELECT is_active FROM businesses WHERE id = $1',
      [decoded.business_id]
    );
    if (!business.rows[0]?.is_active) {
      res.status(403).json({ error: 'Business account is suspended' });
      return;
    }
  } catch (error) {
    next(error);
    return;
  }

  req.auth = {
    userId: decoded.user_id!,
    businessId: decoded.business_id,
    role: decoded.role!,
  };
  req.businessId = decoded.business_id;
  next();
}

/**
 * Verifies the Bearer JWT for the platform super admin.
 */
export function authenticateSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  const decoded = parseToken(req, res, next);
  if (!decoded) return;

  if (decoded.role !== 'super_admin' || decoded.business_id) {
    res.status(403).json({ error: 'Platform super admin access required' });
    return;
  }

  req.auth = {
    userId: decoded.user_id!,
    businessId: null,
    role: 'super_admin',
  };
  next();
}
