import { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';
import { formatUtcInTimeZone, timeStringToMinutes } from '../utils/time';

export const BOOKING_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed'] as const;

export const createBookingSchema = z
  .object({
    staffId: z.string().uuid(),
    serviceId: z.string().uuid(),
    startTime: z.string().datetime({ offset: true }),
    client: z
      .object({
        fullName: z.string().trim().min(2).max(150),
        phone: z.string().trim().min(5).max(30),
        telegramId: z.number().int().positive().optional(),
      })
      .strict(),
    status: z.enum(['pending', 'confirmed']).optional().default('confirmed'),
  })
  .strict();

export const updateBookingStatusSchema = z
  .object({
    status: z.enum(BOOKING_STATUSES),
  })
  .strict();

export interface BookingRecord {
  id: string;
  business_id: string;
  staff_id: string;
  service_id: string;
  client_id: string;
  start_time: string;
  end_time: string;
  status: string;
  created_at: string;
  updated_at: string;
  staff_name?: string;
  service_name?: string;
  service_duration_minutes?: number;
  service_price_amount?: string;
  client_name?: string;
  client_phone?: string;
}

export interface ListBookingsFilter {
  date?: string;
  status?: (typeof BOOKING_STATUSES)[number];
  staffId?: string;
}

async function resolveOrUpsertClient(
  client: PoolClient,
  businessId: string,
  input: { fullName: string; phone: string; telegramId?: number }
): Promise<string> {
  if (input.telegramId !== undefined) {
    const res = await client.query<{ id: string }>(
      `INSERT INTO clients (business_id, telegram_id, full_name, phone)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (business_id, telegram_id)
       DO UPDATE SET
         full_name = EXCLUDED.full_name,
         phone = EXCLUDED.phone,
         updated_at = NOW()
       RETURNING id`,
      [businessId, input.telegramId, input.fullName, input.phone]
    );
    return res.rows[0].id;
  }

  const existing = await client.query<{ id: string }>(
    `SELECT id FROM clients
     WHERE business_id = $1 AND phone = $2 AND telegram_id IS NULL
     LIMIT 1`,
    [businessId, input.phone]
  );
  if (existing.rows[0]) {
    await client.query(
      `UPDATE clients SET full_name = $1, updated_at = NOW()
       WHERE id = $2 AND business_id = $3`,
      [input.fullName, existing.rows[0].id, businessId]
    );
    return existing.rows[0].id;
  }

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO clients (business_id, telegram_id, full_name, phone)
     VALUES ($1, NULL, $2, $3)
     RETURNING id`,
    [businessId, input.fullName, input.phone]
  );
  return inserted.rows[0].id;
}

/**
 * Creates a booking inside a transaction, locking the staff row and enforcing
 * working hours + overlap checks (backed by PostgreSQL's exclusion constraint).
 */
export async function createBooking(
  businessId: string,
  input: z.infer<typeof createBookingSchema>,
  dbPool: Pool = pool,
  now: Date = new Date()
): Promise<BookingRecord> {
  const startDate = new Date(input.startTime);
  if (Number.isNaN(startDate.getTime())) {
    throw new HttpError(400, 'Invalid startTime');
  }
  if (startDate.getTime() <= now.getTime()) {
    throw new HttpError(400, 'Booking start time must be in the future');
  }

  const dbClient = await dbPool.connect();

  try {
    await dbClient.query('BEGIN');

    const businessRes = await dbClient.query<{ timezone: string }>(
      'SELECT timezone FROM businesses WHERE id = $1',
      [businessId]
    );
    const business = businessRes.rows[0];
    if (!business) {
      throw new HttpError(404, 'Business not found');
    }

    // Lock the staff record to serialize concurrent booking attempts for this staff member
    const staffRes = await dbClient.query<{ id: string; is_active: boolean }>(
      `SELECT id, is_active
       FROM staff
       WHERE id = $1 AND business_id = $2
       FOR UPDATE`,
      [input.staffId, businessId]
    );
    const staffMember = staffRes.rows[0];
    if (!staffMember) {
      throw new HttpError(404, 'Staff member not found');
    }
    if (!staffMember.is_active) {
      throw new HttpError(400, 'Staff member is inactive');
    }

    const serviceRes = await dbClient.query<{
      id: string;
      duration_minutes: number;
      is_active: boolean;
    }>(
      `SELECT id, duration_minutes, is_active
       FROM services
       WHERE id = $1 AND business_id = $2`,
      [input.serviceId, businessId]
    );
    const service = serviceRes.rows[0];
    if (!service) {
      throw new HttpError(404, 'Service not found');
    }
    if (!service.is_active) {
      throw new HttpError(400, 'Service is inactive');
    }

    const assignmentRes = await dbClient.query(
      `SELECT 1 FROM staff_services
       WHERE business_id = $1 AND staff_id = $2 AND service_id = $3`,
      [businessId, input.staffId, input.serviceId]
    );
    if (!assignmentRes.rows[0]) {
      throw new HttpError(400, 'Selected staff member does not offer this service');
    }

    const endDate = new Date(startDate.getTime() + service.duration_minutes * 60_000);

    // Validate against staff working hours in business local timezone
    const localStart = formatUtcInTimeZone(startDate, business.timezone);
    const localEnd = formatUtcInTimeZone(endDate, business.timezone);
    if (localStart.date !== localEnd.date) {
      throw new HttpError(400, 'Booking cannot span across midnight');
    }

    const workingHourRes = await dbClient.query<{
      start_time: string;
      end_time: string;
      is_day_off: boolean;
    }>(
      `SELECT start_time, end_time, is_day_off
       FROM working_hours
       WHERE business_id = $1 AND staff_id = $2 AND day_of_week = $3`,
      [businessId, input.staffId, localStart.dayOfWeek]
    );
    const wh = workingHourRes.rows[0];
    if (!wh || wh.is_day_off) {
      throw new HttpError(400, 'Staff member is not working on the selected day');
    }

    const startMin = timeStringToMinutes(localStart.time);
    const endMin = timeStringToMinutes(localEnd.time);
    const shiftStartMin = timeStringToMinutes(wh.start_time);
    const shiftEndMin = timeStringToMinutes(wh.end_time);

    if (startMin < shiftStartMin || endMin > shiftEndMin) {
      throw new HttpError(400, 'Requested time is outside staff working hours');
    }

    // Explicit overlap check (backed by PostgreSQL EXCLUDE USING gist constraint)
    const overlapRes = await dbClient.query<{ id: string }>(
      `SELECT id FROM bookings
       WHERE business_id = $1
         AND staff_id = $2
         AND status IN ('pending', 'confirmed')
         AND start_time < $3
         AND end_time > $4
       LIMIT 1`,
      [businessId, input.staffId, endDate.toISOString(), startDate.toISOString()]
    );
    if (overlapRes.rows[0]) {
      throw new HttpError(409, 'Time slot is already booked');
    }

    const clientId = await resolveOrUpsertClient(dbClient, businessId, input.client);

    const insertRes = await dbClient.query<BookingRecord>(
      `INSERT INTO bookings (business_id, staff_id, service_id, client_id, start_time, end_time, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, business_id, staff_id, service_id, client_id, start_time, end_time, status, created_at, updated_at`,
      [
        businessId,
        input.staffId,
        input.serviceId,
        clientId,
        startDate.toISOString(),
        endDate.toISOString(),
        input.status,
      ]
    );

    await dbClient.query('COMMIT');
    return insertRes.rows[0];
  } catch (error: unknown) {
    await dbClient.query('ROLLBACK');
    const pgError = error as { code?: string };
    if (pgError.code === '23P01') {
      throw new HttpError(409, 'Time slot is already booked');
    }
    throw error;
  } finally {
    dbClient.release();
  }
}

/**
 * Lists bookings for a single business with optional date, status, and staffId filters.
 */
export async function listBookings(
  businessId: string,
  filter: ListBookingsFilter = {},
  dbPool: Pool = pool
): Promise<BookingRecord[]> {
  const conditions: string[] = ['b.business_id = $1'];
  const params: unknown[] = [businessId];
  let idx = 2;

  if (filter.status) {
    conditions.push(`b.status = $${idx++}`);
    params.push(filter.status);
  }

  if (filter.staffId) {
    conditions.push(`b.staff_id = $${idx++}`);
    params.push(filter.staffId);
  }

  if (filter.date) {
    conditions.push(`(b.start_time AT TIME ZONE biz.timezone)::date = $${idx++}::date`);
    params.push(filter.date);
  }

  const result = await dbPool.query<BookingRecord>(
    `SELECT
       b.id,
       b.business_id,
       b.staff_id,
       b.service_id,
       b.client_id,
       b.start_time,
       b.end_time,
       b.status,
       b.created_at,
       b.updated_at,
       st.full_name AS staff_name,
       sv.name AS service_name,
       sv.duration_minutes AS service_duration_minutes,
       sv.price_amount AS service_price_amount,
       cl.full_name AS client_name,
       cl.phone AS client_phone
     FROM bookings b
     INNER JOIN businesses biz ON biz.id = b.business_id
     INNER JOIN staff st ON st.id = b.staff_id AND st.business_id = b.business_id
     INNER JOIN services sv ON sv.id = b.service_id AND sv.business_id = b.business_id
     INNER JOIN clients cl ON cl.id = b.client_id AND cl.business_id = b.business_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY b.start_time ASC`,
    params
  );

  return result.rows;
}

/**
 * Updates booking lifecycle status, enforcing business_id tenant isolation.
 */
export async function updateBookingStatus(
  businessId: string,
  bookingId: string,
  status: (typeof BOOKING_STATUSES)[number],
  dbPool: Pool = pool
): Promise<BookingRecord> {
  const current = await dbPool.query<{ status: (typeof BOOKING_STATUSES)[number] }>(
    `SELECT status
     FROM bookings
     WHERE id = $1 AND business_id = $2`,
    [bookingId, businessId]
  );
  const currentStatus = current.rows[0]?.status;
  if (!currentStatus) {
    throw new HttpError(404, 'Booking not found');
  }

  const allowedTransitions: Record<
    (typeof BOOKING_STATUSES)[number],
    (typeof BOOKING_STATUSES)[number][]
  > = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['completed', 'cancelled'],
    cancelled: [],
    completed: [],
  };

  if (status !== currentStatus && !allowedTransitions[currentStatus].includes(status)) {
    throw new HttpError(400, `Cannot transition booking from ${currentStatus} to ${status}`);
  }

  const result = await dbPool.query<BookingRecord>(
    `UPDATE bookings
     SET status = $1, updated_at = NOW()
     WHERE id = $2 AND business_id = $3
     RETURNING id, business_id, staff_id, service_id, client_id, start_time, end_time, status, created_at, updated_at`,
    [status, bookingId, businessId]
  );

  if (!result.rows[0]) {
    throw new HttpError(404, 'Booking not found');
  }
  return result.rows[0];
}
