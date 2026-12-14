import { Request, Response } from 'express';
import { pool } from '../db/pool';

/**
 * Verifies API availability and database connectivity.
 */
export async function getHealth(_req: Request, res: Response): Promise<void> {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'disconnected' });
  }
}
