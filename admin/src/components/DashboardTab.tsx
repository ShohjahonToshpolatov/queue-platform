import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { BookingItem, BookingStatus, BusinessInfo } from '../types';
import { QrShareCard } from './QrShareCard';

interface DashboardTabProps {
  token: string;
  business: BusinessInfo;
  botUsername: string | null;
  onUnauthorized: () => void;
  onNavigateSchedule: () => void;
}

function getTodayInTimezone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function DashboardTab({
  token,
  business,
  botUsername,
  onUnauthorized,
  onNavigateSchedule,
}: DashboardTabProps) {
  const [todayBookings, setTodayBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const todayDate = getTodayInTimezone(business.timezone);

  async function loadToday() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listBookings(token, { date: todayDate });
      setTodayBookings(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadToday();
  }, [todayDate]);

  async function quickStatus(bookingId: string, status: BookingStatus) {
    try {
      await api.updateBookingStatus(token, bookingId, status);
      await loadToday();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  const activeToday = todayBookings.filter((b) => b.status !== 'cancelled');
  const confirmedCount = todayBookings.filter((b) => b.status === 'confirmed').length;
  const completedCount = todayBookings.filter((b) => b.status === 'completed').length;
  const expectedRevenue = activeToday.reduce(
    (sum, b) => sum + Number(b.service_price_amount || 0),
    0
  );

  function formatHour(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: business.timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  }

  return (
    <div className="stack">
      <div className="kpi-grid">
        <div className="card kpi-card">
          <span className="muted small">Today&apos;s Active Queue</span>
          <strong className="kpi-value">{activeToday.length}</strong>
        </div>
        <div className="card kpi-card">
          <span className="muted small">Confirmed</span>
          <strong className="kpi-value">{confirmedCount}</strong>
        </div>
        <div className="card kpi-card">
          <span className="muted small">Completed</span>
          <strong className="kpi-value">{completedCount}</strong>
        </div>
        <div className="card kpi-card">
          <span className="muted small">Expected Today</span>
          <strong className="kpi-value">{expectedRevenue.toLocaleString('en-US')}</strong>
        </div>
      </div>

      <div className="dashboard-split">
        <section className="card">
          <div className="section-header">
            <div>
              <h2>Today&apos;s Schedule ({todayDate})</h2>
              <p className="muted small">Clients arriving today in chronological order</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onNavigateSchedule}
            >
              Full Schedule
            </button>
          </div>

          {error && <div className="alert-error">{error}</div>}
          {loading ? (
            <p className="muted">Loading schedule...</p>
          ) : todayBookings.length === 0 ? (
            <div className="empty-box">
              <p className="muted">No bookings scheduled for today yet.</p>
            </div>
          ) : (
            <div className="timeline-list">
              {todayBookings.map((b) => (
                <div key={b.id} className="timeline-row">
                  <div className="timeline-time">
                    <strong>{formatHour(b.start_time)}</strong>
                    <span className="muted small">{formatHour(b.end_time)}</span>
                  </div>
                  <div className="timeline-body">
                    <div className="timeline-top">
                      <strong>{b.client_name || 'Client'}</strong>
                      <span className={`badge badge-${b.status}`}>{b.status}</span>
                    </div>
                    <div className="muted small">
                      {b.service_name} • {b.staff_name} • {b.client_phone}
                    </div>
                  </div>
                  <div className="actions-cell">
                    {(b.status === 'pending' || b.status === 'confirmed') && (
                      <>
                        <button
                          type="button"
                          className="btn btn-small btn-secondary"
                          onClick={() => void quickStatus(b.id, 'completed')}
                        >
                          Done
                        </button>
                        <button
                          type="button"
                          className="btn btn-small btn-danger"
                          onClick={() => void quickStatus(b.id, 'cancelled')}
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <QrShareCard
          businessName={business.name}
          businessType={business.business_type}
          businessCode={business.business_code}
          botUsername={botUsername}
        />
      </div>
    </div>
  );
}
