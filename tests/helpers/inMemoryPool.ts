import crypto from 'crypto';
import type { Pool, PoolClient, QueryResult } from 'pg';

interface BusinessRow {
  id: string;
  name: string;
  business_type: string;
  business_code: string;
  timezone: string;
  created_at: string;
  updated_at: string;
}

interface UserRow {
  id: string;
  business_id: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: string;
  created_at: string;
  updated_at: string;
}

interface ServiceRow {
  id: string;
  business_id: string;
  name: string;
  duration_minutes: number;
  price_amount: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface StaffRow {
  id: string;
  business_id: string;
  full_name: string;
  role_title: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface StaffServiceRow {
  business_id: string;
  staff_id: string;
  service_id: string;
}

interface WorkingHourRow {
  id: string;
  business_id: string;
  staff_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_day_off: boolean;
}

/**
 * Lightweight in-memory PostgreSQL pool mock enforcing tenant scoping and unique constraints
 * for fast, deterministic multi-tenant HTTP isolation tests.
 */
export class InMemoryPool {
  public businesses: BusinessRow[] = [];
  public users: UserRow[] = [];
  public services: ServiceRow[] = [];
  public staff: StaffRow[] = [];
  public staffServices: StaffServiceRow[] = [];
  public workingHours: WorkingHourRow[] = [];

  async connect(): Promise<PoolClient> {
    const client = {
      query: (sql: string, params: unknown[] = []) => this.query(sql, params),
      release: () => undefined,
    };
    return client as unknown as PoolClient;
  }

  async query(rawSql: string, params: unknown[] = []): Promise<QueryResult> {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [], rowCount: 0 } as unknown as QueryResult;
    }

    if (sql === 'SELECT 1') {
      return { rows: [{ '?column?': 1 }], rowCount: 1 } as unknown as QueryResult;
    }

    // INSERT businesses
    if (sql.startsWith('INSERT INTO businesses')) {
      const [name, business_type, business_code, timezone] = params as [
        string,
        string,
        string,
        string,
      ];
      const now = new Date().toISOString();
      const row: BusinessRow = {
        id: crypto.randomUUID(),
        name,
        business_type,
        business_code,
        timezone,
        created_at: now,
        updated_at: now,
      };
      this.businesses.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

    // INSERT users
    if (sql.startsWith('INSERT INTO users')) {
      const [business_id, email, password_hash, full_name] = params as [
        string,
        string,
        string,
        string,
      ];
      if (this.users.some((u) => u.email === email)) {
        const err = new Error('duplicate key value violates unique constraint') as Error & {
          code: string;
        };
        err.code = '23505';
        throw err;
      }
      const now = new Date().toISOString();
      const row: UserRow = {
        id: crypto.randomUUID(),
        business_id,
        email,
        password_hash,
        full_name,
        role: 'owner',
        created_at: now,
        updated_at: now,
      };
      this.users.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

    // SELECT user + business on login
    if (sql.includes('FROM users u INNER JOIN businesses b')) {
      const [email] = params as [string];
      const user = this.users.find((u) => u.email === email);
      if (!user) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      const business = this.businesses.find((b) => b.id === user.business_id)!;
      return {
        rows: [
          {
            user_id: user.id,
            business_id: user.business_id,
            email: user.email,
            password_hash: user.password_hash,
            full_name: user.full_name,
            role: user.role,
            business_name: business.name,
            business_type: business.business_type,
            business_code: business.business_code,
            timezone: business.timezone,
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult;
    }

    // SERVICES
    if (sql.startsWith('SELECT id, business_id, name, duration_minutes, price_amount, is_active')) {
      if (sql.includes('WHERE id = $1 AND business_id = $2')) {
        const [id, businessId] = params as [string, string];
        const rows = this.services.filter((s) => s.id === id && s.business_id === businessId);
        return { rows, rowCount: rows.length } as unknown as QueryResult;
      }
      const [businessId] = params as [string];
      const rows = this.services.filter((s) => s.business_id === businessId);
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('SELECT id FROM services WHERE business_id = $1 AND id = ANY($2::uuid[])')) {
      const [businessId, ids] = params as [string, string[]];
      const rows = this.services
        .filter((s) => s.business_id === businessId && ids.includes(s.id))
        .map((s) => ({ id: s.id }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('INSERT INTO services')) {
      const [business_id, name, duration_minutes, price_amount, is_active] = params as [
        string,
        string,
        number,
        number,
        boolean,
      ];
      const now = new Date().toISOString();
      const row: ServiceRow = {
        id: crypto.randomUUID(),
        business_id,
        name,
        duration_minutes,
        price_amount: price_amount.toFixed(2),
        is_active,
        created_at: now,
        updated_at: now,
      };
      this.services.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.startsWith('UPDATE services SET')) {
      const businessId = params[params.length - 1] as string;
      const serviceId = params[params.length - 2] as string;
      const service = this.services.find(
        (s) => s.id === serviceId && s.business_id === businessId
      );
      if (!service) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      const setClause = sql.slice(sql.indexOf('SET ') + 4, sql.indexOf(' WHERE'));
      const assignments = setClause.split(',').map((part) => part.trim());
      assignments.forEach((assign) => {
        if (assign.startsWith('name = $')) {
          const idx = Number(assign.split('$')[1]) - 1;
          service.name = params[idx] as string;
        } else if (assign.startsWith('duration_minutes = $')) {
          const idx = Number(assign.split('$')[1]) - 1;
          service.duration_minutes = params[idx] as number;
        } else if (assign.startsWith('price_amount = $')) {
          const idx = Number(assign.split('$')[1]) - 1;
          service.price_amount = Number(params[idx]).toFixed(2);
        } else if (assign.startsWith('is_active = $')) {
          const idx = Number(assign.split('$')[1]) - 1;
          service.is_active = params[idx] as boolean;
        }
      });
      service.updated_at = new Date().toISOString();
      return { rows: [service], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.startsWith('DELETE FROM services WHERE id = $1 AND business_id = $2')) {
      const [id, businessId] = params as [string, string];
      const before = this.services.length;
      this.services = this.services.filter((s) => !(s.id === id && s.business_id === businessId));
      return { rows: [], rowCount: before - this.services.length } as unknown as QueryResult;
    }

    // STAFF
    if (sql.includes('FROM staff s LEFT JOIN staff_services ss')) {
      if (sql.includes('WHERE s.id = $1 AND s.business_id = $2')) {
        const [id, businessId] = params as [string, string];
        const rows = this.staff
          .filter((s) => s.id === id && s.business_id === businessId)
          .map((s) => ({
            ...s,
            service_ids: this.staffServices
              .filter((ss) => ss.staff_id === s.id && ss.business_id === businessId)
              .map((ss) => ss.service_id),
          }));
        return { rows, rowCount: rows.length } as unknown as QueryResult;
      }
      const [businessId] = params as [string];
      const rows = this.staff
        .filter((s) => s.business_id === businessId)
        .map((s) => ({
          ...s,
          service_ids: this.staffServices
            .filter((ss) => ss.staff_id === s.id && ss.business_id === businessId)
            .map((ss) => ss.service_id),
        }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql === 'SELECT id FROM staff WHERE id = $1 AND business_id = $2') {
      const [id, businessId] = params as [string, string];
      const rows = this.staff
        .filter((s) => s.id === id && s.business_id === businessId)
        .map((s) => ({ id: s.id }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('INSERT INTO staff (')) {
      const [business_id, full_name, role_title, phone, is_active] = params as [
        string,
        string,
        string | null,
        string | null,
        boolean,
      ];
      const now = new Date().toISOString();
      const row: StaffRow = {
        id: crypto.randomUUID(),
        business_id,
        full_name,
        role_title,
        phone,
        is_active,
        created_at: now,
        updated_at: now,
      };
      this.staff.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.startsWith('UPDATE staff SET')) {
      const businessId = params[params.length - 1] as string;
      const staffId = params[params.length - 2] as string;
      const member = this.staff.find((s) => s.id === staffId && s.business_id === businessId);
      if (!member) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      const setClause = sql.slice(sql.indexOf('SET ') + 4, sql.indexOf(' WHERE'));
      const assignments = setClause.split(',').map((part) => part.trim());
      assignments.forEach((assign) => {
        if (assign.startsWith('full_name = $')) {
          member.full_name = params[Number(assign.split('$')[1]) - 1] as string;
        } else if (assign.startsWith('role_title = $')) {
          member.role_title = params[Number(assign.split('$')[1]) - 1] as string | null;
        } else if (assign.startsWith('phone = $')) {
          member.phone = params[Number(assign.split('$')[1]) - 1] as string | null;
        } else if (assign.startsWith('is_active = $')) {
          member.is_active = params[Number(assign.split('$')[1]) - 1] as boolean;
        }
      });
      member.updated_at = new Date().toISOString();
      return { rows: [member], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.startsWith('DELETE FROM staff WHERE id = $1 AND business_id = $2')) {
      const [id, businessId] = params as [string, string];
      const before = this.staff.length;
      this.staff = this.staff.filter((s) => !(s.id === id && s.business_id === businessId));
      return { rows: [], rowCount: before - this.staff.length } as unknown as QueryResult;
    }

    // STAFF SERVICES
    if (sql.startsWith('DELETE FROM staff_services WHERE business_id = $1 AND staff_id = $2')) {
      const [businessId, staffId] = params as [string, string];
      this.staffServices = this.staffServices.filter(
        (ss) => !(ss.business_id === businessId && ss.staff_id === staffId)
      );
      return { rows: [], rowCount: 0 } as unknown as QueryResult;
    }

    if (sql.startsWith('INSERT INTO staff_services')) {
      const [business_id, staff_id, service_id] = params as [string, string, string];
      this.staffServices.push({ business_id, staff_id, service_id });
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // WORKING HOURS
    if (sql.startsWith('SELECT id, business_id, staff_id, day_of_week, start_time, end_time, is_day_off FROM working_hours')) {
      if (sql.includes('WHERE id = $1 AND business_id = $2')) {
        const [id, businessId] = params as [string, string];
        const rows = this.workingHours.filter((w) => w.id === id && w.business_id === businessId);
        return { rows, rowCount: rows.length } as unknown as QueryResult;
      }
      if (sql.includes('WHERE business_id = $1 AND staff_id = $2')) {
        const [businessId, staffId] = params as [string, string];
        const rows = this.workingHours.filter(
          (w) => w.business_id === businessId && w.staff_id === staffId
        );
        return { rows, rowCount: rows.length } as unknown as QueryResult;
      }
      const [businessId] = params as [string];
      const rows = this.workingHours.filter((w) => w.business_id === businessId);
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('INSERT INTO working_hours')) {
      const [business_id, staff_id, day_of_week, start_time, end_time, is_day_off] = params as [
        string,
        string,
        number,
        string,
        string,
        boolean,
      ];
      const existing = this.workingHours.find(
        (w) =>
          w.business_id === business_id &&
          w.staff_id === staff_id &&
          w.day_of_week === day_of_week
      );
      if (existing) {
        existing.start_time = start_time;
        existing.end_time = end_time;
        existing.is_day_off = is_day_off;
        return { rows: [existing], rowCount: 1 } as unknown as QueryResult;
      }
      const row: WorkingHourRow = {
        id: crypto.randomUUID(),
        business_id,
        staff_id,
        day_of_week,
        start_time,
        end_time,
        is_day_off,
      };
      this.workingHours.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.startsWith('UPDATE working_hours')) {
      const [day_of_week, start_time, end_time, is_day_off, id, business_id] = params as [
        number,
        string,
        string,
        boolean,
        string,
        string,
      ];
      const target = this.workingHours.find(
        (w) => w.id === id && w.business_id === business_id
      );
      if (!target) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      if (
        this.workingHours.some(
          (w) =>
            w.id !== id &&
            w.business_id === business_id &&
            w.staff_id === target.staff_id &&
            w.day_of_week === day_of_week
        )
      ) {
        const err = new Error('duplicate key') as Error & { code: string };
        err.code = '23505';
        throw err;
      }
      target.day_of_week = day_of_week;
      target.start_time = start_time;
      target.end_time = end_time;
      target.is_day_off = is_day_off;
      return { rows: [target], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.startsWith('DELETE FROM working_hours WHERE id = $1 AND business_id = $2')) {
      const [id, businessId] = params as [string, string];
      const before = this.workingHours.length;
      this.workingHours = this.workingHours.filter(
        (w) => !(w.id === id && w.business_id === businessId)
      );
      return { rows: [], rowCount: before - this.workingHours.length } as unknown as QueryResult;
    }

    throw new Error(`Unhandled SQL in InMemoryPool: ${sql}`);
  }
}

export function asPgPool(mockPool: InMemoryPool): Pool {
  return mockPool as unknown as Pool;
}
