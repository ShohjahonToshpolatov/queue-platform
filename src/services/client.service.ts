import { Pool } from 'pg';
import { pool } from '../db/pool';

export interface ClientSummaryRecord {
  id: string;
  business_id: string;
  telegram_id: number | null;
  full_name: string;
  phone: string;
  bookings_count: number;
  last_booking_at: string | null;
  created_at: string;
}

/**
 * Lists clients for a business (strictly name, phone, telegram_id, and booking summary;
 * never medical data).
 */
export async function listClients(
  businessId: string,
  searchQuery?: string,
  dbPool: Pool = pool
): Promise<ClientSummaryRecord[]> {
  const params: unknown[] = [businessId];
  let searchCondition = '';

  if (searchQuery && searchQuery.trim().length > 0) {
    params.push(`%${searchQuery.trim()}%`);
    searchCondition = 'AND (c.full_name ILIKE $2 OR c.phone ILIKE $2)';
  }

  const result = await dbPool.query<ClientSummaryRecord>(
    `SELECT
       c.id,
       c.business_id,
       c.telegram_id,
       c.full_name,
       c.phone,
       COUNT(b.id)::int AS bookings_count,
       MAX(b.start_time) AS last_booking_at,
       c.created_at
     FROM clients c
     LEFT JOIN bookings b
       ON b.client_id = c.id AND b.business_id = c.business_id
     WHERE c.business_id = $1 ${searchCondition}
     GROUP BY c.id
     ORDER BY COALESCE(MAX(b.start_time), c.created_at) DESC`,
    params
  );

  return result.rows;
}
