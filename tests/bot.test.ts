import { beforeEach, describe, expect, it } from 'vitest';
import { createBookingBot, getUpcomingDates } from '../src/bot/bookingBot';
import { BotSessionStore } from '../src/bot/session';
import { registerOwner } from '../src/services/auth.service';
import { createService } from '../src/services/service.service';
import { createStaff } from '../src/services/staff.service';
import { upsertWorkingHour } from '../src/services/workingHours.service';
import { asPgPool, InMemoryPool } from './helpers/inMemoryPool';

interface RecordedApiCall {
  method: string;
  payload: Record<string, unknown>;
}

describe('Telegram booking bot flow (grammY)', () => {
  let mockPool: InMemoryPool;
  let sessions: BotSessionStore;
  let calls: RecordedApiCall[];
  let businessCode: string;
  let businessId: string;
  let serviceId: string;
  let staffId: string;

  beforeEach(async () => {
    process.env.JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-chars';
    mockPool = new InMemoryPool();
    sessions = new BotSessionStore();
    calls = [];

    const reg = await registerOwner(
      {
        businessName: 'Smile Dental',
        businessType: 'dental',
        timezone: 'Asia/Tashkent',
        fullName: 'Admin',
        email: 'smile@example.com',
        password: 'Password123!',
      },
      asPgPool(mockPool)
    );
    businessCode = reg.business.business_code;
    businessId = reg.business.id;

    const service = await createService(
      businessId,
      { name: 'Checkup', durationMinutes: 30, priceAmount: 100000, isActive: true },
      asPgPool(mockPool)
    );
    serviceId = service.id;

    const staff = await createStaff(
      businessId,
      { fullName: 'Malika', roleTitle: 'Specialist', isActive: true, serviceIds: [serviceId] },
      asPgPool(mockPool)
    );
    staffId = staff.id;

    // Configure working hours for all 7 days so any upcoming date in the next 7 days has slots
    for (let day = 0; day <= 6; day++) {
      await upsertWorkingHour(
        businessId,
        {
          staffId,
          dayOfWeek: day,
          startTime: '09:00',
          endTime: '18:00',
          isDayOff: false,
        },
        asPgPool(mockPool)
      );
    }
  });

  function setupTestBot() {
    const bot = createBookingBot('123456:TEST_TOKEN', asPgPool(mockPool), sessions);
    bot.botInfo = {
      id: 999999,
      is_bot: true,
      first_name: 'QueueBot',
      username: 'queue_test_bot',
      can_join_groups: false,
      can_read_all_group_messages: false,
      supports_inline_queries: false,
      can_connect_to_business: false,
      has_main_web_app: false,
    };

    bot.api.config.use(async (_prev, method, payload) => {
      calls.push({ method, payload: payload as Record<string, unknown> });
      if (method === 'sendMessage') {
        return {
          ok: true,
          result: {
            message_id: calls.length,
            date: Math.floor(Date.now() / 1000),
            chat: { id: 42, type: 'private' },
            text: (payload as { text?: string }).text ?? '',
          },
        } as never;
      }
      return { ok: true, result: true } as never;
    });

    return bot;
  }

  it('guides client through /start -> service -> staff -> date -> slot -> phone -> confirm and saves client + booking', async () => {
    const bot = setupTestBot();
    const upcoming = getUpcomingDates('Asia/Tashkent', 7);
    const chosenDate = upcoming[1]; // tomorrow guaranteed to have future slots

    // 1. /start <business_code>
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 1700000000,
        chat: { id: 42, type: 'private', first_name: 'Sardor' },
        from: { id: 777, is_bot: false, first_name: 'Sardor', last_name: 'Karimov' },
        text: `/start ${businessCode}`,
        entities: [{ offset: 0, length: 6, type: 'bot_command' }],
      },
    });
    expect(calls.at(-1)?.method).toBe('sendMessage');
    expect(String(calls.at(-1)?.payload.text)).toContain('Smile Dental');

    // 2. Select service
    await bot.handleUpdate({
      update_id: 2,
      callback_query: {
        id: 'cb-1',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-1',
        data: `svc:${serviceId}`,
        message: {
          message_id: 1,
          date: 1700000000,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'choose service',
        },
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('Checkup');

    // 3. Select staff
    await bot.handleUpdate({
      update_id: 3,
      callback_query: {
        id: 'cb-2',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-1',
        data: `stf:${staffId}`,
        message: {
          message_id: 1,
          date: 1700000000,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'choose staff',
        },
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('Malika');

    // 4. Select date
    await bot.handleUpdate({
      update_id: 4,
      callback_query: {
        id: 'cb-3',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-1',
        data: `date:${chosenDate}`,
        message: {
          message_id: 1,
          date: 1700000000,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'choose date',
        },
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain(chosenDate);

    // 5. Select first slot
    await bot.handleUpdate({
      update_id: 5,
      callback_query: {
        id: 'cb-4',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-1',
        data: 'slot:0',
        message: {
          message_id: 1,
          date: 1700000000,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'choose slot',
        },
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('phone number');

    // 6. Send phone number
    await bot.handleUpdate({
      update_id: 6,
      message: {
        message_id: 2,
        date: 1700000010,
        chat: { id: 42, type: 'private', first_name: 'Sardor' },
        from: { id: 777, is_bot: false, first_name: 'Sardor', last_name: 'Karimov' },
        text: '+998901112233',
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('Please confirm your booking');

    // 7. Confirm booking
    await bot.handleUpdate({
      update_id: 7,
      callback_query: {
        id: 'cb-5',
        from: { id: 777, is_bot: false, first_name: 'Sardor', last_name: 'Karimov' },
        chat_instance: 'ci-1',
        data: 'confirm_booking',
        message: {
          message_id: 3,
          date: 1700000015,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'confirm',
        },
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('Booking confirmed!');

    // Verify client and booking are saved under the exact business_id with no medical info
    expect(mockPool.clients).toHaveLength(1);
    expect(mockPool.clients[0]).toMatchObject({
      business_id: businessId,
      telegram_id: 777,
      full_name: 'Sardor Karimov',
      phone: '+998901112233',
    });

    expect(mockPool.bookings).toHaveLength(1);
    expect(mockPool.bookings[0]).toMatchObject({
      business_id: businessId,
      staff_id: staffId,
      service_id: serviceId,
      status: 'confirmed',
    });
  });

  it('rejects unknown business_code cleanly', async () => {
    const bot = setupTestBot();
    await bot.handleUpdate({
      update_id: 1,
      message: {
        message_id: 1,
        date: 1700000000,
        chat: { id: 42, type: 'private', first_name: 'Sardor' },
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        text: '/start unknown-biz',
        entities: [{ offset: 0, length: 6, type: 'bot_command' }],
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('Business not found');
  });

  it('supports plain /start instructions, Back navigation, and My Bookings cancellation', async () => {
    const bot = setupTestBot();

    // Plain /start without business_code shows QR/link guidance + My Bookings button
    await bot.handleUpdate({
      update_id: 10,
      message: {
        message_id: 10,
        date: 1700000000,
        chat: { id: 42, type: 'private', first_name: 'Sardor' },
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        text: '/start',
        entities: [{ offset: 0, length: 6, type: 'bot_command' }],
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('QR code');

    // Create a booking first, then list & cancel it via My Bookings
    const upcoming = getUpcomingDates('Asia/Tashkent', 7);
    await bot.handleUpdate({
      update_id: 11,
      message: {
        message_id: 11,
        date: 1700000001,
        chat: { id: 42, type: 'private', first_name: 'Sardor' },
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        text: `/start ${businessCode}`,
        entities: [{ offset: 0, length: 6, type: 'bot_command' }],
      },
    });
    await bot.handleUpdate({
      update_id: 12,
      callback_query: {
        id: 'cb-10',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: `svc:${serviceId}`,
        message: {
          message_id: 11,
          date: 1700000001,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'services',
        },
      },
    });
    // Go back to services
    await bot.handleUpdate({
      update_id: 13,
      callback_query: {
        id: 'cb-11',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: 'back:services',
        message: {
          message_id: 11,
          date: 1700000001,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'staff',
        },
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('Select a service');

    // Complete a booking for tomorrow, then cancel via cancel_my:<id>
    await bot.handleUpdate({
      update_id: 14,
      callback_query: {
        id: 'cb-12',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: `svc:${serviceId}`,
        message: {
          message_id: 11,
          date: 1700000001,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'services',
        },
      },
    });
    await bot.handleUpdate({
      update_id: 15,
      callback_query: {
        id: 'cb-13',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: `stf:${staffId}`,
        message: {
          message_id: 11,
          date: 1700000001,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'staff',
        },
      },
    });
    await bot.handleUpdate({
      update_id: 16,
      callback_query: {
        id: 'cb-14',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: `date:${upcoming[1]}`,
        message: {
          message_id: 11,
          date: 1700000001,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'date',
        },
      },
    });
    await bot.handleUpdate({
      update_id: 17,
      callback_query: {
        id: 'cb-15',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: 'slot:0',
        message: {
          message_id: 11,
          date: 1700000001,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'slot',
        },
      },
    });
    await bot.handleUpdate({
      update_id: 18,
      message: {
        message_id: 12,
        date: 1700000002,
        chat: { id: 42, type: 'private', first_name: 'Sardor' },
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        text: '+998901234567',
      },
    });
    await bot.handleUpdate({
      update_id: 19,
      callback_query: {
        id: 'cb-16',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: 'confirm_booking',
        message: {
          message_id: 13,
          date: 1700000003,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'confirm',
        },
      },
    });

    const createdBookingId = mockPool.bookings[0].id;
    await bot.handleUpdate({
      update_id: 20,
      callback_query: {
        id: 'cb-17',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: 'my_bookings_all',
        message: {
          message_id: 14,
          date: 1700000004,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'start',
        },
      },
    });
    expect(String(calls.at(-1)?.payload.text)).toContain('Smile Dental');

    await bot.handleUpdate({
      update_id: 21,
      callback_query: {
        id: 'cb-18',
        from: { id: 777, is_bot: false, first_name: 'Sardor' },
        chat_instance: 'ci-2',
        data: `cancel_my:${createdBookingId}`,
        message: {
          message_id: 14,
          date: 1700000004,
          chat: { id: 42, type: 'private', first_name: 'Sardor' },
          text: 'my bookings',
        },
      },
    });
    expect(mockPool.bookings[0].status).toBe('cancelled');
  });
});
