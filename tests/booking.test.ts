import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { computeAvailableSlots } from '../src/services/availability.service';
import { asPgPool, InMemoryPool } from './helpers/inMemoryPool';

describe('Availability calculation (unit)', () => {
  it('computes open slots in business local timezone and excludes overlapping active bookings', () => {
    // 2030-06-10 is a future Monday; Asia/Tashkent is UTC+5
    const slots = computeAvailableSlots({
      date: '2030-06-10',
      timezone: 'Asia/Tashkent',
      workingHour: { start_time: '09:00:00', end_time: '12:00:00', is_day_off: false },
      durationMinutes: 60,
      existingBookings: [
        {
          // 10:00 - 11:00 Tashkent = 05:00 - 06:00 UTC
          start_time: '2030-06-10T05:00:00.000Z',
          end_time: '2030-06-10T06:00:00.000Z',
          status: 'confirmed',
        },
        {
          // Cancelled booking at 11:00 - 12:00 Tashkent must NOT block the slot
          start_time: '2030-06-10T06:00:00.000Z',
          end_time: '2030-06-10T07:00:00.000Z',
          status: 'cancelled',
        },
      ],
      now: new Date('2030-06-09T12:00:00.000Z'),
    });

    expect(slots.map((s) => `${s.localStart}-${s.localEnd}`)).toEqual([
      '09:00-10:00',
      '11:00-12:00',
    ]);
  });

  it('returns empty array when staff member has a day off', () => {
    const slots = computeAvailableSlots({
      date: '2030-06-10',
      timezone: 'Asia/Tashkent',
      workingHour: { start_time: '09:00:00', end_time: '18:00:00', is_day_off: true },
      durationMinutes: 30,
      existingBookings: [],
      now: new Date('2030-06-09T12:00:00.000Z'),
    });
    expect(slots).toEqual([]);
  });

  it('skips slots that have already started relative to `now`', () => {
    const slots = computeAvailableSlots({
      date: '2030-06-10',
      timezone: 'Asia/Tashkent',
      workingHour: { start_time: '09:00:00', end_time: '12:00:00', is_day_off: false },
      durationMinutes: 60,
      existingBookings: [],
      // 09:30 Tashkent = 04:30 UTC
      now: new Date('2030-06-10T04:30:00.000Z'),
    });

    expect(slots.map((s) => s.localStart)).toEqual(['10:00', '11:00']);
  });
});

describe('Booking API & double-booking prevention', () => {
  let mockPool: InMemoryPool;
  let app: ReturnType<typeof createApp>;
  let tokenA: string;
  let tokenB: string;
  let serviceIdA: string;
  let staffIdA: string;

  // 2030-06-10 is a Monday (dayOfWeek = 1)
  const targetDate = '2030-06-10';

  beforeAll(() => {
    process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-chars';
    process.env.JWT_EXPIRES_IN = '1h';
  });

  beforeEach(async () => {
    mockPool = new InMemoryPool();
    app = createApp({ dbPool: asPgPool(mockPool), enableRateLimit: false });

    const regA = await request(app).post('/api/auth/register').send({
      businessName: 'City Salon',
      businessType: 'salon',
      timezone: 'Asia/Tashkent',
      fullName: 'Owner A',
      email: 'citysalon@example.com',
      password: 'Password123!',
    });
    tokenA = regA.body.token;

    const regB = await request(app).post('/api/auth/register').send({
      businessName: 'Other Barbershop',
      businessType: 'barbershop',
      timezone: 'Asia/Tashkent',
      fullName: 'Owner B',
      email: 'otherbarber@example.com',
      password: 'Password123!',
    });
    tokenB = regB.body.token;

    const srv = await request(app)
      .post('/api/services')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Styling', durationMinutes: 30, priceAmount: 80000 });
    serviceIdA = srv.body.service.id;

    const stf = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ fullName: 'Madina', serviceIds: [serviceIdA] });
    staffIdA = stf.body.staff.id;

    await request(app)
      .post('/api/working-hours')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '12:00',
      });
  });

  it('prevents double booking for the same staff and time slot, and frees slot after cancel', async () => {
    const availRes = await request(app)
      .get('/api/bookings/availability')
      .query({ staffId: staffIdA, serviceId: serviceIdA, date: targetDate })
      .set('Authorization', `Bearer ${tokenA}`);

    expect(availRes.status).toBe(200);
    expect(availRes.body.slots.length).toBe(6); // 09:00..12:00 in 30-min intervals
    const firstSlot = availRes.body.slots[0];

    // First booking succeeds
    const book1 = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        serviceId: serviceIdA,
        startTime: firstSlot.startTime,
        client: { fullName: 'Aziza', phone: '+998901234567' },
      });
    expect(book1.status).toBe(201);

    // Overlapping second booking at the exact same slot is rejected with 409
    const bookDuplicate = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        serviceId: serviceIdA,
        startTime: firstSlot.startTime,
        client: { fullName: 'Bobur', phone: '+998907654321' },
      });
    expect(bookDuplicate.status).toBe(409);

    // Back-to-back second slot (09:30) succeeds
    const secondSlot = availRes.body.slots[1];
    const bookAdjacent = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        serviceId: serviceIdA,
        startTime: secondSlot.startTime,
        client: { fullName: 'Bobur', phone: '+998907654321' },
      });
    expect(bookAdjacent.status).toBe(201);

    // Cancelling the first booking frees the 09:00 slot again
    const cancelRes = await request(app)
      .patch(`/api/bookings/${book1.body.booking.id}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'cancelled' });
    expect(cancelRes.status).toBe(200);

    const bookRebook = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        serviceId: serviceIdA,
        startTime: firstSlot.startTime,
        client: { fullName: 'Jasur', phone: '+998909998877' },
      });
    expect(bookRebook.status).toBe(201);
  });

  it('rejects bookings outside staff working hours and isolates bookings between businesses', async () => {
    // 14:00 Tashkent (09:00 UTC) is outside 09:00-12:00 shift
    const outsideRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        serviceId: serviceIdA,
        startTime: '2030-06-10T09:00:00.000Z',
        client: { fullName: 'Aziza', phone: '+998901234567' },
      });
    expect(outsideRes.status).toBe(400);

    // Business B cannot query availability or book Business A's staff
    const crossAvail = await request(app)
      .get('/api/bookings/availability')
      .query({ staffId: staffIdA, serviceId: serviceIdA, date: targetDate })
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossAvail.status).toBe(404);

    const crossBook = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        staffId: staffIdA,
        serviceId: serviceIdA,
        startTime: '2030-06-10T04:00:00.000Z',
        client: { fullName: 'Intruder', phone: '+998900000000' },
      });
    expect(crossBook.status).toBe(404);
  });

  it('rejects invalid booking lifecycle transitions', async () => {
    const availRes = await request(app)
      .get('/api/bookings/availability')
      .query({ staffId: staffIdA, serviceId: serviceIdA, date: targetDate })
      .set('Authorization', `Bearer ${tokenA}`);
    const firstSlot = availRes.body.slots[0];

    const pendingBooking = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        staffId: staffIdA,
        serviceId: serviceIdA,
        startTime: firstSlot.startTime,
        client: { fullName: 'Pending Client', phone: '+998901111111' },
        status: 'pending',
      });
    expect(pendingBooking.status).toBe(201);

    const invalidComplete = await request(app)
      .patch(`/api/bookings/${pendingBooking.body.booking.id}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'completed' });
    expect(invalidComplete.status).toBe(400);
  });
});
