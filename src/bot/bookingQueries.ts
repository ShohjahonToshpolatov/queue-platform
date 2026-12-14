import { Pool } from 'pg';
import { pool } from '../db/pool';

export interface PublicBusiness {
  id: string;
  name: string;
  business_type: string;
  business_code: string;
  timezone: string;
}

export interface BotServiceOption {
  id: string;
  name: string;
  duration_minutes: number;
  price_amount: string;
}

export interface BotStaffOption {
  id: string;
  full_name: string;
  role_title: string | null;
}

/**
 * Finds a tenant business using its public Telegram deep-link code.
 */
export async function findBusinessByCode(
  businessCode: string,
  dbPool: Pool = pool
): Promise<PublicBusiness | null> {
  const result = await dbPool.query<PublicBusiness>(
    `SELECT id, name, business_type, business_code, timezone
     FROM businesses
     WHERE business_code = $1`,
    [businessCode]
  );
  return result.rows[0] ?? null;
}

/**
 * Lists active services strictly filtered by business_id.
 */
export async function listActiveServicesForBusiness(
  businessId: string,
  dbPool: Pool = pool
): Promise<BotServiceOption[]> {
  const result = await dbPool.query<BotServiceOption>(
    `SELECT id, name, duration_minutes, price_amount
     FROM services
     WHERE business_id = $1 AND is_active = TRUE
     ORDER BY name ASC`,
    [businessId]
  );
  return result.rows;
}

/**
 * Lists active staff assigned to a service, strictly filtered by business_id.
 */
export async function listActiveStaffForService(
  businessId: string,
  serviceId: string,
  dbPool: Pool = pool
): Promise<BotStaffOption[]> {
  const result = await dbPool.query<BotStaffOption>(
    `SELECT s.id, s.full_name, s.role_title
     FROM staff s
     INNER JOIN staff_services ss
       ON ss.staff_id = s.id AND ss.business_id = s.business_id
     WHERE s.business_id = $1 AND ss.service_id = $2 AND s.is_active = TRUE
     ORDER BY s.full_name ASC`,
    [businessId, serviceId]
  );
  return result.rows;
}
