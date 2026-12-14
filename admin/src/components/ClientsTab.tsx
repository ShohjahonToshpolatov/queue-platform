import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { ClientSummaryItem } from '../types';

interface ClientsTabProps {
  token: string;
  timezone: string;
  onUnauthorized: () => void;
}

export function ClientsTab({ token, timezone, onUnauthorized }: ClientsTabProps) {
  const [clients, setClients] = useState<ClientSummaryItem[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadClients(search?: string) {
    setLoading(true);
    setError(null);
    try {
      setClients(await api.listClients(token, search));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load clients');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadClients(query);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  function formatDate(iso: string | null): string {
    if (!iso) return '-';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  }

  return (
    <section className="card">
      <div className="section-header">
        <div>
          <h2>Clients</h2>
          <p className="muted small">
            Contact details and booking counts (no medical records stored)
          </p>
        </div>
        <input
          type="text"
          placeholder="Search name or phone..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {error && <div className="alert-error">{error}</div>}
      {loading ? (
        <p className="muted">Loading clients...</p>
      ) : clients.length === 0 ? (
        <p className="muted">No clients recorded yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Full Name</th>
                <th>Phone</th>
                <th>Source</th>
                <th>Bookings</th>
                <th>Last Visit</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td>{c.full_name}</td>
                  <td>{c.phone}</td>
                  <td>
                    <span className="pill">
                      {c.telegram_id ? 'Telegram Bot' : 'Manual'}
                    </span>
                  </td>
                  <td>{c.bookings_count}</td>
                  <td>{formatDate(c.last_booking_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
