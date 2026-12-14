import { Pool } from 'pg';
import { pool } from '../db/pool';

export interface PublicBusiness {
  id: string;
  name: string;
  business_type: string;
  business_code: string;
  timezone: string;
  is_active: boolean;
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

export interface ClientUpcomingBooking {
  id: string;
  business_id: string;
  business_name: string;
  timezone: string;
  service_name: string;
  staff_name: string;
  start_time: string;
  end_time: string;
  status: string;
}

/**
 * Finds an active tenant business using its public Telegram deep-link / QR code.
 */
export async function findBusinessByCode(
  businessCode: string,
  dbPool: Pool = pool
): Promise<PublicBusiness | null> {
  const result = await dbPool.query<PublicBusiness>(
    `SELECT id, name, business_type, business_code, timezone, is_active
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

/**
 * Lists upcoming active bookings for a Telegram user, optionally scoped to one business_id.
 */
export async function listClientUpcomingBookings(
  telegramId: number,
  businessId?: string,
  dbPool: Pool = pool
): Promise<ClientUpcomingBooking[]> {
  const params: unknown[] = [telegramId];
  let businessFilter = '';
  if (businessId) {
    params.push(businessId);
    businessFilter = 'AND bk.business_id = $2';
  }

  const result = await dbPool.query<ClientUpcomingBooking>(
    `SELECT
       bk.id,
       bk.business_id,
       biz.name AS business_name,
       biz.timezone,
       sv.name AS service_name,
       st.full_name AS staff_name,
       bk.start_time,
       bk.end_time,
       bk.status
     FROM bookings bk
     INNER JOIN clients cl
       ON cl.id = bk.client_id AND cl.business_id = bk.business_id
     INNER JOIN businesses biz ON biz.id = bk.business_id
     INNER JOIN services sv
       ON sv.id = bk.service_id AND sv.business_id = bk.business_id
     INNER JOIN staff st
       ON st.id = bk.staff_id AND st.business_id = bk.business_id
     WHERE cl.telegram_id = $1
       AND bk.status IN ('pending', 'confirmed')
       AND bk.end_time > NOW()
       ${businessFilter}
     ORDER BY bk.start_time ASC
     LIMIT 10`,
    params
  );

  return result.rows;
}

/**
 * Cancels an upcoming booking owned by the requesting Telegram user.
 */
export async function cancelClientBooking(
  bookingId: string,
  telegramId: number,
  dbPool: Pool = pool
): Promise<boolean> {
  const result = await dbPool.query(
    `UPDATE bookings bk
     SET status = 'cancelled', updated_at = NOW()
     FROM clients cl
     WHERE bk.id = $1
       AND bk.client_id = cl.id
       AND bk.business_id = cl.business_id
       AND cl.telegram_id = $2
       AND bk.status IN ('pending', 'confirmed')`,
    [bookingId, telegramId]
  );
  return (result.rowCount ?? 0) > 0;
}
