import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { BookingItem, BookingStatus } from '../types';

interface BookingsTabProps {
  token: string;
  timezone: string;
  onUnauthorized: () => void;
}

export function BookingsTab({ token, timezone, onUnauthorized }: BookingsTabProps) {
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<BookingStatus | ''>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadBookings() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listBookings(token, {
        date: dateFilter || undefined,
        status: statusFilter || undefined,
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
    void loadBookings();
  }, [dateFilter, statusFilter]);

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

  function formatTimeRange(startIso: string, endIso: string): string {
    const opts: Intl.DateTimeFormatOptions = {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    };
    const start = new Intl.DateTimeFormat('en-GB', opts).format(new Date(startIso));
    const end = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(endIso));
    return `${start} - ${end}`;
  }

  return (
    <section className="card">
      <div className="section-header">
        <h2>Bookings</h2>
        <div className="filters">
          <input
            type="date"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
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
          {(dateFilter || statusFilter) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDateFilter('');
                setStatusFilter('');
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {loading ? (
        <p className="muted">Loading bookings...</p>
      ) : bookings.length === 0 ? (
        <p className="muted">No bookings found for the selected filters.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time ({timezone})</th>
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
                  <td>{formatTimeRange(b.start_time, b.end_time)}</td>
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
  );
}
