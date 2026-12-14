import {
  AdminBusinessOverview,
  AuthSession,
  AvailableSlotItem,
  BookingItem,
  BookingStatus,
  BusinessInfo,
  BusinessType,
  ClientSummaryItem,
  ServiceItem,
  StaffItem,
  WorkingHourItem,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    throw new ApiError(response.status, data.error || 'Request failed');
  }
  return data as T;
}

export const api = {
  login(email: string, password: string): Promise<AuthSession> {
    return request<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  register(payload: {
    businessName: string;
    businessType: BusinessType;
    timezone: string;
    fullName: string;
    email: string;
    password: string;
  }): Promise<AuthSession> {
    return request<AuthSession>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMyBusiness(token: string): Promise<{ business: BusinessInfo; botUsername: string | null }> {
    return request<{ business: BusinessInfo; botUsername: string | null }>(
      '/api/business/me',
      {},
      token
    );
  },

  async listBookings(
    token: string,
    filters: { date?: string; status?: BookingStatus | ''; staffId?: string }
  ): Promise<BookingItem[]> {
    const params = new URLSearchParams();
    if (filters.date) params.set('date', filters.date);
    if (filters.status) params.set('status', filters.status);
    if (filters.staffId) params.set('staffId', filters.staffId);
    const qs = params.toString();
    const res = await request<{ bookings: BookingItem[] }>(
      `/api/bookings${qs ? `?${qs}` : ''}`,
      {},
      token
    );
    return res.bookings;
  },

  async getAvailability(
    token: string,
    staffId: string,
    serviceId: string,
    date: string
  ): Promise<AvailableSlotItem[]> {
    const params = new URLSearchParams({ staffId, serviceId, date });
    const res = await request<{ slots: AvailableSlotItem[] }>(
      `/api/bookings/availability?${params.toString()}`,
      {},
      token
    );
    return res.slots;
  },

  async createBooking(
    token: string,
    payload: {
      staffId: string;
      serviceId: string;
      startTime: string;
      client: { fullName: string; phone: string };
      status?: 'pending' | 'confirmed';
    }
  ): Promise<BookingItem> {
    const res = await request<{ booking: BookingItem }>(
      '/api/bookings',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
    return res.booking;
  },

  async updateBookingStatus(
    token: string,
    bookingId: string,
    status: BookingStatus
  ): Promise<BookingItem> {
    const res = await request<{ booking: BookingItem }>(
      `/api/bookings/${bookingId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      token
    );
    return res.booking;
  },

  async listClients(token: string, query?: string): Promise<ClientSummaryItem[]> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    const res = await request<{ clients: ClientSummaryItem[] }>(`/api/clients${qs}`, {}, token);
    return res.clients;
  },

  async listServices(token: string): Promise<ServiceItem[]> {
    const res = await request<{ services: ServiceItem[] }>('/api/services', {}, token);
    return res.services;
  },

  async createService(
    token: string,
    payload: { name: string; durationMinutes: number; priceAmount: number; isActive?: boolean }
  ): Promise<ServiceItem> {
    const res = await request<{ service: ServiceItem }>(
      '/api/services',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
    return res.service;
  },

  async updateService(
    token: string,
    id: string,
    payload: { name?: string; durationMinutes?: number; priceAmount?: number; isActive?: boolean }
  ): Promise<ServiceItem> {
    const res = await request<{ service: ServiceItem }>(
      `/api/services/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    );
    return res.service;
  },

  async listStaff(token: string): Promise<StaffItem[]> {
    const res = await request<{ staff: StaffItem[] }>('/api/staff', {}, token);
    return res.staff;
  },

  async createStaff(
    token: string,
    payload: {
      fullName: string;
      roleTitle?: string | null;
      phone?: string | null;
      serviceIds?: string[];
    }
  ): Promise<StaffItem> {
    const res = await request<{ staff: StaffItem }>(
      '/api/staff',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
    return res.staff;
  },

  async updateStaff(
    token: string,
    id: string,
    payload: {
      fullName?: string;
      roleTitle?: string | null;
      phone?: string | null;
      isActive?: boolean;
    }
  ): Promise<StaffItem> {
    const res = await request<{ staff: StaffItem }>(
      `/api/staff/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    );
    return res.staff;
  },

  async setStaffServices(
    token: string,
    staffId: string,
    serviceIds: string[]
  ): Promise<StaffItem> {
    const res = await request<{ staff: StaffItem }>(
      `/api/staff/${staffId}/services`,
      { method: 'PUT', body: JSON.stringify({ serviceIds }) },
      token
    );
    return res.staff;
  },

  async listWorkingHours(token: string, staffId: string): Promise<WorkingHourItem[]> {
    const res = await request<{ workingHours: WorkingHourItem[] }>(
      `/api/working-hours?staffId=${encodeURIComponent(staffId)}`,
      {},
      token
    );
    return res.workingHours;
  },

  async bulkUpsertWorkingHours(
    token: string,
    staffId: string,
    days: Array<{ dayOfWeek: number; startTime: string; endTime: string; isDayOff: boolean }>
  ): Promise<WorkingHourItem[]> {
    const res = await request<{ workingHours: WorkingHourItem[] }>(
      '/api/working-hours/bulk',
      { method: 'PUT', body: JSON.stringify({ staffId, days }) },
      token
    );
    return res.workingHours;
  },

  adminListBusinesses(
    token: string
  ): Promise<{ businesses: AdminBusinessOverview[]; botUsername: string | null }> {
    return request<{ businesses: AdminBusinessOverview[]; botUsername: string | null }>(
      '/api/admin/businesses',
      {},
      token
    );
  },

  adminCreateBusiness(
    token: string,
    payload: {
      businessName: string;
      businessType: BusinessType;
      timezone: string;
      fullName: string;
      email: string;
      password: string;
    }
  ): Promise<AuthSession> {
    return request<AuthSession>(
      '/api/admin/businesses',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  adminSetBusinessStatus(
    token: string,
    businessId: string,
    isActive: boolean
  ): Promise<{ business: { id: string; is_active: boolean } }> {
    return request<{ business: { id: string; is_active: boolean } }>(
      `/api/admin/businesses/${businessId}/status`,
      { method: 'PATCH', body: JSON.stringify({ isActive }) },
      token
    );
  },
};
