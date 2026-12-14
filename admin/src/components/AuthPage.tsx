import { FormEvent, useState } from 'react';
import { api } from '../api/client';
import { AuthSession, BusinessType } from '../types';

interface AuthPageProps {
  onSuccess: (session: AuthSession) => void;
}

export function AuthPage({ onSuccess }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState<BusinessType>('barbershop');
  const [timezone, setTimezone] = useState('Asia/Tashkent');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({
              businessName,
              businessType,
              timezone,
              fullName,
              email,
              password,
            });
      onSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrapper">
      <div className="card auth-card">
        <h1>Queue Platform</h1>
        <p className="muted">
          {mode === 'login' ? 'Sign in to your business panel' : 'Register your business'}
        </p>

        <form onSubmit={handleSubmit} className="stack">
          {mode === 'register' && (
            <>
              <label>
                Business Name
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. City Barbershop"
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
            </>
          )}

          <label>
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@business.com"
            />
          </label>

          <label>
            Password
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {error && <div className="alert-error">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <button
          type="button"
          className="btn-link"
          onClick={() => {
            setError(null);
            setMode(mode === 'login' ? 'register' : 'login');
          }}
        >
          {mode === 'login'
            ? 'Need an account? Register a business'
            : 'Already registered? Sign in'}
        </button>
      </div>
    </div>
  );
}
