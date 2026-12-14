import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { requireJwtSecret } from '../config/env';

interface TokenClaims extends JwtPayload {
  user_id?: string;
  business_id?: string;
  role?: string;
}

/**
 * Verifies the Bearer JWT and attaches user_id and business_id to the request.
 */
export function authenticateOwner(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  let secret: string;
  try {
    secret = requireJwtSecret();
  } catch (error) {
    next(error);
    return;
  }

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] }) as TokenClaims;
    if (!decoded.user_id || !decoded.business_id) {
      res.status(401).json({ error: 'Invalid token payload' });
      return;
    }

    req.auth = {
      userId: decoded.user_id,
      businessId: decoded.business_id,
      role: decoded.role || 'owner',
    };
    req.businessId = decoded.business_id;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}
