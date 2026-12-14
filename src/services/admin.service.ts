import { Pool } from 'pg';
import { z } from 'zod';
import { loadConfig } from '../config/env';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';
import { registerOwner, registerSchema } from './auth.service';

export interface AdminBusinessOverview {
  id: string;
  name: string;
  business_type: string;
  business_code: string;
  timezone: string;
  is_active: boolean;
  created_at: string;
  owner_email: string | null;
  owner_name: string | null;
  staff_count: number;
  services_count: number;
  bookings_count: number;
}

export const updateBusinessStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

/**
 * Lists all onboarded businesses with aggregate counts for the platform super_admin.
 */
export async function listAllBusinesses(dbPool: Pool = pool): Promise<{
  businesses: AdminBusinessOverview[];
  botUsername: string | null;
}> {
  const result = await dbPool.query<AdminBusinessOverview>(
    `SELECT
       b.id,
       b.name,
       b.business_type,
       b.business_code,
       b.timezone,
       b.is_active,
       b.created_at,
       u.email AS owner_email,
       u.full_name AS owner_name,
       (SELECT COUNT(*)::int FROM staff s WHERE s.business_id = b.id) AS staff_count,
       (SELECT COUNT(*)::int FROM services sv WHERE sv.business_id = b.id) AS services_count,
       (SELECT COUNT(*)::int FROM bookings bk WHERE bk.business_id = b.id) AS bookings_count
     FROM businesses b
     LEFT JOIN users u ON u.business_id = b.id AND u.role = 'owner'
     ORDER BY b.created_at DESC`
  );

  return {
    businesses: result.rows,
    botUsername: loadConfig().telegramBotUsername ?? null,
  };
}

/**
 * Creates a new tenant business and owner user on behalf of the platform super_admin.
 */
export async function onboardBusiness(
  input: z.infer<typeof registerSchema>,
  dbPool: Pool = pool
) {
  return registerOwner(input, dbPool);
}

/**
 * Activates or suspends a business tenant.
 */
export async function updateBusinessStatus(
  businessId: string,
  isActive: boolean,
  dbPool: Pool = pool
): Promise<{ id: string; is_active: boolean }> {
  const result = await dbPool.query<{ id: string; is_active: boolean }>(
    `UPDATE businesses
     SET is_active = $1, updated_at = NOW()
     WHERE id = $2
     RETURNING id, is_active`,
    [isActive, businessId]
  );

  if (!result.rows[0]) {
    throw new HttpError(404, 'Business not found');
  }
  return result.rows[0];
}
