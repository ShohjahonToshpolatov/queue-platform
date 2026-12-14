import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { loadConfig } from '../config/env';
import { pool } from './pool';

/**
 * Seeds the platform super_admin account from .env if SUPER_ADMIN_EMAIL and
 * SUPER_ADMIN_PASSWORD are configured and not yet present in the database.
 */
export async function ensureSuperAdminFromEnv(dbPool: Pool = pool): Promise<boolean> {
  const config = loadConfig();
  if (!config.superAdminEmail || !config.superAdminPassword) {
    return false;
  }

  const email = config.superAdminEmail.trim().toLowerCase();
  const existing = await dbPool.query<{ id: string }>(
    'SELECT id FROM users WHERE email = $1',
    [email]
  );

  if (existing.rows[0]) {
    return false;
  }

  const passwordHash = await bcrypt.hash(config.superAdminPassword, 12);
  await dbPool.query(
    `INSERT INTO users (business_id, email, password_hash, full_name, role)
     VALUES (NULL, $1, $2, 'Platform Super Admin', 'super_admin')`,
    [email, passwordHash]
  );
  return true;
}

if (require.main === module) {
  ensureSuperAdminFromEnv()
    .then((created) => {
      console.log(
        created
          ? 'Created super_admin account from .env'
          : 'Super admin already exists or SUPER_ADMIN_EMAIL/PASSWORD not set'
      );
      return pool.end();
    })
    .catch((err) => {
      console.error('Failed to seed super admin:', err);
      process.exitCode = 1;
      return pool.end();
    });
}
