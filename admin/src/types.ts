export type BusinessType = 'barbershop' | 'salon' | 'dental' | 'other';
export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';

export interface AuthUser {
  id: string;
  business_id: string;
  email: string;
  full_name: string;
  role: string;
}

export interface BusinessInfo {
  id: string;
  name: string;
  business_type: BusinessType;
  business_code: string;
  timezone: string;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
  business: BusinessInfo;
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
