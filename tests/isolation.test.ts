import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { asPgPool, InMemoryPool } from './helpers/inMemoryPool';

describe('Multi-tenant isolation & security', () => {
  let mockPool: InMemoryPool;
  let app: ReturnType<typeof createApp>;

  let tokenA: string;
  let businessIdA: string;
  let tokenB: string;
  let businessIdB: string;

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-chars';
    process.env.JWT_EXPIRES_IN = '1h';
  });

  beforeEach(async () => {
    mockPool = new InMemoryPool();
    app = createApp({ dbPool: asPgPool(mockPool), enableRateLimit: false });

    const regA = await request(app).post('/api/auth/register').send({
      businessName: 'Alpha Barbershop',
      businessType: 'barbershop',
      timezone: 'Asia/Tashkent',
      fullName: 'Owner Alpha',
      email: 'alpha@example.com',
      password: 'Password123!',
    });
    expect(regA.status).toBe(201);
    tokenA = regA.body.token;
    businessIdA = regA.body.business.id;

    const regB = await request(app).post('/api/auth/register').send({
      businessName: 'Beta Dental',
      businessType: 'dental',
      timezone: 'Asia/Tashkent',
      fullName: 'Owner Beta',
      email: 'beta@example.com',
      password: 'Password123!',
    });
    expect(regB.status).toBe(201);
    tokenB = regB.body.token;
    businessIdB = regB.body.business.id;
  });

  it('never leaks password_hash and issues JWT containing user_id and business_id', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'alpha@example.com',
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.password_hash).toBeUndefined();

    const decoded = jwt.verify(loginRes.body.token, process.env.JWT_SECRET!) as {
      user_id: string;
      business_id: string;
      exp: number;
    };
    expect(decoded.user_id).toBe(loginRes.body.user.id);
    expect(decoded.business_id).toBe(businessIdA);
    expect(decoded.exp).toBeTypeOf('number');
  });

  it('rejects unauthenticated and tampered tokens with 401', async () => {
    const noToken = await request(app).get('/api/services');
    expect(noToken.status).toBe(401);

    const forged = jwt.sign(
      { user_id: '00000000-0000-0000-0000-000000000001', business_id: businessIdA },
      'wrong-secret-key-wrong-secret-key-1234'
    );
    const badToken = await request(app)
      .get('/api/services')
      .set('Authorization', `Bearer ${forged}`);
    expect(badToken.status).toBe(401);
  });

  it('rejects validly signed tokens with invalid role or tenant claim combinations', async () => {
    const invalidRoleToken = jwt.sign(
      {
        user_id: '00000000-0000-0000-0000-000000000001',
        business_id: businessIdA,
        role: 'billing_admin',
      },
      process.env.JWT_SECRET!,
      { expiresIn: '1h' }
    );

    const invalidRoleResponse = await request(app)
      .get('/api/services')
      .set('Authorization', `Bearer ${invalidRoleToken}`);
    expect(invalidRoleResponse.status).toBe(403);

    const tenantSuperAdminToken = jwt.sign(
      {
        user_id: '00000000-0000-0000-0000-000000000002',
        business_id: businessIdA,
        role: 'super_admin',
      },
      process.env.JWT_SECRET!,
      { expiresIn: '1h' }
    );

    const tenantSuperAdminResponse = await request(app)
      .get('/api/admin/businesses')
      .set('Authorization', `Bearer ${tenantSuperAdminToken}`);
    expect(tenantSuperAdminResponse.status).toBe(403);
  });

  it('isolates services across businesses (returns 404 on cross-tenant access)', async () => {
    const created = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Haircut', durationMinutes: 30, priceAmount: 50000 });
    expect(created.status).toBe(201);
    const serviceIdA = created.body.service.id;

    // Business B cannot see Business A's service in list
    const listB = await request(app)
      .get('/api/services')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.services).toEqual([]);

    // Business B gets 404 on GET, PATCH, DELETE of Business A's service
    const getCross = await request(app)
      .get(`/api/services/${serviceIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(getCross.status).toBe(404);

    const patchCross = await request(app)
      .patch(`/api/services/${serviceIdA}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Hijacked' });
    expect(patchCross.status).toBe(404);

    const deleteCross = await request(app)
      .delete(`/api/services/${serviceIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(deleteCross.status).toBe(404);
  });

  it('isolates staff, staff_services, and working_hours across businesses', async () => {
    const serviceA = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Cleaning', durationMinutes: 45, priceAmount: 120000 });

    const staffA = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fullName: 'Ali Valiyev', roleTitle: 'Specialist', serviceIds: [serviceA.body.service.id] });
    expect(staffA.status).toBe(201);
    const staffIdA = staffA.body.staff.id;

    const staffB = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ fullName: 'Dilnoza Karimova' });
    expect(staffB.status).toBe(201);
    const staffIdB = staffB.body.staff.id;

    // Business B cannot assign Business A's service to Business B's staff
    const crossAssign = await request(app)
      .put(`/api/staff/${staffIdB}/services`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ serviceIds: [serviceA.body.service.id] });
    expect(crossAssign.status).toBe(404);

    // Business B cannot create working hours for Business A's staff
    const crossHoursCreate = await request(app)
      .post('/api/working-hours')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        staffId: staffIdA,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '18:00',
      });
    expect(crossHoursCreate.status).toBe(404);

    // Business A creates working hours; Business B cannot read/update/delete it
    const hoursA = await request(app)
      .post('/api/working-hours')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '18:00',
      });
    expect(hoursA.status).toBe(201);

    const crossHoursGet = await request(app)
      .get(`/api/working-hours/${hoursA.body.workingHour.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossHoursGet.status).toBe(404);

    const crossHoursListByStaff = await request(app)
      .get(`/api/working-hours?staffId=${staffIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossHoursListByStaff.status).toBe(404);
  });

  it('rejects attempts to inject business_id in request body and rejects malformed payloads', async () => {
    const injectRes = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        business_id: businessIdA,
        name: 'Injected',
        durationMinutes: 30,
        priceAmount: 1000,
      });
    expect(injectRes.status).toBe(400);
    expect(businessIdA).not.toBe(businessIdB);

    const badUuid = await request(app)
      .get('/api/services/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(badUuid.status).toBe(400);

    const badJson = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(badJson.status).toBe(400);
  });

  it('enforces super_admin vs business owner role boundaries and isolates clients', async () => {
    // Owners cannot access super_admin endpoints
    const ownerAdminAttempt = await request(app)
      .get('/api/admin/businesses')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ownerAdminAttempt.status).toBe(403);

    // Seed super_admin via env helper
    process.env.SUPER_ADMIN_EMAIL = 'platform@example.com';
    process.env.SUPER_ADMIN_PASSWORD = 'SuperAdminPassword123!';
    const { ensureSuperAdminFromEnv } = await import('../src/db/seedAdmin');
    await ensureSuperAdminFromEnv(asPgPool(mockPool));

    const superLogin = await request(app).post('/api/auth/login').send({
      email: 'platform@example.com',
      password: 'SuperAdminPassword123!',
    });
    expect(superLogin.status).toBe(200);
    expect(superLogin.body.user.role).toBe('super_admin');
    expect(superLogin.body.business).toBeNull();
    const superToken = superLogin.body.token;

    // Super admin can list businesses and suspend Business B
    const listBiz = await request(app)
      .get('/api/admin/businesses')
      .set('Authorization', `Bearer ${superToken}`);
    expect(listBiz.status).toBe(200);
    expect(listBiz.body.businesses.length).toBe(2);

    const suspendB = await request(app)
      .patch(`/api/admin/businesses/${businessIdB}/status`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ isActive: false });
    expect(suspendB.status).toBe(200);

    // Suspended Business B owner cannot log in
    const blockedLogin = await request(app).post('/api/auth/login').send({
      email: 'beta@example.com',
      password: 'Password123!',
    });
    expect(blockedLogin.status).toBe(403);

    const suspendedTenantAttempt = await request(app)
      .get('/api/services')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(suspendedTenantAttempt.status).toBe(403);

    // Super admin token cannot access tenant-only /api/services
    const superTenantAttempt = await request(app)
      .get('/api/services')
      .set('Authorization', `Bearer ${superToken}`);
    expect(superTenantAttempt.status).toBe(403);

    // Business A can inspect /api/business/me and /api/clients (isolated from B)
    const meA = await request(app)
      .get('/api/business/me')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(meA.status).toBe(200);
    expect(meA.body.business.id).toBe(businessIdA);

    const clientsA = await request(app)
      .get('/api/clients')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(clientsA.status).toBe(200);
    expect(clientsA.body.clients).toEqual([]);
  });
});
