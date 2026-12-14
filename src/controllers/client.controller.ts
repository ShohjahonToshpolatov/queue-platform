import { NextFunction, Request, Response } from 'express';
import { listClients } from '../services/client.service';
import { getAuthContext, getDbPool } from '../utils/validation';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const clients = await listClients(businessId, q, getDbPool(req));
    res.status(200).json({ clients });
  } catch (error) {
    next(error);
  }
}
