import { useState } from 'react';
import { AuthPage } from './components/AuthPage';
import { BookingsTab } from './components/BookingsTab';
import { ServicesTab } from './components/ServicesTab';
import { StaffTab } from './components/StaffTab';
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

type TabKey = 'bookings' | 'services' | 'staff';

export function App() {
  const [session, setSession] = useState<AuthSession | null>(loadStoredSession);
  const [activeTab, setActiveTab] = useState<TabKey>('bookings');

  function handleAuthSuccess(nextSession: AuthSession) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
  }

  function handleLogout() {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
  }

  if (!session) {
    return <AuthPage onSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <div className="brand-row">
            <strong>{session.business.name}</strong>
            <span className="pill">{session.business.business_type}</span>
          </div>
          <div className="muted small">
            Bot code: <code>?start={session.business.business_code}</code>
          </div>
        </div>

        <nav className="tabs">
          <button
            type="button"
            className={activeTab === 'bookings' ? 'tab active' : 'tab'}
            onClick={() => setActiveTab('bookings')}
          >
            Bookings
          </button>
          <button
            type="button"
            className={activeTab === 'services' ? 'tab active' : 'tab'}
            onClick={() => setActiveTab('services')}
          >
            Services
          </button>
          <button
            type="button"
            className={activeTab === 'staff' ? 'tab active' : 'tab'}
            onClick={() => setActiveTab('staff')}
          >
            Staff
          </button>
        </nav>

        <button type="button" className="btn btn-secondary" onClick={handleLogout}>
          Sign Out
        </button>
      </header>

      <main className="main-content">
        {activeTab === 'bookings' && (
          <BookingsTab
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
      </main>
    </div>
  );
}
