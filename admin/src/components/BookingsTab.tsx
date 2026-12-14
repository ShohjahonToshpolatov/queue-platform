import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import {
  AvailableSlotItem,
  BookingItem,
  BookingStatus,
  ServiceItem,
  StaffItem,
} from '../types';

interface BookingsTabProps {
  token: string;
  timezone: string;
  onUnauthorized: () => void;
}

function getTodayInTimezone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function BookingsTab({ token, timezone, onUnauthorized }: BookingsTabProps) {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [viewMode, setViewMode] = useState<'schedule' | 'table'>('schedule');

  const [dateFilter, setDateFilter] = useState(() => getTodayInTimezone(timezone));
  const [statusFilter, setStatusFilter] = useState<BookingStatus | ''>('');
  const [staffFilter, setStaffFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manual booking modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [newServiceId, setNewServiceId] = useState('');
  const [newStaffId, setNewStaffId] = useState('');
  const [newDate, setNewDate] = useState(() => getTodayInTimezone(timezone));
  const [slots, setSlots] = useState<AvailableSlotItem[]>([]);
  const [selectedStartTime, setSelectedStartTime] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  async function loadMeta() {
    try {
      const [s, srv] = await Promise.all([api.listStaff(token), api.listServices(token)]);
      setStaffList(s);
      setServices(srv);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
    }
  }

  async function loadBookings() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listBookings(token, {
        date: dateFilter || undefined,
        status: statusFilter || undefined,
        staffId: staffFilter || undefined,
      });
      setBookings(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load bookings');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMeta();
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [dateFilter, statusFilter, staffFilter]);

  useEffect(() => {
    if (!newStaffId || !newServiceId || !newDate) {
      setSlots([]);
      setSelectedStartTime('');
      return;
    }
    api
      .getAvailability(token, newStaffId, newServiceId, newDate)
      .then((res) => {
        setSlots(res);
        setSelectedStartTime(res[0]?.startTime ?? '');
      })
      .catch(() => {
        setSlots([]);
        setSelectedStartTime('');
      });
  }, [newStaffId, newServiceId, newDate]);

  async function handleStatusChange(bookingId: string, nextStatus: BookingStatus) {
    setError(null);
    try {
      await api.updateBookingStatus(token, bookingId, nextStatus);
      await loadBookings();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to update booking');
    }
  }

  async function handleCreateBooking(e: FormEvent) {
    e.preventDefault();
    setModalError(null);
    if (!selectedStartTime) {
      setModalError('Please choose an available time slot');
      return;
    }
    try {
      await api.createBooking(token, {
        staffId: newStaffId,
        serviceId: newServiceId,
        startTime: selectedStartTime,
        client: { fullName: clientName, phone: clientPhone },
        status: 'confirmed',
      });
      setShowNewModal(false);
      setClientName('');
      setClientPhone('');
      setDateFilter(newDate);
      await loadBookings();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to create booking');
    }
  }

  function formatTimeRange(startIso: string, endIso: string, includeDate = true): string {
    const startOpts: Intl.DateTimeFormatOptions = includeDate
      ? {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }
      : { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false };
    const start = new Intl.DateTimeFormat('en-GB', startOpts).format(new Date(startIso));
    const end = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(endIso));
    return `${start} - ${end}`;
  }

  const eligibleStaff = newServiceId
    ? staffList.filter((m) => m.is_active && (m.service_ids ?? []).includes(newServiceId))
    : staffList.filter((m) => m.is_active);

  const groupedByStaff = staffList.map((member) => ({
    staff: member,
    items: bookings.filter((b) => b.staff_id === member.id),
  }));

  return (
    <div className="stack">
      <section className="card">
        <div className="section-header">
          <div>
            <h2>Schedule &amp; Bookings</h2>
            <p className="muted small">
              Auto-organized schedule by staff and time ({timezone})
            </p>
          </div>
          <div className="row-gap">
            <div className="segmented">
              <button
                type="button"
                className={viewMode === 'schedule' ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setViewMode('schedule')}
              >
                Staff Schedule
              </button>
              <button
                type="button"
                className={viewMode === 'table' ? 'seg-btn active' : 'seg-btn'}
                onClick={() => setViewMode('table')}
              >
                Table View
              </button>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setModalError(null);
                setShowNewModal(true);
              }}
            >
              + New Booking
            </button>
          </div>
        </div>

        <div className="filters" style={{ marginBottom: '16px' }}>
          <input
            type="date"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
          <select
            aria-label="Filter by staff"
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
          >
            <option value="">All staff</option>
            {staffList.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as BookingStatus | '')}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          {(dateFilter || statusFilter || staffFilter) && (
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => {
                setDateFilter('');
                setStatusFilter('');
                setStaffFilter('');
              }}
            >
              Show All
            </button>
          )}
        </div>

        {error && <div className="alert-error">{error}</div>}

        {loading ? (
          <p className="muted">Loading bookings...</p>
        ) : viewMode === 'schedule' ? (
          groupedByStaff.length === 0 ? (
            <p className="muted">Add staff members to see their schedules.</p>
          ) : (
            <div className="staff-schedule-grid">
              {groupedByStaff.map(({ staff, items }) => (
                <div key={staff.id} className="schedule-column">
                  <div className="schedule-col-header">
                    <strong>{staff.full_name}</strong>
                    <span className="muted small">{items.length} bookings</span>
                  </div>
                  {items.length === 0 ? (
                    <div className="muted small" style={{ padding: '12px' }}>
                      No bookings
                    </div>
                  ) : (
                    <div className="schedule-items">
                      {items.map((b) => (
                        <div key={b.id} className={`slot-card status-${b.status}`}>
                          <div className="slot-card-top">
                            <strong>{formatTimeRange(b.start_time, b.end_time, !dateFilter)}</strong>
                            <span className={`badge badge-${b.status}`}>{b.status}</span>
                          </div>
                          <div>{b.client_name}</div>
                          <div className="muted small">
                            {b.service_name} • {b.client_phone}
                          </div>
                          {(b.status === 'pending' || b.status === 'confirmed') && (
                            <div className="actions-cell" style={{ marginTop: '6px' }}>
                              <button
                                type="button"
                                className="btn btn-small btn-secondary"
                                onClick={() => void handleStatusChange(b.id, 'completed')}
                              >
                                Complete
                              </button>
                              <button
                                type="button"
                                className="btn btn-small btn-danger"
                                onClick={() => void handleStatusChange(b.id, 'cancelled')}
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        ) : bookings.length === 0 ? (
          <p className="muted">No bookings found for the selected filters.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Client</th>
                  <th>Phone</th>
                  <th>Service</th>
                  <th>Staff</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td>{formatTimeRange(b.start_time, b.end_time, true)}</td>
                    <td>{b.client_name || '-'}</td>
                    <td>{b.client_phone || '-'}</td>
                    <td>{b.service_name || '-'}</td>
                    <td>{b.staff_name || '-'}</td>
                    <td>
                      <span className={`badge badge-${b.status}`}>{b.status}</span>
                    </td>
                    <td className="actions-cell">
                      {b.status === 'pending' && (
                        <button
                          type="button"
                          className="btn btn-small btn-primary"
                          onClick={() => void handleStatusChange(b.id, 'confirmed')}
                        >
                          Confirm
                        </button>
                      )}
                      {(b.status === 'pending' || b.status === 'confirmed') && (
                        <>
                          <button
                            type="button"
                            className="btn btn-small btn-secondary"
                            onClick={() => void handleStatusChange(b.id, 'completed')}
                          >
                            Complete
                          </button>
                          <button
                            type="button"
                            className="btn btn-small btn-danger"
                            onClick={() => void handleStatusChange(b.id, 'cancelled')}
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showNewModal && (
        <div className="modal-backdrop">
          <div className="card modal-card">
            <div className="section-header">
              <h2>New Manual Booking</h2>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setShowNewModal(false)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleCreateBooking} className="stack">
              <label>
                Service
                <select
                  required
                  value={newServiceId}
                  onChange={(e) => {
                    setNewServiceId(e.target.value);
                    setNewStaffId('');
                  }}
                >
                  <option value="">Select service...</option>
                  {services
                    .filter((s) => s.is_active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.duration_minutes} min)
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Staff Member
                <select
                  required
                  value={newStaffId}
                  onChange={(e) => setNewStaffId(e.target.value)}
                >
                  <option value="">Select staff...</option>
                  {eligibleStaff.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Date
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </label>
              <label>
                Available Time Slot
                <select
                  required
                  value={selectedStartTime}
                  onChange={(e) => setSelectedStartTime(e.target.value)}
                >
                  {slots.length === 0 ? (
                    <option value="">No open slots</option>
                  ) : (
                    slots.map((slot) => (
                      <option key={slot.startTime} value={slot.startTime}>
                        {slot.localStart} - {slot.localEnd}
                      </option>
                    ))
                  )}
                </select>
              </label>
              <label>
                Client Name
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </label>
              <label>
                Client Phone
                <input
                  type="text"
                  required
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="+998901234567"
                />
              </label>
              {modalError && <div className="alert-error">{modalError}</div>}
              <button type="submit" className="btn btn-primary">
                Save Booking
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
