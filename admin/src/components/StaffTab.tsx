import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { ServiceItem, StaffItem } from '../types';

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

interface DayDraft {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isDayOff: boolean;
}

function defaultWeekDraft(): DayDraft[] {
  return DAY_NAMES.map((_, dayOfWeek) => ({
    dayOfWeek,
    startTime: '09:00',
    endTime: '18:00',
    isDayOff: dayOfWeek === 0,
  }));
}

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
  const [weekDraft, setWeekDraft] = useState<DayDraft[]>(defaultWeekDraft);
  const [hoursSavedMessage, setHoursSavedMessage] = useState<string | null>(null);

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
    setHoursSavedMessage(null);
    try {
      setHoursStaffId(staffId);
      const existing = await api.listWorkingHours(token, staffId);
      const map = new Map(existing.map((w) => [w.day_of_week, w]));
      setWeekDraft(
        DAY_NAMES.map((_, dayOfWeek) => {
          const found = map.get(dayOfWeek);
          if (found) {
            return {
              dayOfWeek,
              startTime: found.start_time.slice(0, 5),
              endTime: found.end_time.slice(0, 5),
              isDayOff: found.is_day_off,
            };
          }
          return {
            dayOfWeek,
            startTime: '09:00',
            endTime: '18:00',
            isDayOff: dayOfWeek === 0,
          };
        })
      );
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

  async function handleSaveWeek(e: FormEvent) {
    e.preventDefault();
    if (!hoursStaffId) return;
    setError(null);
    setHoursSavedMessage(null);
    try {
      await api.bulkUpsertWorkingHours(token, hoursStaffId, weekDraft);
      setHoursSavedMessage('Weekly schedule saved!');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to save working hours');
    }
  }

  function updateDayDraft(dayOfWeek: number, patch: Partial<DayDraft>) {
    setWeekDraft((prev) =>
      prev.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...patch } : d))
    );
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
                    <th>Services</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((m) => (
                    <tr key={m.id}>
                      <td>{m.full_name}</td>
                      <td>{m.role_title || '-'}</td>
                      <td>{m.service_ids?.length ?? 0}</td>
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
                          Schedule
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
            <div>
              <h2>
                Weekly Working Hours —{' '}
                {staffList.find((m) => m.id === hoursStaffId)?.full_name ?? 'Staff'}
              </h2>
              <p className="muted small">Configure all 7 days and save in one click</p>
            </div>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setWeekDraft(defaultWeekDraft())}
              >
                Preset Mon–Sat 09:00–18:00
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setHoursStaffId(null)}
              >
                Close
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveWeek} className="stack">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Day Off</th>
                  </tr>
                </thead>
                <tbody>
                  {weekDraft.map((d) => (
                    <tr key={d.dayOfWeek}>
                      <td>{DAY_NAMES[d.dayOfWeek]}</td>
                      <td>
                        <input
                          type="time"
                          disabled={d.isDayOff}
                          value={d.startTime}
                          onChange={(e) =>
                            updateDayDraft(d.dayOfWeek, { startTime: e.target.value })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="time"
                          disabled={d.isDayOff}
                          value={d.endTime}
                          onChange={(e) =>
                            updateDayDraft(d.dayOfWeek, { endTime: e.target.value })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={d.isDayOff}
                          onChange={(e) =>
                            updateDayDraft(d.dayOfWeek, { isDayOff: e.target.checked })
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hoursSavedMessage && <div className="alert-success">{hoursSavedMessage}</div>}
            <div>
              <button type="submit" className="btn btn-primary">
                Save Weekly Schedule
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
