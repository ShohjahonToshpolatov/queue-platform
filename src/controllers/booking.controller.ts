import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { getAvailableSlots } from '../services/availability.service';
import {
  BOOKING_STATUSES,
  createBooking,
  createBookingSchema,
  listBookings,
  updateBookingStatus,
  updateBookingStatusSchema,
} from '../services/booking.service';
import { getAuthContext, getDbPool, parseUuidParam } from '../utils/validation';

const availabilityQuerySchema = z
  .object({
    staffId: z.string().uuid(),
    serviceId: z.string().uuid(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  })
  .strict();

const listBookingsQuerySchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    status: z.enum(BOOKING_STATUSES).optional(),
    staffId: z.string().uuid().optional(),
  })
  .strict();

export async function availability(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const query = availabilityQuerySchema.parse(req.query);
    const slots = await getAvailableSlots(
      {
        businessId,
        staffId: query.staffId,
        serviceId: query.serviceId,
        date: query.date,
      },
      getDbPool(req)
    );
    res.status(200).json({ slots });
  } catch (error) {
    next(error);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const filter = listBookingsQuerySchema.parse(req.query);
    const bookings = await listBookings(businessId, filter, getDbPool(req));
    res.status(200).json({ bookings });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const input = createBookingSchema.parse(req.body);
    const booking = await createBooking(businessId, input, getDbPool(req));
    res.status(201).json({ booking });
  } catch (error) {
    next(error);
  }
}

export async function updateStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const bookingId = parseUuidParam(req.params.id, 'booking id');
    const input = updateBookingStatusSchema.parse(req.body);
    const booking = await updateBookingStatus(
      businessId,
      bookingId,
      input.status,
      getDbPool(req)
    );
    res.status(200).json({ booking });
  } catch (error) {
    next(error);
  }
}
