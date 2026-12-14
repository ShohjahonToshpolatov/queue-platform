import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { ServiceItem, StaffItem, WorkingHourItem } from '../types';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface StaffTabProps {
  token: string;
  onUnauthorized: () => void;
}

export function StaffTab({ token, onUnauthorized }: StaffTabProps) {
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);

  const [hoursStaffId, setHoursStaffId] = useState<string | null>(null);
  const [workingHours, setWorkingHours] = useState<WorkingHourItem[]>([]);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('18:00');
  const [isDayOff, setIsDayOff] = useState(false);

  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setError(null);
    try {
      const [loadedStaff, loadedServices] = await Promise.all([
        api.listStaff(token),
        api.listServices(token),
      ]);
      setStaffList(loadedStaff);
      setServices(loadedServices);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load staff');
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function loadHours(staffId: string) {
    try {
      setHoursStaffId(staffId);
      setWorkingHours(await api.listWorkingHours(token, staffId));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load working hours');
    }
  }

  function resetForm() {
    setEditingId(null);
    setFullName('');
    setRoleTitle('');
    setPhone('');
    setIsActive(true);
    setSelectedServiceIds([]);
  }

  function startEdit(member: StaffItem) {
    setEditingId(member.id);
    setFullName(member.full_name);
    setRoleTitle(member.role_title ?? '');
    setPhone(member.phone ?? '');
    setIsActive(member.is_active);
    setSelectedServiceIds(member.service_ids ?? []);
  }

  function toggleService(serviceId: string) {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId]
    );
  }

  async function handleStaffSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (editingId) {
        await api.updateStaff(token, editingId, {
          fullName,
          roleTitle: roleTitle || null,
          phone: phone || null,
          isActive,
        });
        await api.setStaffServices(token, editingId, selectedServiceIds);
      } else {
        await api.createStaff(token, {
          fullName,
          roleTitle: roleTitle || null,
          phone: phone || null,
          serviceIds: selectedServiceIds,
        });
      }
      resetForm();
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to save staff member');
    }
  }

  async function handleSaveHour(e: FormEvent) {
    e.preventDefault();
    if (!hoursStaffId) return;
    setError(null);
    try {
      await api.upsertWorkingHour(token, {
        staffId: hoursStaffId,
        dayOfWeek,
        startTime,
        endTime,
        isDayOff,
      });
      await loadHours(hoursStaffId);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to save working hour');
    }
  }

  return (
    <div className="stack">
      <div className="grid-two">
        <section className="card">
          <h2>{editingId ? 'Edit Staff Member' : 'Add Staff Member'}</h2>
          <form onSubmit={handleStaffSubmit} className="stack">
            <label>
              Full Name
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </label>
            <label>
              Role Title
              <input
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="e.g. Specialist"
              />
            </label>
            <label>
              Phone
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+998901234567"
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

            <div>
              <div className="label-title">Assigned Services</div>
              {services.length === 0 ? (
                <p className="muted">Create services first to assign them.</p>
              ) : (
                <div className="checkbox-grid">
                  {services.map((srv) => (
                    <label key={srv.id} className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={selectedServiceIds.includes(srv.id)}
                        onChange={() => toggleService(srv.id)}
                      />
                      {srv.name}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {error && <div className="alert-error">{error}</div>}
            <div className="row-gap">
              <button type="submit" className="btn btn-primary">
                {editingId ? 'Save Changes' : 'Add Staff'}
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
          <h2>Staff Members</h2>
          {staffList.length === 0 ? (
            <p className="muted">No staff members yet.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((m) => (
                    <tr key={m.id}>
                      <td>{m.full_name}</td>
                      <td>{m.role_title || '-'}</td>
                      <td>{m.is_active ? 'Active' : 'Inactive'}</td>
                      <td className="actions-cell">
                        <button
                          type="button"
                          className="btn btn-small btn-secondary"
                          onClick={() => startEdit(m)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-small btn-primary"
                          onClick={() => void loadHours(m.id)}
                        >
                          Hours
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

      {hoursStaffId && (
        <section className="card">
          <div className="section-header">
            <h2>
              Working Hours —{' '}
              {staffList.find((m) => m.id === hoursStaffId)?.full_name ?? 'Staff'}
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setHoursStaffId(null)}
            >
              Close
            </button>
          </div>

          <form onSubmit={handleSaveHour} className="filters">
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value))}
            >
              {DAY_NAMES.map((label, idx) => (
                <option key={label} value={idx}>
                  {label}
                </option>
              ))}
            </select>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={isDayOff}
                onChange={(e) => setIsDayOff(e.target.checked)}
              />
              Day off
            </label>
            <button type="submit" className="btn btn-primary btn-small">
              Save Day
            </button>
          </form>

          {workingHours.length === 0 ? (
            <p className="muted">No working hours configured for this staff member.</p>
          ) : (
            <div className="table-wrap" style={{ marginTop: '12px' }}>
              <table>
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {workingHours.map((wh) => (
                    <tr key={wh.id}>
                      <td>{DAY_NAMES[wh.day_of_week]}</td>
                      <td>{wh.start_time.slice(0, 5)}</td>
                      <td>{wh.end_time.slice(0, 5)}</td>
                      <td>{wh.is_day_off ? 'Day Off' : 'Working'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
