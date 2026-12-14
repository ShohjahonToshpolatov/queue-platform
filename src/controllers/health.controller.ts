import { Request, Response } from 'express';
import { getDbPool } from '../utils/validation';

export function getLiveness(_req: Request, res: Response): void {
  res.status(200).json({ status: 'ok' });
}

export async function getReadiness(req: Request, res: Response): Promise<void> {
  try {
    await getDbPool(req).query('SELECT 1');
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'disconnected' });
  }
}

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
