import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { AdminBusinessOverview, BusinessType } from '../types';
import { QrShareCard } from './QrShareCard';

interface SuperAdminPanelProps {
  token: string;
  userEmail: string;
  onLogout: () => void;
}

export function SuperAdminPanel({ token, userEmail, onLogout }: SuperAdminPanelProps) {
  const [businesses, setBusinesses] = useState<AdminBusinessOverview[]>([]);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<AdminBusinessOverview | null>(null);

  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('barbershop');
  const [timezone, setTimezone] = useState('Asia/Tashkent');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  async function loadBusinesses() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.adminListBusinesses(token);
      setBusinesses(data.businesses);
      setBotUsername(data.botUsername);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load businesses');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBusinesses();
  }, []);

  async function handleCreateBusiness(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      await api.adminCreateBusiness(token, {
        businessName,
        businessType,
        timezone,
        fullName,
        email,
        password,
      });
      setBusinessName('');
      setFullName('');
      setEmail('');
      setPassword('');
      await loadBusinesses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to onboard business');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(biz: AdminBusinessOverview) {
    try {
      await api.adminSetBusinessStatus(token, biz.id, !biz.is_active);
      await loadBusinesses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  const totalBookings = businesses.reduce((sum, b) => sum + b.bookings_count, 0);
  const activeCount = businesses.filter((b) => b.is_active).length;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="brand-row">
            <strong>Queue Platform — Super Admin</strong>
            <span className="pill">Platform Control</span>
          </div>
          <div className="muted small">{userEmail}</div>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onLogout}>
          Sign Out
        </button>
      </header>

      <main className="main-content stack">
        <div className="kpi-grid">
          <div className="card kpi-card">
            <span className="muted small">Total Businesses</span>
            <strong className="kpi-value">{businesses.length}</strong>
          </div>
          <div className="card kpi-card">
            <span className="muted small">Active Businesses</span>
            <strong className="kpi-value">{activeCount}</strong>
          </div>
          <div className="card kpi-card">
            <span className="muted small">Total Platform Bookings</span>
            <strong className="kpi-value">{totalBookings}</strong>
          </div>
        </div>

        <div className="grid-two">
          <section className="card">
            <h2>Onboard New Business</h2>
            <p className="muted small" style={{ marginBottom: '12px' }}>
              Create a dedicated panel and Telegram QR link for a new client business.
            </p>
            <form onSubmit={handleCreateBusiness} className="stack">
              <label>
                Business Name
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Royal Barbershop"
                />
              </label>
              <label>
                Business Type
                <select
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                >
                  <option value="barbershop">Barbershop</option>
                  <option value="salon">Beauty Salon</option>
                  <option value="dental">Dental Clinic</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label>
                Timezone
                <input
                  type="text"
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </label>
              <label>
                Owner Full Name
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </label>
              <label>
                Owner Login Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                Temporary Password (min 8 chars)
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && <div className="alert-error">{error}</div>}
              <button type="submit" className="btn btn-primary" disabled={creating}>
                {creating ? 'Creating...' : 'Create Business & Owner'}
              </button>
            </form>
          </section>

          <section className="card">
            <h2>Onboarded Businesses</h2>
            {loading ? (
              <p className="muted">Loading businesses...</p>
            ) : businesses.length === 0 ? (
              <p className="muted">No businesses onboarded yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Business</th>
                      <th>Owner</th>
                      <th>Stats</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {businesses.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <div>
                            <strong>{b.name}</strong>
                          </div>
                          <div className="muted small">
                            {b.business_type} • <code>{b.business_code}</code>
                          </div>
                        </td>
                        <td>
                          <div>{b.owner_name || '-'}</div>
                          <div className="muted small">{b.owner_email || '-'}</div>
                        </td>
                        <td className="small">
                          {b.services_count} services • {b.staff_count} staff • {b.bookings_count} bookings
                        </td>
                        <td>
                          <span
                            className={`badge ${b.is_active ? 'badge-confirmed' : 'badge-cancelled'}`}
                          >
                            {b.is_active ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td className="actions-cell">
                          <button
                            type="button"
                            className="btn btn-small btn-primary"
                            onClick={() => setQrTarget(b)}
                          >
                            QR Code
                          </button>
                          <button
                            type="button"
                            className="btn btn-small btn-secondary"
                            onClick={() => void handleToggleActive(b)}
                          >
                            {b.is_active ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {qrTarget && (
          <div className="modal-backdrop">
            <div className="modal-card">
              <QrShareCard
                businessName={qrTarget.name}
                businessType={qrTarget.business_type}
                businessCode={qrTarget.business_code}
                botUsername={botUsername}
              />
              <button
                type="button"
                className="btn btn-secondary"
                style={{ marginTop: '10px', width: '100%' }}
                onClick={() => setQrTarget(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
