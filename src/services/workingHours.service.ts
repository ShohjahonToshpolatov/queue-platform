import { Pool } from 'pg';
import { z } from 'zod';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';

const timeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Time must be in HH:MM or HH:MM:SS format');

function timeToSeconds(time: string): number {
  const parts = time.split(':').map(Number);
  return parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
}

export const upsertWorkingHourSchema = z
  .object({
    staffId: z.string().uuid(),
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: timeStringSchema,
    endTime: timeStringSchema,
    isDayOff: z.boolean().optional().default(false),
  })
  .strict()
  .refine((data) => timeToSeconds(data.endTime) > timeToSeconds(data.startTime), {
    message: 'endTime must be after startTime',
  });

export const updateWorkingHourSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6).optional(),
    startTime: timeStringSchema.optional(),
    endTime: timeStringSchema.optional(),
    isDayOff: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const bulkWorkingHoursSchema = z
  .object({
    staffId: z.string().uuid(),
    days: z
      .array(
        z
          .object({
            dayOfWeek: z.number().int().min(0).max(6),
            startTime: timeStringSchema,
            endTime: timeStringSchema,
            isDayOff: z.boolean().default(false),
          })
          .strict()
          .refine((d) => timeToSeconds(d.endTime) > timeToSeconds(d.startTime), {
            message: 'endTime must be after startTime',
          })
      )
      .min(1)
      .max(7),
  })
  .strict();

export interface WorkingHourRecord {
  id: string;
  business_id: string;
  staff_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_day_off: boolean;
}

export async function listWorkingHours(
  businessId: string,
  staffId?: string,
  dbPool: Pool = pool
): Promise<WorkingHourRecord[]> {
  if (staffId) {
    const staffCheck = await dbPool.query(
      'SELECT id FROM staff WHERE id = $1 AND business_id = $2',
      [staffId, businessId]
    );
    if (!staffCheck.rows[0]) {
      throw new HttpError(404, 'Staff member not found');
    }

    const result = await dbPool.query<WorkingHourRecord>(
      `SELECT id, business_id, staff_id, day_of_week, start_time, end_time, is_day_off
       FROM working_hours
       WHERE business_id = $1 AND staff_id = $2
       ORDER BY day_of_week ASC`,
      [businessId, staffId]
    );
    return result.rows;
  }

  const result = await dbPool.query<WorkingHourRecord>(
    `SELECT id, business_id, staff_id, day_of_week, start_time, end_time, is_day_off
     FROM working_hours
     WHERE business_id = $1
     ORDER BY staff_id ASC, day_of_week ASC`,
    [businessId]
  );
  return result.rows;
}

export async function getWorkingHourById(
  businessId: string,
  workingHourId: string,
  dbPool: Pool = pool
): Promise<WorkingHourRecord> {
  const result = await dbPool.query<WorkingHourRecord>(
    `SELECT id, business_id, staff_id, day_of_week, start_time, end_time, is_day_off
     FROM working_hours
     WHERE id = $1 AND business_id = $2`,
    [workingHourId, businessId]
  );
  if (!result.rows[0]) {
    throw new HttpError(404, 'Working hour not found');
  }
  return result.rows[0];
}

export async function upsertWorkingHour(
  businessId: string,
  input: z.infer<typeof upsertWorkingHourSchema>,
  dbPool: Pool = pool
): Promise<WorkingHourRecord> {
  const staffCheck = await dbPool.query(
    'SELECT id FROM staff WHERE id = $1 AND business_id = $2',
    [input.staffId, businessId]
  );
  if (!staffCheck.rows[0]) {
    throw new HttpError(404, 'Staff member not found');
  }

  const result = await dbPool.query<WorkingHourRecord>(
    `INSERT INTO working_hours (business_id, staff_id, day_of_week, start_time, end_time, is_day_off)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (business_id, staff_id, day_of_week)
     DO UPDATE SET
       start_time = EXCLUDED.start_time,
       end_time = EXCLUDED.end_time,
       is_day_off = EXCLUDED.is_day_off
     RETURNING id, business_id, staff_id, day_of_week, start_time, end_time, is_day_off`,
    [
      businessId,
      input.staffId,
      input.dayOfWeek,
      input.startTime,
      input.endTime,
      input.isDayOff,
    ]
  );
  return result.rows[0];
}

export async function updateWorkingHour(
  businessId: string,
  workingHourId: string,
  input: z.infer<typeof updateWorkingHourSchema>,
  dbPool: Pool = pool
): Promise<WorkingHourRecord> {
  const existing = await getWorkingHourById(businessId, workingHourId, dbPool);
  const nextStart = input.startTime ?? existing.start_time;
  const nextEnd = input.endTime ?? existing.end_time;

  if (timeToSeconds(nextEnd) <= timeToSeconds(nextStart)) {
    throw new HttpError(400, 'endTime must be after startTime');
  }

  try {
    const result = await dbPool.query<WorkingHourRecord>(
      `UPDATE working_hours
       SET day_of_week = $1, start_time = $2, end_time = $3, is_day_off = $4
       WHERE id = $5 AND business_id = $6
       RETURNING id, business_id, staff_id, day_of_week, start_time, end_time, is_day_off`,
      [
        input.dayOfWeek ?? existing.day_of_week,
        nextStart,
        nextEnd,
        input.isDayOff ?? existing.is_day_off,
        workingHourId,
        businessId,
      ]
    );
    if (!result.rows[0]) {
      throw new HttpError(404, 'Working hour not found');
    }
    return result.rows[0];
  } catch (error: unknown) {
    const pgError = error as { code?: string };
    if (pgError.code === '23505') {
      throw new HttpError(409, 'Working hour already exists for this staff member and day');
    }
    throw error;
  }
}

export async function deleteWorkingHour(
  businessId: string,
  workingHourId: string,
  dbPool: Pool = pool
): Promise<void> {
  const result = await dbPool.query(
    'DELETE FROM working_hours WHERE id = $1 AND business_id = $2',
    [workingHourId, businessId]
  );
  if ((result.rowCount ?? 0) === 0) {
    throw new HttpError(404, 'Working hour not found');
  }
}

/**
 * Replaces/upserts multiple weekly working hour rows for a single staff member atomically.
 */
export async function bulkUpsertWorkingHours(
  businessId: string,
  input: z.infer<typeof bulkWorkingHoursSchema>,
  dbPool: Pool = pool
): Promise<WorkingHourRecord[]> {
  const staffCheck = await dbPool.query(
    'SELECT id FROM staff WHERE id = $1 AND business_id = $2',
    [input.staffId, businessId]
  );
  if (!staffCheck.rows[0]) {
    throw new HttpError(404, 'Staff member not found');
  }

  const client = await dbPool.connect();
  const saved: WorkingHourRecord[] = [];
  try {
    await client.query('BEGIN');
    for (const day of input.days) {
      const res = await client.query<WorkingHourRecord>(
        `INSERT INTO working_hours (business_id, staff_id, day_of_week, start_time, end_time, is_day_off)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (business_id, staff_id, day_of_week)
         DO UPDATE SET
           start_time = EXCLUDED.start_time,
           end_time = EXCLUDED.end_time,
           is_day_off = EXCLUDED.is_day_off
         RETURNING id, business_id, staff_id, day_of_week, start_time, end_time, is_day_off`,
        [businessId, input.staffId, day.dayOfWeek, day.startTime, day.endTime, day.isDayOff]
      );
      saved.push(res.rows[0]);
    }
    await client.query('COMMIT');
    return saved.sort((a, b) => a.day_of_week - b.day_of_week);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
