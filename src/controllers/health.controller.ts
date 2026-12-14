import { Request, Response } from 'express';
import { getDbPool } from '../utils/validation';

/**
 * Verifies API availability and database connectivity.
 */
export async function getHealth(req: Request, res: Response): Promise<void> {
  try {
    await getDbPool(req).query('SELECT 1');
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'disconnected' });
  }
}
