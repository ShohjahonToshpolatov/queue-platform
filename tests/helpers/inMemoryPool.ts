import crypto from 'crypto';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { formatUtcInTimeZone } from '../../src/utils/time';

interface BusinessRow {
  id: string;
  name: string;
  business_type: string;
  business_code: string;
  timezone: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface UserRow {
  id: string;
  business_id: string | null;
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

interface ClientRow {
  id: string;
  business_id: string;
  telegram_id: number | null;
  full_name: string;
  phone: string;
  created_at: string;
  updated_at: string;
}

interface BookingRow {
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
}

/**
 * Lightweight in-memory PostgreSQL pool mock enforcing tenant scoping, unique constraints,
 * and booking overlap rules for deterministic tests.
 */
export class InMemoryPool {
  public businesses: BusinessRow[] = [];
  public users: UserRow[] = [];
  public services: ServiceRow[] = [];
  public staff: StaffRow[] = [];
  public staffServices: StaffServiceRow[] = [];
  public workingHours: WorkingHourRow[] = [];
  public clients: ClientRow[] = [];
  public bookings: BookingRow[] = [];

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

    // BUSINESSES
    if (sql === 'SELECT timezone FROM businesses WHERE id = $1') {
      const [id] = params as [string];
      const rows = this.businesses.filter((b) => b.id === id).map((b) => ({ timezone: b.timezone }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql === 'SELECT is_active FROM businesses WHERE id = $1') {
      const [id] = params as [string];
      const rows = this.businesses
        .filter((b) => b.id === id)
        .map((b) => ({ is_active: b.is_active }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('SELECT id, name, business_type, business_code, timezone, is_active FROM businesses WHERE id = $1')) {
      const [id] = params as [string];
      const rows = this.businesses.filter((b) => b.id === id);
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('SELECT id, name, business_type, business_code, timezone, is_active FROM businesses WHERE business_code = $1')) {
      const [code] = params as [string];
      const rows = this.businesses.filter((b) => b.business_code === code);
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.includes('FROM businesses b LEFT JOIN users u')) {
      const rows = this.businesses.map((b) => {
        const owner = this.users.find((u) => u.business_id === b.id && u.role === 'owner');
        return {
          id: b.id,
          name: b.name,
          business_type: b.business_type,
          business_code: b.business_code,
          timezone: b.timezone,
          is_active: b.is_active,
          created_at: b.created_at,
          owner_email: owner?.email ?? null,
          owner_name: owner?.full_name ?? null,
          staff_count: this.staff.filter((s) => s.business_id === b.id).length,
          services_count: this.services.filter((s) => s.business_id === b.id).length,
          bookings_count: this.bookings.filter((bk) => bk.business_id === b.id).length,
        };
      });
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('UPDATE businesses SET is_active = $1')) {
      const [isActive, id] = params as [boolean, string];
      const biz = this.businesses.find((b) => b.id === id);
      if (!biz) return { rows: [], rowCount: 0 } as unknown as QueryResult;
      biz.is_active = isActive;
      return { rows: [{ id: biz.id, is_active: biz.is_active }], rowCount: 1 } as unknown as QueryResult;
    }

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
        is_active: true,
        created_at: now,
        updated_at: now,
      };
      this.businesses.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

    // USERS
    if (sql === 'SELECT id FROM users WHERE email = $1') {
      const [email] = params as [string];
      const rows = this.users.filter((u) => u.email === email).map((u) => ({ id: u.id }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('INSERT INTO users (business_id, email, password_hash, full_name, role) VALUES (NULL')) {
      const [email, password_hash] = params as [string, string];
      const now = new Date().toISOString();
      const row: UserRow = {
        id: crypto.randomUUID(),
        business_id: null,
        email,
        password_hash,
        full_name: 'Platform Super Admin',
        role: 'super_admin',
        created_at: now,
        updated_at: now,
      };
      this.users.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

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

    if (sql.includes('FROM users u LEFT JOIN businesses b')) {
      const [email] = params as [string];
      const user = this.users.find((u) => u.email === email);
      if (!user) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      const business = user.business_id
        ? this.businesses.find((b) => b.id === user.business_id) ?? null
        : null;
      return {
        rows: [
          {
            user_id: user.id,
            business_id: user.business_id,
            email: user.email,
            password_hash: user.password_hash,
            full_name: user.full_name,
            role: user.role,
            business_name: business?.name ?? null,
            business_type: business?.business_type ?? null,
            business_code: business?.business_code ?? null,
            timezone: business?.timezone ?? null,
            business_is_active: business?.is_active ?? null,
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult;
    }

    // SERVICES
    if (sql.startsWith('SELECT id, name, duration_minutes, price_amount FROM services WHERE business_id = $1 AND is_active = TRUE')) {
      const [businessId] = params as [string];
      const rows = this.services
        .filter((s) => s.business_id === businessId && s.is_active)
        .map((s) => ({
          id: s.id,
          name: s.name,
          duration_minutes: s.duration_minutes,
          price_amount: s.price_amount,
        }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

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

    if (sql.startsWith('SELECT id, duration_minutes, is_active FROM services WHERE id = $1 AND business_id = $2')) {
      const [id, businessId] = params as [string, string];
      const rows = this.services
        .filter((s) => s.id === id && s.business_id === businessId)
        .map((s) => ({
          id: s.id,
          duration_minutes: s.duration_minutes,
          is_active: s.is_active,
        }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('SELECT s.duration_minutes, s.is_active FROM services s INNER JOIN staff_services ss')) {
      const [serviceId, businessId, staffId] = params as [string, string, string];
      const assigned = this.staffServices.some(
        (ss) =>
          ss.business_id === businessId &&
          ss.service_id === serviceId &&
          ss.staff_id === staffId
      );
      if (!assigned) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      const rows = this.services
        .filter((s) => s.id === serviceId && s.business_id === businessId)
        .map((s) => ({ duration_minutes: s.duration_minutes, is_active: s.is_active }));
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
          service.name = params[Number(assign.split('$')[1]) - 1] as string;
        } else if (assign.startsWith('duration_minutes = $')) {
          service.duration_minutes = params[Number(assign.split('$')[1]) - 1] as number;
        } else if (assign.startsWith('price_amount = $')) {
          service.price_amount = Number(params[Number(assign.split('$')[1]) - 1]).toFixed(2);
        } else if (assign.startsWith('is_active = $')) {
          service.is_active = params[Number(assign.split('$')[1]) - 1] as boolean;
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
    if (sql.startsWith('SELECT s.id, s.full_name, s.role_title FROM staff s INNER JOIN staff_services ss')) {
      const [businessId, serviceId] = params as [string, string];
      const assignedIds = new Set(
        this.staffServices
          .filter((ss) => ss.business_id === businessId && ss.service_id === serviceId)
          .map((ss) => ss.staff_id)
      );
      const rows = this.staff
        .filter((s) => s.business_id === businessId && s.is_active && assignedIds.has(s.id))
        .map((s) => ({ id: s.id, full_name: s.full_name, role_title: s.role_title }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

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

    if (
      sql === 'SELECT id FROM staff WHERE id = $1 AND business_id = $2' ||
      sql === 'SELECT id, is_active FROM staff WHERE id = $1 AND business_id = $2' ||
      sql === 'SELECT id, is_active FROM staff WHERE id = $1 AND business_id = $2 FOR UPDATE'
    ) {
      const [id, businessId] = params as [string, string];
      const rows = this.staff
        .filter((s) => s.id === id && s.business_id === businessId)
        .map((s) => ({ id: s.id, is_active: s.is_active }));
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
    if (sql.startsWith('SELECT 1 FROM staff_services WHERE business_id = $1 AND staff_id = $2 AND service_id = $3')) {
      const [businessId, staffId, serviceId] = params as [string, string, string];
      const exists = this.staffServices.some(
        (ss) =>
          ss.business_id === businessId &&
          ss.staff_id === staffId &&
          ss.service_id === serviceId
      );
      return { rows: exists ? [{ '?column?': 1 }] : [], rowCount: exists ? 1 : 0 } as unknown as QueryResult;
    }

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
    if (sql.startsWith('SELECT start_time, end_time, is_day_off FROM working_hours WHERE business_id = $1 AND staff_id = $2 AND day_of_week = $3')) {
      const [businessId, staffId, dayOfWeek] = params as [string, string, number];
      const rows = this.workingHours
        .filter(
          (w) =>
            w.business_id === businessId &&
            w.staff_id === staffId &&
            w.day_of_week === dayOfWeek
        )
        .map((w) => ({
          start_time: w.start_time,
          end_time: w.end_time,
          is_day_off: w.is_day_off,
        }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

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

    // CLIENTS
    if (sql.startsWith('INSERT INTO clients (business_id, telegram_id, full_name, phone) VALUES ($1, $2, $3, $4) ON CONFLICT')) {
      const [business_id, telegram_id, full_name, phone] = params as [
        string,
        number,
        string,
        string,
      ];
      const existing = this.clients.find(
        (c) => c.business_id === business_id && c.telegram_id === telegram_id
      );
      if (existing) {
        existing.full_name = full_name;
        existing.phone = phone;
        existing.updated_at = new Date().toISOString();
        return { rows: [{ id: existing.id }], rowCount: 1 } as unknown as QueryResult;
      }
      const now = new Date().toISOString();
      const row: ClientRow = {
        id: crypto.randomUUID(),
        business_id,
        telegram_id,
        full_name,
        phone,
        created_at: now,
        updated_at: now,
      };
      this.clients.push(row);
      return { rows: [{ id: row.id }], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.startsWith('SELECT id FROM clients WHERE business_id = $1 AND phone = $2 AND telegram_id IS NULL')) {
      const [business_id, phone] = params as [string, string];
      const rows = this.clients
        .filter((c) => c.business_id === business_id && c.phone === phone && c.telegram_id === null)
        .map((c) => ({ id: c.id }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('UPDATE clients SET full_name = $1')) {
      const [full_name, id, business_id] = params as [string, string, string];
      const c = this.clients.find((row) => row.id === id && row.business_id === business_id);
      if (c) {
        c.full_name = full_name;
      }
      return { rows: [], rowCount: c ? 1 : 0 } as unknown as QueryResult;
    }

    if (sql.startsWith('INSERT INTO clients (business_id, telegram_id, full_name, phone) VALUES ($1, NULL, $2, $3)')) {
      const [business_id, full_name, phone] = params as [string, string, string];
      const now = new Date().toISOString();
      const row: ClientRow = {
        id: crypto.randomUUID(),
        business_id,
        telegram_id: null,
        full_name,
        phone,
        created_at: now,
        updated_at: now,
      };
      this.clients.push(row);
      return { rows: [{ id: row.id }], rowCount: 1 } as unknown as QueryResult;
    }

    // BOOKINGS
    if (sql.startsWith('SELECT start_time, end_time, status FROM bookings')) {
      const [businessId, staffId, dayEndIso, dayStartIso] = params as [
        string,
        string,
        string,
        string,
      ];
      const dayEndMs = new Date(dayEndIso).getTime();
      const dayStartMs = new Date(dayStartIso).getTime();
      const rows = this.bookings.filter(
        (b) =>
          b.business_id === businessId &&
          b.staff_id === staffId &&
          (b.status === 'pending' || b.status === 'confirmed') &&
          new Date(b.start_time).getTime() < dayEndMs &&
          new Date(b.end_time).getTime() > dayStartMs
      );
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('SELECT id FROM bookings WHERE business_id = $1 AND staff_id = $2')) {
      const [businessId, staffId, endIso, startIso] = params as [
        string,
        string,
        string,
        string,
      ];
      const endMs = new Date(endIso).getTime();
      const startMs = new Date(startIso).getTime();
      const rows = this.bookings
        .filter(
          (b) =>
            b.business_id === businessId &&
            b.staff_id === staffId &&
            (b.status === 'pending' || b.status === 'confirmed') &&
            new Date(b.start_time).getTime() < endMs &&
            new Date(b.end_time).getTime() > startMs
        )
        .map((b) => ({ id: b.id }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('INSERT INTO bookings')) {
      const [business_id, staff_id, service_id, client_id, start_time, end_time, status] =
        params as [string, string, string, string, string, string, string];
      const startMs = new Date(start_time).getTime();
      const endMs = new Date(end_time).getTime();

      const conflict = this.bookings.some(
        (b) =>
          b.business_id === business_id &&
          b.staff_id === staff_id &&
          (b.status === 'pending' || b.status === 'confirmed') &&
          new Date(b.start_time).getTime() < endMs &&
          new Date(b.end_time).getTime() > startMs
      );
      if (conflict) {
        const err = new Error('exclusion constraint violation') as Error & { code: string };
        err.code = '23P01';
        throw err;
      }

      const now = new Date().toISOString();
      const row: BookingRow = {
        id: crypto.randomUUID(),
        business_id,
        staff_id,
        service_id,
        client_id,
        start_time,
        end_time,
        status,
        created_at: now,
        updated_at: now,
      };
      this.bookings.push(row);
      return { rows: [row], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.includes('FROM bookings b INNER JOIN businesses biz')) {
      const businessId = params[0] as string;
      const biz = this.businesses.find((b) => b.id === businessId);
      let rows = this.bookings.filter((b) => b.business_id === businessId);

      // Parse optional filter values based on SQL conditions
      let pIdx = 1;
      if (sql.includes('b.status = $')) {
        const status = params[pIdx++] as string;
        rows = rows.filter((b) => b.status === status);
      }
      if (sql.includes('b.staff_id = $')) {
        const staffId = params[pIdx++] as string;
        rows = rows.filter((b) => b.staff_id === staffId);
      }
      if (sql.includes('::date = $') && biz) {
        const dateFilter = params[pIdx++] as string;
        rows = rows.filter(
          (b) => formatUtcInTimeZone(new Date(b.start_time), biz.timezone).date === dateFilter
        );
      }

      const enriched = rows
        .map((b) => {
          const st = this.staff.find((s) => s.id === b.staff_id);
          const sv = this.services.find((s) => s.id === b.service_id);
          const cl = this.clients.find((c) => c.id === b.client_id);
          return {
            ...b,
            staff_name: st?.full_name,
            service_name: sv?.name,
            service_duration_minutes: sv?.duration_minutes,
            service_price_amount: sv?.price_amount,
            client_name: cl?.full_name,
            client_phone: cl?.phone,
          };
        })
        .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

      return { rows: enriched, rowCount: enriched.length } as unknown as QueryResult;
    }

    if (sql.startsWith('SELECT status FROM bookings WHERE id = $1')) {
      const [bookingId, businessId] = params as [string, string];
      const booking = this.bookings.find(
        (b) => b.id === bookingId && b.business_id === businessId
      );
      const rows = booking ? [{ status: booking.status }] : [];
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith('UPDATE bookings SET status = $1')) {
      const [status, bookingId, businessId] = params as [string, string, string];
      const booking = this.bookings.find(
        (b) => b.id === bookingId && b.business_id === businessId
      );
      if (!booking) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      booking.status = status;
      booking.updated_at = new Date().toISOString();
      return { rows: [booking], rowCount: 1 } as unknown as QueryResult;
    }

    if (sql.includes('FROM clients c LEFT JOIN bookings b')) {
      const businessId = params[0] as string;
      const search = params[1] ? String(params[1]).replace(/%/g, '').toLowerCase() : null;
      const rows = this.clients
        .filter((c) => c.business_id === businessId)
        .filter((c) =>
          search
            ? c.full_name.toLowerCase().includes(search) || c.phone.toLowerCase().includes(search)
            : true
        )
        .map((c) => {
          const bks = this.bookings.filter(
            (b) => b.client_id === c.id && b.business_id === businessId
          );
          const sorted = [...bks].sort(
            (a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime()
          );
          return {
            ...c,
            bookings_count: bks.length,
            last_booking_at: sorted[0]?.start_time ?? null,
          };
        });
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.includes('FROM bookings bk INNER JOIN clients cl')) {
      const telegramId = params[0] as number;
      const businessId = params[1] as string | undefined;
      const nowMs = Date.now();
      const rows = this.bookings
        .filter((bk) => {
          const cl = this.clients.find(
            (c) => c.id === bk.client_id && c.business_id === bk.business_id
          );
          return (
            cl?.telegram_id === telegramId &&
            (bk.status === 'pending' || bk.status === 'confirmed') &&
            new Date(bk.end_time).getTime() > nowMs &&
            (!businessId || bk.business_id === businessId)
          );
        })
        .map((bk) => {
          const biz = this.businesses.find((b) => b.id === bk.business_id)!;
          const sv = this.services.find((s) => s.id === bk.service_id)!;
          const st = this.staff.find((s) => s.id === bk.staff_id)!;
          return {
            id: bk.id,
            business_id: bk.business_id,
            business_name: biz.name,
            timezone: biz.timezone,
            service_name: sv.name,
            staff_name: st.full_name,
            start_time: bk.start_time,
            end_time: bk.end_time,
            status: bk.status,
          };
        });
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    if (sql.startsWith("UPDATE bookings bk SET status = 'cancelled'")) {
      const [bookingId, telegramId] = params as [string, number];
      const bk = this.bookings.find((b) => b.id === bookingId);
      if (!bk) return { rows: [], rowCount: 0 } as unknown as QueryResult;
      const cl = this.clients.find(
        (c) => c.id === bk.client_id && c.business_id === bk.business_id
      );
      if (cl?.telegram_id !== telegramId || (bk.status !== 'pending' && bk.status !== 'confirmed')) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      bk.status = 'cancelled';
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    throw new Error(`Unhandled SQL in InMemoryPool: ${sql}`);
  }
}

export function asPgPool(mockPool: InMemoryPool): Pool {
  return mockPool as unknown as Pool;
}
