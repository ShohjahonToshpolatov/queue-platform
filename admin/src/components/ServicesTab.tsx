import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { ServiceItem } from '../types';

interface ServicesTabProps {
  token: string;
  onUnauthorized: () => void;
}

export function ServicesTab({ token, onUnauthorized }: ServicesTabProps) {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [priceAmount, setPriceAmount] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadServices() {
    setError(null);
    try {
      setServices(await api.listServices(token));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load services');
    }
  }

  useEffect(() => {
    void loadServices();
  }, []);

  function resetForm() {
    setEditingId(null);
    setName('');
    setDurationMinutes('30');
    setPriceAmount('0');
    setIsActive(true);
  }

  function startEdit(service: ServiceItem) {
    setEditingId(service.id);
    setName(service.name);
    setDurationMinutes(String(service.duration_minutes));
    setPriceAmount(String(Number(service.price_amount)));
    setIsActive(service.is_active);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        name,
        durationMinutes: Number(durationMinutes),
        priceAmount: Number(priceAmount),
        isActive,
      };
      if (editingId) {
        await api.updateService(token, editingId, payload);
      } else {
        await api.createService(token, payload);
      }
      resetForm();
      await loadServices();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to save service');
    }
  }

  return (
    <div className="grid-two">
      <section className="card">
        <h2>{editingId ? 'Edit Service' : 'Add Service'}</h2>
        <form onSubmit={handleSubmit} className="stack">
          <label>
            Service Name
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Haircut"
            />
          </label>
          <label>
            Duration (minutes)
            <input
              type="number"
              required
              min={1}
              max={480}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
            />
          </label>
          <label>
            Price
            <input
              type="number"
              required
              min={0}
              step="0.01"
              value={priceAmount}
              onChange={(e) => setPriceAmount(e.target.value)}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Active
          </label>
          {error && <div className="alert-error">{error}</div>}
          <div className="row-gap">
            <button type="submit" className="btn btn-primary">
              {editingId ? 'Save Changes' : 'Add Service'}
            </button>
            {editingId && (
              <button type="button" className="btn btn-secondary" onClick={resetForm}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card">
        <h2>Services</h2>
        {services.length === 0 ? (
          <p className="muted">No services yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Duration</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td>{s.duration_minutes} min</td>
                    <td>{s.price_amount}</td>
                    <td>{s.is_active ? 'Active' : 'Inactive'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-small btn-secondary"
                        onClick={() => startEdit(s)}
                      >
                        Edit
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
  );
}
