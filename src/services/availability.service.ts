import { Pool } from 'pg';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';
import {
  formatUtcInTimeZone,
  localDateTimeToUtc,
  parseCalendarDate,
} from '../utils/time';

export interface AvailableSlot {
  startTime: string;
  endTime: string;
  localStart: string;
  localEnd: string;
}

export interface WorkingWindow {
  start_time: string;
  end_time: string;
  is_day_off: boolean;
}

export interface BookingInterval {
  start_time: Date | string;
  end_time: Date | string;
  status: string;
}

export interface ComputeSlotsInput {
  date: string;
  timezone: string;
  workingHour: WorkingWindow | null;
  durationMinutes: number;
  existingBookings: BookingInterval[];
  now?: Date;
  slotStepMinutes?: number;
}

/**
 * Pure slot generator: computes non-overlapping available time intervals within a staff
 * member's working hours for a specific date and service duration.
 */
export function computeAvailableSlots(input: ComputeSlotsInput): AvailableSlot[] {
  const { date, timezone, workingHour, durationMinutes, existingBookings } = input;
  if (!workingHour || workingHour.is_day_off) {
    return [];
  }

  const nowMs = (input.now ?? new Date()).getTime();
  const durationMs = durationMinutes * 60_000;
  const stepMs = Math.max(5, input.slotStepMinutes ?? durationMinutes) * 60_000;

  const shiftStart = localDateTimeToUtc(date, workingHour.start_time, timezone).getTime();
  const shiftEnd = localDateTimeToUtc(date, workingHour.end_time, timezone).getTime();

  const activeBookings = existingBookings
    .filter((b) => b.status === 'pending' || b.status === 'confirmed')
    .map((b) => ({
      startMs: new Date(b.start_time).getTime(),
      endMs: new Date(b.end_time).getTime(),
    }));

  const slots: AvailableSlot[] = [];

  for (let cursor = shiftStart; cursor + durationMs <= shiftEnd; cursor += stepMs) {
    const slotEnd = cursor + durationMs;

    if (cursor <= nowMs) {
      continue;
    }

    const overlaps = activeBookings.some(
      (booking) => cursor < booking.endMs && slotEnd > booking.startMs
    );
    if (overlaps) {
      continue;
    }

    const startDate = new Date(cursor);
    const endDate = new Date(slotEnd);
    slots.push({
      startTime: startDate.toISOString(),
      endTime: endDate.toISOString(),
      localStart: formatUtcInTimeZone(startDate, timezone).time,
      localEnd: formatUtcInTimeZone(endDate, timezone).time,
    });
  }

  return slots;
}

export interface AvailabilityQuery {
  businessId: string;
  staffId: string;
  serviceId: string;
  date: string;
  now?: Date;
}

/**
 * Loads business timezone, service duration, staff working hours, and active bookings
 * from PostgreSQL (strictly filtered by business_id) and returns available slots.
 */
export async function getAvailableSlots(
  query: AvailabilityQuery,
  dbPool: Pool = pool
): Promise<AvailableSlot[]> {
  let dayOfWeek: number;
  try {
    dayOfWeek = parseCalendarDate(query.date).dayOfWeek;
  } catch {
    throw new HttpError(400, 'Invalid date; expected YYYY-MM-DD');
  }

  const businessRes = await dbPool.query<{ timezone: string }>(
    'SELECT timezone FROM businesses WHERE id = $1',
    [query.businessId]
  );
  const business = businessRes.rows[0];
  if (!business) {
    throw new HttpError(404, 'Business not found');
  }

  const staffRes = await dbPool.query<{ id: string; is_active: boolean }>(
    'SELECT id, is_active FROM staff WHERE id = $1 AND business_id = $2',
    [query.staffId, query.businessId]
  );
  const staffMember = staffRes.rows[0];
  if (!staffMember) {
    throw new HttpError(404, 'Staff member not found');
  }
  if (!staffMember.is_active) {
    return [];
  }

  const serviceRes = await dbPool.query<{ duration_minutes: number; is_active: boolean }>(
    `SELECT s.duration_minutes, s.is_active
     FROM services s
     INNER JOIN staff_services ss
       ON ss.service_id = s.id AND ss.business_id = s.business_id
     WHERE s.id = $1 AND s.business_id = $2 AND ss.staff_id = $3`,
    [query.serviceId, query.businessId, query.staffId]
  );
  const service = serviceRes.rows[0];
  if (!service) {
    throw new HttpError(404, 'Service not available for this staff member');
  }
  if (!service.is_active) {
    return [];
  }

  const workingHourRes = await dbPool.query<WorkingWindow>(
    `SELECT start_time, end_time, is_day_off
     FROM working_hours
     WHERE business_id = $1 AND staff_id = $2 AND day_of_week = $3`,
    [query.businessId, query.staffId, dayOfWeek]
  );
  const workingHour = workingHourRes.rows[0] ?? null;
  if (!workingHour || workingHour.is_day_off) {
    return [];
  }

  const dayStartUtc = localDateTimeToUtc(query.date, '00:00:00', business.timezone);
  const dayEndUtc = new Date(dayStartUtc.getTime() + 24 * 60 * 60_000);

  const bookingsRes = await dbPool.query<BookingInterval>(
    `SELECT start_time, end_time, status
     FROM bookings
     WHERE business_id = $1
       AND staff_id = $2
       AND status IN ('pending', 'confirmed')
       AND start_time < $3
       AND end_time > $4`,
    [query.businessId, query.staffId, dayEndUtc.toISOString(), dayStartUtc.toISOString()]
  );

  return computeAvailableSlots({
    date: query.date,
    timezone: business.timezone,
    workingHour,
    durationMinutes: service.duration_minutes,
    existingBookings: bookingsRes.rows,
    now: query.now,
  });
}
