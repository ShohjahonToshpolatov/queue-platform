import { Pool } from 'pg';
import { z } from 'zod';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';

export const createServiceSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    durationMinutes: z.number().int().min(1).max(480),
    priceAmount: z.number().min(0).max(1000000000),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    durationMinutes: z.number().int().min(1).max(480).optional(),
    priceAmount: z.number().min(0).max(1000000000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export interface ServiceRecord {
  id: string;
  business_id: string;
  name: string;
  duration_minutes: number;
  price_amount: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export async function listServices(
  businessId: string,
  dbPool: Pool = pool
): Promise<ServiceRecord[]> {
  const result = await dbPool.query<ServiceRecord>(
    `SELECT id, business_id, name, duration_minutes, price_amount, is_active, created_at, updated_at
     FROM services
     WHERE business_id = $1
     ORDER BY created_at DESC`,
    [businessId]
  );
  return result.rows;
}

export async function getServiceById(
  businessId: string,
  serviceId: string,
  dbPool: Pool = pool
): Promise<ServiceRecord> {
  const result = await dbPool.query<ServiceRecord>(
    `SELECT id, business_id, name, duration_minutes, price_amount, is_active, created_at, updated_at
     FROM services
     WHERE id = $1 AND business_id = $2`,
    [serviceId, businessId]
  );
  if (!result.rows[0]) {
    throw new HttpError(404, 'Service not found');
  }
  return result.rows[0];
}

export async function createService(
  businessId: string,
  input: z.infer<typeof createServiceSchema>,
  dbPool: Pool = pool
): Promise<ServiceRecord> {
  const result = await dbPool.query<ServiceRecord>(
    `INSERT INTO services (business_id, name, duration_minutes, price_amount, is_active)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, business_id, name, duration_minutes, price_amount, is_active, created_at, updated_at`,
    [businessId, input.name, input.durationMinutes, input.priceAmount, input.isActive]
  );
  return result.rows[0];
}

export async function updateService(
  businessId: string,
  serviceId: string,
  input: z.infer<typeof updateServiceSchema>,
  dbPool: Pool = pool
): Promise<ServiceRecord> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let index = 1;

  if (input.name !== undefined) {
    fields.push(`name = $${index++}`);
    values.push(input.name);
  }
  if (input.durationMinutes !== undefined) {
    fields.push(`duration_minutes = $${index++}`);
    values.push(input.durationMinutes);
  }
  if (input.priceAmount !== undefined) {
    fields.push(`price_amount = $${index++}`);
    values.push(input.priceAmount);
  }
  if (input.isActive !== undefined) {
    fields.push(`is_active = $${index++}`);
    values.push(input.isActive);
  }

  fields.push('updated_at = NOW()');
  values.push(serviceId, businessId);

  const result = await dbPool.query<ServiceRecord>(
    `UPDATE services
     SET ${fields.join(', ')}
     WHERE id = $${index++} AND business_id = $${index}
     RETURNING id, business_id, name, duration_minutes, price_amount, is_active, created_at, updated_at`,
    values
  );

  if (!result.rows[0]) {
    throw new HttpError(404, 'Service not found');
  }
  return result.rows[0];
}

export async function deleteService(
  businessId: string,
  serviceId: string,
  dbPool: Pool = pool
): Promise<void> {
  try {
    const result = await dbPool.query(
      'DELETE FROM services WHERE id = $1 AND business_id = $2',
      [serviceId, businessId]
    );
    if ((result.rowCount ?? 0) === 0) {
      throw new HttpError(404, 'Service not found');
    }
  } catch (error: unknown) {
    const pgError = error as { code?: string };
    if (pgError.code === '23503') {
      throw new HttpError(
        409,
        'Cannot delete service with existing bookings; deactivate it instead'
      );
    }
    throw error;
  }
}
