import { useEffect, useState } from 'react';
import { api } from './api/client';
import { AuthPage } from './components/AuthPage';
import { BookingsTab } from './components/BookingsTab';
import { ClientsTab } from './components/ClientsTab';
import { DashboardTab } from './components/DashboardTab';
import { QrShareCard } from './components/QrShareCard';
import { ServicesTab } from './components/ServicesTab';
import { StaffTab } from './components/StaffTab';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { AuthSession } from './types';

const STORAGE_KEY = 'queue_platform_session';

function loadStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

type TabKey = 'dashboard' | 'bookings' | 'clients' | 'services' | 'staff' | 'qr';

export function App() {
  const [session, setSession] = useState<AuthSession | null>(loadStoredSession);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');

  useEffect(() => {
    if (!session || session.user.role === 'super_admin') return;
    api
      .getMyBusiness(session.token)
      .then((res) => {
        const updated: AuthSession = {
          ...session,
          business: res.business,
          botUsername: res.botUsername,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        setSession(updated);
      })
      .catch(() => undefined);
  }, [session?.token]);

  function handleAuthSuccess(nextSession: AuthSession) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    setActiveTab('dashboard');
  }

  function handleLogout() {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
  }

  if (!session) {
    return <AuthPage onSuccess={handleAuthSuccess} />;
  }

  if (session.user.role === 'super_admin') {
    return (
      <SuperAdminPanel
        token={session.token}
        userEmail={session.user.email}
        onLogout={handleLogout}
      />
    );
  }

  if (!session.business) {
    return <AuthPage onSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="saas-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-row">
            <strong>{session.business.name}</strong>
          </div>
          <span className="pill">{session.business.business_type}</span>
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={activeTab === 'dashboard' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('dashboard')}
          >
            Overview
          </button>
          <button
            type="button"
            className={activeTab === 'bookings' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('bookings')}
          >
            Schedule &amp; Bookings
          </button>
          <button
            type="button"
            className={activeTab === 'clients' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('clients')}
          >
            Clients
          </button>
          <button
            type="button"
            className={activeTab === 'services' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('services')}
          >
            Services
          </button>
          <button
            type="button"
            className={activeTab === 'staff' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('staff')}
          >
            Staff &amp; Hours
          </button>
          <button
            type="button"
            className={activeTab === 'qr' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveTab('qr')}
          >
            QR Code &amp; Link
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="muted small" style={{ marginBottom: '8px' }}>
            {session.user.email}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%' }}
            onClick={handleLogout}
          >
            Sign Out
          </button>
        </div>
      </aside>

      <div className="workspace">
        <main className="main-content">
          {activeTab === 'dashboard' && (
            <DashboardTab
              token={session.token}
              business={session.business}
              botUsername={session.botUsername ?? null}
              onUnauthorized={handleLogout}
              onNavigateSchedule={() => setActiveTab('bookings')}
            />
          )}
          {activeTab === 'bookings' && (
            <BookingsTab
              token={session.token}
              timezone={session.business.timezone}
              onUnauthorized={handleLogout}
            />
          )}
          {activeTab === 'clients' && (
            <ClientsTab
              token={session.token}
              timezone={session.business.timezone}
              onUnauthorized={handleLogout}
            />
          )}
          {activeTab === 'services' && (
            <ServicesTab token={session.token} onUnauthorized={handleLogout} />
          )}
          {activeTab === 'staff' && (
            <StaffTab token={session.token} onUnauthorized={handleLogout} />
          )}
          {activeTab === 'qr' && (
            <div style={{ maxWidth: '480px' }}>
              <QrShareCard
                businessName={session.business.name}
                businessType={session.business.business_type}
                businessCode={session.business.business_code}
                botUsername={session.botUsername ?? null}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
