import { Bot, InlineKeyboard, Keyboard } from 'grammy';
import { Pool } from 'pg';
import { pool } from '../db/pool';
import { HttpError } from '../middleware/errorHandler';
import { getAvailableSlots } from '../services/availability.service';
import { createBooking } from '../services/booking.service';
import { formatUtcInTimeZone } from '../utils/time';
import {
  findBusinessByCode,
  listActiveServicesForBusiness,
  listActiveStaffForService,
} from './bookingQueries';
import { BotSessionStore } from './session';

/**
 * Generates the next `days` YYYY-MM-DD calendar dates in the business timezone.
 */
export function getUpcomingDates(timeZone: string, days = 7, now: Date = new Date()): string[] {
  const dates: string[] = [];
  for (let i = 0; i < days; i++) {
    const candidate = new Date(now.getTime() + i * 24 * 60 * 60_000);
    dates.push(formatUtcInTimeZone(candidate, timeZone).date);
  }
  return dates;
}

/**
 * Builds the grammY Telegram booking bot with flow:
 * /start <business_code> -> service -> staff -> date -> available time -> phone -> confirm.
 */
export function createBookingBot(
  token: string,
  dbPool: Pool = pool,
  sessions: BotSessionStore = new BotSessionStore()
): Bot {
  const bot = new Bot(token);

  bot.command('start', async (ctx) => {
    const chatId = ctx.chat.id;
    const rawCode = typeof ctx.match === 'string' ? ctx.match.trim() : '';

    if (!rawCode) {
      await ctx.reply(
        'Welcome to Queue Platform! Please open the booking bot using a business link (t.me/<bot>?start=<business_code>).'
      );
      return;
    }

    const business = await findBusinessByCode(rawCode, dbPool);
    if (!business) {
      await ctx.reply('Business not found. Please check your booking link and try again.');
      return;
    }

    const services = await listActiveServicesForBusiness(business.id, dbPool);
    if (services.length === 0) {
      await ctx.reply(`${business.name} does not have any active services available yet.`);
      return;
    }

    sessions.set(chatId, {
      businessId: business.id,
      businessName: business.name,
      businessCode: business.business_code,
      timezone: business.timezone,
      step: 'selecting_service',
    });

    const keyboard = new InlineKeyboard();
    for (const service of services) {
      keyboard
        .text(`${service.name} (${service.duration_minutes} min)`, `svc:${service.id}`)
        .row();
    }

    await ctx.reply(`Welcome to ${business.name}!\nPlease select a service:`, {
      reply_markup: keyboard,
    });
  });

  bot.callbackQuery(/^svc:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const session = sessions.get(chatId);
    if (!session) {
      await ctx.answerCallbackQuery({ text: 'Session expired. Please open the business link again.' });
      return;
    }

    const serviceId = ctx.match[1];
    const services = await listActiveServicesForBusiness(session.businessId, dbPool);
    const selectedService = services.find((s) => s.id === serviceId);
    if (!selectedService) {
      await ctx.answerCallbackQuery({ text: 'Service is no longer available.' });
      return;
    }

    const staffList = await listActiveStaffForService(session.businessId, serviceId, dbPool);
    if (staffList.length === 0) {
      await ctx.answerCallbackQuery({ text: 'No staff available for this service.' });
      await ctx.editMessageText('No staff members are currently assigned to this service.');
      return;
    }

    sessions.set(chatId, {
      ...session,
      step: 'selecting_staff',
      serviceId: selectedService.id,
      serviceName: selectedService.name,
      staffId: undefined,
      staffName: undefined,
      date: undefined,
      availableSlots: undefined,
      selectedSlot: undefined,
    });

    const keyboard = new InlineKeyboard();
    for (const member of staffList) {
      const label = member.role_title
        ? `${member.full_name} (${member.role_title})`
        : member.full_name;
      keyboard.text(label, `stf:${member.id}`).row();
    }

    await ctx.answerCallbackQuery();
    await ctx.editMessageText(
      `Service: ${selectedService.name}\nPlease choose a staff member:`,
      { reply_markup: keyboard }
    );
  });

  bot.callbackQuery(/^stf:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const session = sessions.get(chatId);
    if (!session || !session.serviceId) {
      await ctx.answerCallbackQuery({ text: 'Session expired. Please restart with /start.' });
      return;
    }

    const staffId = ctx.match[1];
    const staffList = await listActiveStaffForService(
      session.businessId,
      session.serviceId,
      dbPool
    );
    const selectedStaff = staffList.find((s) => s.id === staffId);
    if (!selectedStaff) {
      await ctx.answerCallbackQuery({ text: 'Staff member is no longer available.' });
      return;
    }

    sessions.set(chatId, {
      ...session,
      step: 'selecting_date',
      staffId: selectedStaff.id,
      staffName: selectedStaff.full_name,
    });

    const dates = getUpcomingDates(session.timezone, 7);
    const keyboard = new InlineKeyboard();
    dates.forEach((date, index) => {
      keyboard.text(date, `date:${date}`);
      if (index % 2 === 1) keyboard.row();
    });

    await ctx.answerCallbackQuery();
    await ctx.editMessageText(
      `Service: ${session.serviceName}\nStaff: ${selectedStaff.full_name}\nSelect a date:`,
      { reply_markup: keyboard }
    );
  });

  bot.callbackQuery(/^date:(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const session = sessions.get(chatId);
    if (!session || !session.serviceId || !session.staffId) {
      await ctx.answerCallbackQuery({ text: 'Session expired. Please restart with /start.' });
      return;
    }

    const date = ctx.match[1];
    const slots = await getAvailableSlots(
      {
        businessId: session.businessId,
        staffId: session.staffId,
        serviceId: session.serviceId,
        date,
      },
      dbPool
    );

    if (slots.length === 0) {
      await ctx.answerCallbackQuery({ text: 'No free slots on this date.' });
      const dates = getUpcomingDates(session.timezone, 7);
      const retryKeyboard = new InlineKeyboard();
      dates.forEach((d, index) => {
        retryKeyboard.text(d, `date:${d}`);
        if (index % 2 === 1) retryKeyboard.row();
      });
      await ctx.editMessageText(
        `No available time slots on ${date}. Please choose another date:`,
        { reply_markup: retryKeyboard }
      );
      return;
    }

    sessions.set(chatId, {
      ...session,
      step: 'selecting_slot',
      date,
      availableSlots: slots,
    });

    const keyboard = new InlineKeyboard();
    slots.forEach((slot, index) => {
      keyboard.text(`${slot.localStart} - ${slot.localEnd}`, `slot:${index}`);
      if (index % 2 === 1) keyboard.row();
    });

    await ctx.answerCallbackQuery();
    await ctx.editMessageText(
      `Date: ${date}\nSelect an available time slot:`,
      { reply_markup: keyboard }
    );
  });

  bot.callbackQuery(/^slot:(\d+)$/, async (ctx) => {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const session = sessions.get(chatId);
    if (!session || !session.availableSlots) {
      await ctx.answerCallbackQuery({ text: 'Session expired. Please restart with /start.' });
      return;
    }

    const slotIndex = Number(ctx.match[1]);
    const selectedSlot = session.availableSlots[slotIndex];
    if (!selectedSlot) {
      await ctx.answerCallbackQuery({ text: 'Invalid slot selection.' });
      return;
    }

    const telegramFullName =
      [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ').trim() ||
      ctx.from.username ||
      'Telegram Client';

    sessions.set(chatId, {
      ...session,
      step: 'awaiting_phone',
      selectedSlot,
      clientName: telegramFullName,
    });

    const contactKeyboard = new Keyboard()
      .requestContact('Share Phone Number')
      .oneTime()
      .resized();

    await ctx.answerCallbackQuery();
    await ctx.reply(
      `Selected time: ${session.date} ${selectedSlot.localStart} - ${selectedSlot.localEnd}\n` +
        'Please share or type your phone number to proceed:',
      { reply_markup: contactKeyboard }
    );
  });

  bot.on('message', async (ctx) => {
    const chatId = ctx.chat.id;
    const session = sessions.get(chatId);
    if (!session || session.step !== 'awaiting_phone' || !session.selectedSlot) {
      return;
    }

    const rawPhone = ctx.message.contact?.phone_number ?? ctx.message.text?.trim();
    if (!rawPhone || rawPhone.length < 5 || rawPhone.length > 30) {
      await ctx.reply('Please provide a valid phone number (5-30 characters).');
      return;
    }

    const clientName =
      [ctx.from?.first_name, ctx.from?.last_name].filter(Boolean).join(' ').trim() ||
      session.clientName ||
      'Telegram Client';

    sessions.set(chatId, {
      ...session,
      step: 'confirming',
      clientName,
      clientPhone: rawPhone,
    });

    const confirmKeyboard = new InlineKeyboard()
      .text('Confirm Booking', 'confirm_booking')
      .text('Cancel', 'cancel_booking');

    await ctx.reply(
      `Please confirm your booking:\n\n` +
        `Business: ${session.businessName}\n` +
        `Service: ${session.serviceName}\n` +
        `Staff: ${session.staffName}\n` +
        `Date: ${session.date}\n` +
        `Time: ${session.selectedSlot.localStart} - ${session.selectedSlot.localEnd}\n` +
        `Name: ${clientName}\n` +
        `Phone: ${rawPhone}`,
      {
        reply_markup: confirmKeyboard,
      }
    );
  });

  bot.callbackQuery('confirm_booking', async (ctx) => {
    const chatId = ctx.chat?.id;
    if (!chatId) return;

    const session = sessions.get(chatId);
    if (
      !session ||
      !session.staffId ||
      !session.serviceId ||
      !session.selectedSlot ||
      !session.clientName ||
      !session.clientPhone
    ) {
      await ctx.answerCallbackQuery({ text: 'Booking session expired. Please start again.' });
      return;
    }

    try {
      const booking = await createBooking(
        session.businessId,
        {
          staffId: session.staffId,
          serviceId: session.serviceId,
          startTime: session.selectedSlot.startTime,
          client: {
            fullName: session.clientName,
            phone: session.clientPhone,
            telegramId: ctx.from.id,
          },
          status: 'confirmed',
        },
        dbPool
      );

      sessions.clear(chatId);
      await ctx.answerCallbackQuery({ text: 'Booking confirmed!' });
      await ctx.editMessageText(
        `Booking confirmed!\n\n` +
          `Booking ID: ${booking.id}\n` +
          `Business: ${session.businessName}\n` +
          `Service: ${session.serviceName}\n` +
          `Staff: ${session.staffName}\n` +
          `Date: ${session.date}\n` +
          `Time: ${session.selectedSlot.localStart} - ${session.selectedSlot.localEnd}`
      );
    } catch (error) {
      if (error instanceof HttpError && error.statusCode === 409) {
        await ctx.answerCallbackQuery({ text: 'That slot was just booked.' });
        await ctx.editMessageText(
          'Sorry, that time slot was just taken. Please open the business link again to choose another time.'
        );
        sessions.clear(chatId);
        return;
      }
      await ctx.answerCallbackQuery({ text: 'Could not complete booking.' });
      await ctx.editMessageText('An error occurred while creating your booking. Please try again.');
    }
  });

  bot.callbackQuery('cancel_booking', async (ctx) => {
    const chatId = ctx.chat?.id;
    if (chatId) {
      sessions.clear(chatId);
    }
    await ctx.answerCallbackQuery({ text: 'Booking cancelled' });
    await ctx.editMessageText('Booking cancelled. Use the business link whenever you want to book again.');
  });

  return bot;
}
