import { NextFunction, Request, Response } from 'express';
import { loadConfig } from '../config/env';
import { HttpError } from '../middleware/errorHandler';
import { getAuthContext, getDbPool } from '../utils/validation';

/**
 * Returns the authenticated owner's business details and the configured Telegram bot username.
 */
export async function getMyBusiness(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const result = await getDbPool(req).query<{
      id: string;
      name: string;
      business_type: string;
      business_code: string;
      timezone: string;
      is_active: boolean;
    }>(
      `SELECT id, name, business_type, business_code, timezone, is_active
       FROM businesses
       WHERE id = $1`,
      [businessId]
    );
    if (!result.rows[0]) {
      throw new HttpError(404, 'Business not found');
    }
    res.status(200).json({
      business: result.rows[0],
      botUsername: loadConfig().telegramBotUsername ?? null,
    });
  } catch (error) {
    next(error);
  }
}
