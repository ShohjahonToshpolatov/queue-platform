import { Pool } from 'pg';
import { z } from 'zod';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';

export const createStaffSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    roleTitle: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    isActive: z.boolean().optional().default(true),
    serviceIds: z.array(z.string().uuid()).optional(),
  })
  .strict();

export const updateStaffSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    roleTitle: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const assignStaffServicesSchema = z
  .object({
    serviceIds: z.array(z.string().uuid()),
  })
  .strict();

export interface StaffRecord {
  id: string;
  business_id: string;
  full_name: string;
  role_title: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  service_ids?: string[];
}

export async function listStaff(
  businessId: string,
  dbPool: Pool = pool
): Promise<StaffRecord[]> {
  const result = await dbPool.query<StaffRecord>(
    `SELECT
       s.id,
       s.business_id,
       s.full_name,
       s.role_title,
       s.phone,
       s.is_active,
       s.created_at,
       s.updated_at,
       COALESCE(
         ARRAY_AGG(ss.service_id) FILTER (WHERE ss.service_id IS NOT NULL),
         '{}'
       ) AS service_ids
     FROM staff s
     LEFT JOIN staff_services ss
       ON ss.staff_id = s.id AND ss.business_id = s.business_id
     WHERE s.business_id = $1
     GROUP BY s.id
     ORDER BY s.created_at DESC`,
    [businessId]
  );
  return result.rows;
}

export async function getStaffById(
  businessId: string,
  staffId: string,
  dbPool: Pool = pool
): Promise<StaffRecord> {
  const result = await dbPool.query<StaffRecord>(
    `SELECT
       s.id,
       s.business_id,
       s.full_name,
       s.role_title,
       s.phone,
       s.is_active,
       s.created_at,
       s.updated_at,
       COALESCE(
         ARRAY_AGG(ss.service_id) FILTER (WHERE ss.service_id IS NOT NULL),
         '{}'
       ) AS service_ids
     FROM staff s
     LEFT JOIN staff_services ss
       ON ss.staff_id = s.id AND ss.business_id = s.business_id
     WHERE s.id = $1 AND s.business_id = $2
     GROUP BY s.id`,
    [staffId, businessId]
  );
  if (!result.rows[0]) {
    throw new HttpError(404, 'Staff member not found');
  }
  return result.rows[0];
}

export async function createStaff(
  businessId: string,
  input: z.infer<typeof createStaffSchema>,
  dbPool: Pool = pool
): Promise<StaffRecord> {
  const client = await dbPool.connect();

  try {
    await client.query('BEGIN');

    const staffResult = await client.query<StaffRecord>(
      `INSERT INTO staff (business_id, full_name, role_title, phone, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, business_id, full_name, role_title, phone, is_active, created_at, updated_at`,
      [
        businessId,
        input.fullName,
        input.roleTitle ?? null,
        input.phone ?? null,
        input.isActive,
      ]
    );
    const created = staffResult.rows[0];

    const uniqueServiceIds = [...new Set(input.serviceIds ?? [])];
    if (uniqueServiceIds.length > 0) {
      const validServices = await client.query<{ id: string }>(
        `SELECT id FROM services WHERE business_id = $1 AND id = ANY($2::uuid[])`,
        [businessId, uniqueServiceIds]
      );
      if (validServices.rows.length !== uniqueServiceIds.length) {
        throw new HttpError(404, 'One or more services not found');
      }

      for (const serviceId of uniqueServiceIds) {
        await client.query(
          `INSERT INTO staff_services (business_id, staff_id, service_id)
           VALUES ($1, $2, $3)`,
          [businessId, created.id, serviceId]
        );
      }
    }

    await client.query('COMMIT');
    return { ...created, service_ids: uniqueServiceIds };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function updateStaff(
  businessId: string,
  staffId: string,
  input: z.infer<typeof updateStaffSchema>,
  dbPool: Pool = pool
): Promise<StaffRecord> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let index = 1;

  if (input.fullName !== undefined) {
    fields.push(`full_name = $${index++}`);
    values.push(input.fullName);
  }
  if (input.roleTitle !== undefined) {
    fields.push(`role_title = $${index++}`);
    values.push(input.roleTitle);
  }
  if (input.phone !== undefined) {
    fields.push(`phone = $${index++}`);
    values.push(input.phone);
  }
  if (input.isActive !== undefined) {
    fields.push(`is_active = $${index++}`);
    values.push(input.isActive);
  }

  fields.push('updated_at = NOW()');
  values.push(staffId, businessId);

  const result = await dbPool.query<StaffRecord>(
    `UPDATE staff
     SET ${fields.join(', ')}
     WHERE id = $${index++} AND business_id = $${index}
     RETURNING id, business_id, full_name, role_title, phone, is_active, created_at, updated_at`,
    values
  );

  if (!result.rows[0]) {
    throw new HttpError(404, 'Staff member not found');
  }
  return result.rows[0];
}

export async function assignStaffServices(
  businessId: string,
  staffId: string,
  serviceIds: string[],
  dbPool: Pool = pool
): Promise<StaffRecord> {
  const uniqueServiceIds = [...new Set(serviceIds)];
  const client = await dbPool.connect();

  try {
    await client.query('BEGIN');

    const staffCheck = await client.query<{ id: string }>(
      'SELECT id FROM staff WHERE id = $1 AND business_id = $2',
      [staffId, businessId]
    );
    if (!staffCheck.rows[0]) {
      throw new HttpError(404, 'Staff member not found');
    }

    if (uniqueServiceIds.length > 0) {
      const validServices = await client.query<{ id: string }>(
        'SELECT id FROM services WHERE business_id = $1 AND id = ANY($2::uuid[])',
        [businessId, uniqueServiceIds]
      );
      if (validServices.rows.length !== uniqueServiceIds.length) {
        throw new HttpError(404, 'One or more services not found');
      }
    }

    await client.query(
      'DELETE FROM staff_services WHERE business_id = $1 AND staff_id = $2',
      [businessId, staffId]
    );

    for (const serviceId of uniqueServiceIds) {
      await client.query(
        `INSERT INTO staff_services (business_id, staff_id, service_id)
         VALUES ($1, $2, $3)`,
        [businessId, staffId, serviceId]
      );
    }

    await client.query('COMMIT');
    return getStaffById(businessId, staffId, dbPool);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteStaff(
  businessId: string,
  staffId: string,
  dbPool: Pool = pool
): Promise<void> {
  try {
    const result = await dbPool.query(
      'DELETE FROM staff WHERE id = $1 AND business_id = $2',
      [staffId, businessId]
    );
    if ((result.rowCount ?? 0) === 0) {
      throw new HttpError(404, 'Staff member not found');
    }
  } catch (error: unknown) {
    const pgError = error as { code?: string };
    if (pgError.code === '23503') {
      throw new HttpError(
        409,
        'Cannot delete staff member with existing bookings; deactivate them instead'
      );
    }
    throw error;
  }
}
