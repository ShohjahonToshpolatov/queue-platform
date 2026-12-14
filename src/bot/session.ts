import { AvailableSlot } from '../services/availability.service';

export type BookingStep =
  | 'selecting_service'
  | 'selecting_staff'
  | 'selecting_date'
  | 'selecting_slot'
  | 'awaiting_phone'
  | 'confirming';

export interface BotSessionData {
  businessId: string;
  businessName: string;
  businessCode: string;
  timezone: string;
  step: BookingStep;
  serviceId?: string;
  serviceName?: string;
  staffId?: string;
  staffName?: string;
  date?: string;
  availableSlots?: AvailableSlot[];
  selectedSlot?: AvailableSlot;
  clientName?: string;
  clientPhone?: string;
}

/**
 * Per-chat session store keeping each client's booking flow scoped to the active business.
 */
export class BotSessionStore {
  private readonly store = new Map<number, BotSessionData>();

  get(chatId: number): BotSessionData | undefined {
    return this.store.get(chatId);
  }

  set(chatId: number, data: BotSessionData): void {
    this.store.set(chatId, data);
  }

  clear(chatId: number): void {
    this.store.delete(chatId);
  }
}
