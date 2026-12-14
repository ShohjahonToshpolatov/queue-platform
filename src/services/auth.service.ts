import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { Pool } from 'pg';
import { z } from 'zod';
import { loadConfig, requireJwtSecret } from '../config/env';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';

const SALT_ROUNDS = 12;

export const BUSINESS_TYPES = ['barbershop', 'salon', 'dental', 'other'] as const;

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const registerSchema = z
  .object({
    businessName: z.string().trim().min(2).max(150),
    businessType: z.enum(BUSINESS_TYPES),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default('Asia/Tashkent')
      .refine(isValidIanaTimezone, 'Invalid IANA timezone'),
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().max(255).transform((val) => val.toLowerCase()),
    password: z.string().min(8).max(128),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().email().max(255).transform((val) => val.toLowerCase()),
    password: z.string().min(1).max(128),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export interface AuthResponse {
  token: string;
  botUsername: string | null;
  user: {
    id: string;
    business_id: string | null;
    email: string;
    full_name: string;
    role: string;
  };
  business: {
    id: string;
    name: string;
    business_type: string;
    business_code: string;
    timezone: string;
    is_active?: boolean;
  } | null;
}

function generateBusinessCode(businessName: string): string {
  const slug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const suffix = crypto.randomBytes(3).toString('hex');
  return slug ? `${slug}-${suffix}` : `biz-${suffix}`;
}

function signAuthToken(userId: string, businessId: string | null, role: string): string {
  const secret = requireJwtSecret();
  const config = loadConfig();
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn as SignOptions['expiresIn'],
  };

  return jwt.sign(
    {
      user_id: userId,
      business_id: businessId,
      role,
    },
    secret,
    options
  );
}

/**
 * Registers a new business and its owner account atomically, returning a scoped JWT.
 */
export async function registerOwner(
  input: RegisterInput,
  dbPool: Pool = pool
): Promise<AuthResponse> {
  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const businessCode = generateBusinessCode(input.businessName);
  const client = await dbPool.connect();

  try {
    await client.query('BEGIN');

    const businessResult = await client.query<{
      id: string;
      name: string;
      business_type: string;
      business_code: string;
      timezone: string;
      is_active: boolean;
    }>(
      `INSERT INTO businesses (name, business_type, business_code, timezone)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, business_type, business_code, timezone, is_active`,
      [input.businessName, input.businessType, businessCode, input.timezone]
    );
    const business = businessResult.rows[0];

    const userResult = await client.query<{
      id: string;
      business_id: string;
      email: string;
      full_name: string;
      role: string;
    }>(
      `INSERT INTO users (business_id, email, password_hash, full_name, role)
       VALUES ($1, $2, $3, $4, 'owner')
       RETURNING id, business_id, email, full_name, role`,
      [business.id, input.email, passwordHash, input.fullName]
    );
    const user = userResult.rows[0];

    await client.query('COMMIT');

    const token = signAuthToken(user.id, user.business_id, user.role);
    return {
      token,
      botUsername: loadConfig().telegramBotUsername ?? null,
      user,
      business,
    };
  } catch (error: unknown) {
    await client.query('ROLLBACK');
    const pgError = error as { code?: string };
    if (pgError.code === '23505') {
      throw new HttpError(409, 'An account with this email already exists');
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Authenticates an owner, admin, or platform super_admin and issues a short-lived JWT.
 */
export async function loginOwner(
  input: LoginInput,
  dbPool: Pool = pool
): Promise<AuthResponse> {
  const result = await dbPool.query<{
    user_id: string;
    business_id: string | null;
    email: string;
    password_hash: string;
    full_name: string;
    role: string;
    business_name: string | null;
    business_type: string | null;
    business_code: string | null;
    timezone: string | null;
    business_is_active: boolean | null;
  }>(
    `SELECT
       u.id AS user_id,
       u.business_id,
       u.email,
       u.password_hash,
       u.full_name,
       u.role,
       b.name AS business_name,
       b.business_type,
       b.business_code,
       b.timezone,
       b.is_active AS business_is_active
     FROM users u
     LEFT JOIN businesses b ON b.id = u.business_id
     WHERE u.email = $1`,
    [input.email]
  );

  const row = result.rows[0];
  if (!row) {
    throw new HttpError(401, 'Invalid email or password');
  }

  const passwordMatches = await bcrypt.compare(input.password, row.password_hash);
  if (!passwordMatches) {
    throw new HttpError(401, 'Invalid email or password');
  }

  if (row.role !== 'super_admin' && row.business_is_active === false) {
    throw new HttpError(403, 'Business account is suspended');
  }

  const token = signAuthToken(row.user_id, row.business_id, row.role);

  return {
    token,
    botUsername: loadConfig().telegramBotUsername ?? null,
    user: {
      id: row.user_id,
      business_id: row.business_id,
      email: row.email,
      full_name: row.full_name,
      role: row.role,
    },
    business:
      row.business_id && row.business_name
        ? {
            id: row.business_id,
            name: row.business_name,
            business_type: row.business_type!,
            business_code: row.business_code!,
            timezone: row.timezone!,
            is_active: row.business_is_active ?? true,
          }
        : null,
  };
}
