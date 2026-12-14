export type BusinessType = 'barbershop' | 'salon' | 'dental' | 'other';
export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';

export interface AuthUser {
  id: string;
  business_id: string | null;
  email: string;
  full_name: string;
  role: 'super_admin' | 'owner' | 'admin' | string;
}

export interface BusinessInfo {
  id: string;
  name: string;
  business_type: BusinessType;
  business_code: string;
  timezone: string;
  is_active?: boolean;
}

export interface AuthSession {
  token: string;
  botUsername?: string | null;
  user: AuthUser;
  business: BusinessInfo | null;
}

export interface ServiceItem {
  id: string;
  business_id: string;
  name: string;
  duration_minutes: number;
  price_amount: string;
  is_active: boolean;
}

export interface StaffItem {
  id: string;
  business_id: string;
  full_name: string;
  role_title: string | null;
  phone: string | null;
  is_active: boolean;
  service_ids?: string[];
}

export interface WorkingHourItem {
  id: string;
  business_id: string;
  staff_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_day_off: boolean;
}

export interface AvailableSlotItem {
  startTime: string;
  endTime: string;
  localStart: string;
  localEnd: string;
}

export interface BookingItem {
  id: string;
  business_id: string;
  staff_id: string;
  service_id: string;
  client_id: string;
  start_time: string;
  end_time: string;
  status: BookingStatus;
  staff_name?: string;
  service_name?: string;
  service_duration_minutes?: number;
  service_price_amount?: string;
  client_name?: string;
  client_phone?: string;
}

export interface ClientSummaryItem {
  id: string;
  business_id: string;
  telegram_id: number | null;
  full_name: string;
  phone: string;
  bookings_count: number;
  last_booking_at: string | null;
  created_at: string;
}

export interface AdminBusinessOverview {
  id: string;
  name: string;
  business_type: BusinessType;
  business_code: string;
  timezone: string;
  is_active: boolean;
  created_at: string;
  owner_email: string | null;
  owner_name: string | null;
  staff_count: number;
  services_count: number;
  bookings_count: number;
}
