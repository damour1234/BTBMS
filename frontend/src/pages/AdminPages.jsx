import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { apiErrorMessage } from '../services/api';
import { Spinner, Alert, EmptyState, StatusBadge, Field, StatCard, Modal } from '../components/ui';
import { fmtMoney, fmtDate, fmtDateTime, todayStr, downloadCSV } from '../services/utils';
import { PaymentPanel, TicketView, SeatPicker } from './PassengerPages';

function useApiList(url, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { const r = await api.get(url); setData(r.data); }
    catch (e) { setError(apiErrorMessage(e)); }
  }, [url]);
  useEffect(() => { load(); /* eslint-disable-next-line */ }, deps);
  return { data, error, setError, reload: load };
}

const emptyForm = (obj) => Object.fromEntries(Object.keys(obj).map((k) => [k, '']));

// ---------------- Admin dashboard ----------------
export function AdminDashboard() {
  const { data, error } = useApiList('/reports/dashboard');
  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Spinner label="Loading dashboard…" />;
  const s = data.stats;
  return (
    <div>
      <div className="stats">
        <StatCard value={fmtMoney(s.totalRevenue)} label="Total revenue (RWF)" />
        <StatCard value={s.totalBookings} label="Total bookings" />
        <StatCard value={s.paidBookings} label="Paid bookings" />
        <StatCard value={s.pendingBookings} label="Pending payment" />
        <StatCard value={s.totalPassengers} label="Passengers" />
        <StatCard value={s.totalBuses} label="Buses" />
        <StatCard value={s.totalRoutes} label="Routes" />
        <StatCard value={s.upcomingSchedules} label="Upcoming trips" />
        <StatCard value={s.totalTicketsIssued} label="Tickets issued" />
        <StatCard value={s.cancelledBookings} label="Cancelled bookings" />
      </div>
      <div className="card">
        <h3>Recent bookings</h3>
        {data.recentBookings.length === 0 ? <p className="muted">No bookings yet.</p> : (
          <div className="table-wrap" style={{ border: 'none' }}><table className="data">
            <thead><tr><th>Ref</th><th>Passenger</th><th>Route</th><th>Bus</th><th>Travel</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {data.recentBookings.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.bookingRef}</strong></td>
                  <td>{b.passengerName}</td>
                  <td>{b.route?.departure} → {b.route?.destination}</td>
                  <td>{b.bus?.registrationNumber}</td>
                  <td>{fmtDate(b.travelDate)}</td>
                  <td>{fmtMoney(b.totalAmount)}</td>
                  <td><StatusBadge status={b.status} /></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
    </div>
  );
}

// ---------------- Generic CRUD table ----------------
function CrudPage({ title, subtitle, loadUrl, extract, columns, formFields, empty, toPayload, onSave, onDelete, extraActions, freshKey }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState(null); // null | {} new | row edit
  const [form, setForm] = useState({});
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { const r = await api.get(loadUrl); setRows(extract(r.data)); }
    catch (e) { setError(apiErrorMessage(e)); }
  }, [loadUrl]);
  useEffect(() => { load(); }, [load, freshKey]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    if (!search) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) => columns.some((c) => String(c.value(r) ?? '').toLowerCase().includes(q)));
  }, [rows, search, columns]);

  const openNew = () => { setEditing({}); setForm(emptyForm(formFields)); };
  const openEdit = (row) => {
    setEditing(row);
    const f = {};
    for (const field of formFields) f[field.name] = row[field.name] ?? '';
    setForm(f);
  };

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError(''); setSuccess('');
    try {
      await onSave(editing?.id, toPayload ? toPayload(form) : form);
      setSuccess(editing?.id ? 'Record updated successfully.' : 'Record created successfully.');
      setEditing(null); load();
    } catch (err) { setError(apiErrorMessage(err, 'Could not save.')); }
    finally { setBusy(false); }
  };

  const remove = async (row) => {
    if (!window.confirm(`Delete this ${title.replace(/s$/, '').toLowerCase()}? This cannot be undone.`)) return;
    setError(''); setSuccess('');
    try { await onDelete(row.id); setSuccess('Deleted successfully.'); load(); }
    catch (err) { setError(apiErrorMessage(err, 'Could not delete.')); }
  };

  return (
    <div>
      <div className="page-head">
        <div><h1>{title}</h1>{subtitle && <p className="muted" style={{ margin: 0 }}>{subtitle}</p>}</div>
        <div style={{ flex: 1 }} />
        <button className="btn btn-primary" onClick={openNew}>➕ Add new</button>
      </div>
      <Alert>{error}</Alert>
      <Alert type="success">{success}</Alert>
      <div className="toolbar">
        <div className="grow"><input className="input" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search records" /></div>
      </div>
      {!rows && <Spinner label="Loading…" />}
      {rows && filtered.length === 0 && <EmptyState title="No records found" message={search ? 'Try a different search term.' : 'Use “Add new” to create the first record.'} />}
      {rows && filtered.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr>{columns.map((c) => <th key={c.label}>{c.label}</th>)}<th>Actions</th></tr></thead>
          <tbody>
            {filtered.map((row, i) => (
              <tr key={row.id ?? i}>
                {columns.map((c) => <td key={c.label}>{c.value(row)}</td>)}
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn btn-outline btn-sm" onClick={() => openEdit(row)}>Edit</button>{' '}
                  {extraActions?.(row)}
                  <button className="btn btn-danger btn-sm" onClick={() => remove(row)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      {editing && (
        <Modal title={editing.id ? `Edit ${title.replace(/s$/, '').toLowerCase()}` : `Add ${title.replace(/s$/, '').toLowerCase()}`} onClose={() => setEditing(null)}>
          <form onSubmit={save}>
            <div className="form-grid">
              {formFields.map((f) => (
                <Field key={f.name} label={f.label} hint={f.hint}>
                  {f.type === 'select' ? (
                    <select className="input" value={form[f.name] ?? ''} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })} required={f.required}>
                      <option value="">— select —</option>
                      {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : (
                    <input className="input" type={f.type || 'text'} required={f.required} min={f.min} step={f.step} value={form[f.name] ?? ''} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })} placeholder={f.placeholder} />
                  )}
                </Field>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '.6rem', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ---------------- Buses ----------------
export function AdminBusesPage() {
  return (
    <CrudPage
      title="Buses" subtitle="Fleet managed by the administrator. Seats are generated automatically from capacity."
      loadUrl="/buses" extract={(d) => d.buses}
      columns={[
        { label: 'Registration', value: (b) => <strong>{b.registrationNumber}</strong> },
        { label: 'Model', value: (b) => b.nameModel },
        { label: 'Type', value: (b) => b.busType },
        { label: 'Capacity', value: (b) => `${b.seatingCapacity} seats` },
        { label: 'Status', value: (b) => <StatusBadge status={b.status} /> },
      ]}
      formFields={[
        { name: 'registrationNumber', label: 'Registration number', required: true, placeholder: 'RAD 999 X' },
        { name: 'nameModel', label: 'Name / model', required: true, placeholder: 'Scania K410' },
        { name: 'busType', label: 'Bus type', type: 'select', options: [{ value: 'Luxury', label: 'Luxury' }, { value: 'Standard', label: 'Standard' }, { value: 'Mini', label: 'Mini' }] },
        { name: 'seatingCapacity', label: 'Seating capacity', type: 'number', required: true, min: 1, step: 1 },
        { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] },
      ]}
      toPayload={(f) => ({ ...f, seatingCapacity: Number(f.seatingCapacity) })}
      onSave={async (id, p) => (id ? api.put(`/buses/${id}`, p) : api.post('/buses', p))}
      onDelete={async (id) => api.delete(`/buses/${id}`)}
    />
  );
}

// ---------------- Routes ----------------
export function AdminRoutesPage() {
  return (
    <CrudPage
      title="Routes" subtitle="Travel routes with distance and ticket price."
      loadUrl="/routes" extract={(d) => d.routes}
      columns={[
        { label: 'From', value: (r) => <strong>{r.departure}</strong> },
        { label: 'To', value: (r) => r.destination },
        { label: 'Distance', value: (r) => (r.distanceKm ? `${r.distanceKm} km` : '—') },
        { label: 'Ticket price', value: (r) => fmtMoney(r.ticketPrice) },
        { label: 'Status', value: (r) => <StatusBadge status={r.status} /> },
      ]}
      formFields={[
        { name: 'departure', label: 'Departure location', required: true, placeholder: 'Kigali' },
        { name: 'destination', label: 'Destination', required: true, placeholder: 'Musanze' },
        { name: 'distanceKm', label: 'Distance (km)', type: 'number', min: 0, step: '0.01' },
        { name: 'ticketPrice', label: 'Ticket price (RWF)', type: 'number', required: true, min: 1, step: 1 },
        { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] },
      ]}
      toPayload={(f) => ({ ...f, ticketPrice: Number(f.ticketPrice), distanceKm: f.distanceKm ? Number(f.distanceKm) : null })}
      onSave={async (id, p) => (id ? api.put(`/routes/${id}`, p) : api.post('/routes', p))}
      onDelete={async (id) => api.delete(`/routes/${id}`)}
    />
  );
}

// ---------------- Schedules ----------------
function ScheduleForm({ buses, routes, initial, onClose, onDone }) {
  const [form, setForm] = useState(initial || { busId: '', routeId: '', travelDate: todayStr(), departureTime: '07:00', arrivalTime: '', ticketPrice: '', status: 'scheduled' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const selectedRoute = routes.find((r) => Number(r.id) === Number(form.routeId));
  const isEdit = Boolean(initial?.id);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const payload = {
      busId: Number(form.busId), routeId: Number(form.routeId),
      travelDate: form.travelDate, departureTime: form.departureTime,
      arrivalTime: form.arrivalTime || null,
      ticketPrice: form.ticketPrice === '' ? undefined : Number(form.ticketPrice),
      status: form.status,
    };
    try {
      if (isEdit) await api.put(`/schedules/${initial.id}`, payload);
      else await api.post('/schedules', payload);
      onDone();
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={isEdit ? 'Edit schedule' : 'Create schedule'} onClose={onClose}>
      <Alert>{error}</Alert>
      <form onSubmit={submit}>
        <Field label="Bus">
          <select className="input" required value={form.busId} onChange={(e) => setForm({ ...form, busId: e.target.value })}>
            <option value="">— select bus —</option>
            {buses.map((b) => <option key={b.id} value={b.id}>{b.registrationNumber} · {b.nameModel} ({b.seatingCapacity} seats)</option>)}
          </select>
        </Field>
        <Field label="Route" hint={selectedRoute ? `Default price: ${fmtMoney(selectedRoute.ticketPrice)}` : ''}>
          <select className="input" required value={form.routeId} onChange={(e) => setForm({ ...form, routeId: e.target.value })}>
            <option value="">— select route —</option>
            {routes.map((r) => <option key={r.id} value={r.id}>{r.departure} → {r.destination}</option>)}
          </select>
        </Field>
        <div className="form-grid">
          <Field label="Travel date"><input type="date" className="input" required value={form.travelDate} onChange={(e) => setForm({ ...form, travelDate: e.target.value })} /></Field>
          <Field label="Status">
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option>
            </select>
          </Field>
          <Field label="Departure time"><input type="time" className="input" required value={form.departureTime} onChange={(e) => setForm({ ...form, departureTime: e.target.value })} /></Field>
          <Field label="Arrival time"><input type="time" className="input" value={form.arrivalTime || ''} onChange={(e) => setForm({ ...form, arrivalTime: e.target.value })} /></Field>
        </div>
        <Field label="Ticket price (RWF)" hint="Leave blank to use the route price.">
          <input type="number" className="input" min="1" step="1" value={form.ticketPrice ?? ''} onChange={(e) => setForm({ ...form, ticketPrice: e.target.value })} />
        </Field>
        <div style={{ display: 'flex', gap: '.6rem', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save schedule'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminSchedulesPage() {
  const [schedules, setSchedules] = useState(null);
  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [modal, setModal] = useState(null); // null | 'new' | schedule row

  const load = useCallback(async () => {
    setError('');
    try {
      const [s, b, r] = await Promise.all([
        api.get(`/schedules?status=${showAll ? '' : 'scheduled'}`),
        api.get('/buses').catch(() => ({ data: { buses: [] } })),
        api.get('/routes').catch(() => ({ data: { routes: [] } })),
      ]);
      setSchedules(s.data.schedules); setBuses(b.data.buses); setRoutes(r.data.routes);
    } catch (e) { setError(apiErrorMessage(e)); }
  }, [showAll]);

  useEffect(() => { load(); }, [load]);

  const cancel = async (id) => {
    if (!window.confirm('Cancel this schedule? Existing bookings stay on record but the trip will no longer be bookable.')) return;
    try { const { data } = await api.post(`/schedules/${id}/cancel`); setSuccess(data.message); load(); }
    catch (e) { setError(apiErrorMessage(e)); }
  };
  const remove = async (id) => {
    if (!window.confirm('Delete this schedule?')) return;
    try { const { data } = await api.delete(`/schedules/${id}`); setSuccess(data.message); load(); }
    catch (e) { setError(apiErrorMessage(e)); }
  };

  return (
    <div>
      <div className="page-head">
        <div><h1>Schedules</h1><p className="muted" style={{ margin: 0 }}>Trips: bus + route + date/time. Seat availability is tracked per schedule.</p></div>
        <div style={{ flex: 1 }} />
        <button className="btn btn-outline btn-sm" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show scheduled only' : 'Show all statuses'}</button>
        <button className="btn btn-primary" onClick={() => setModal('new')}>➕ Create schedule</button>
      </div>
      <Alert>{error}</Alert>
      <Alert type="success">{success}</Alert>
      {!schedules && <Spinner />}
      {schedules && schedules.length === 0 && <EmptyState title="No schedules" message="Create a schedule to start selling tickets." />}
      {schedules && schedules.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Date</th><th>Time</th><th>Route</th><th>Bus</th><th>Price</th><th>Seats left</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {schedules.map((s) => (
              <tr key={s.id}>
                <td>{fmtDate(s.travelDate)}</td>
                <td>{s.departureTime} → {s.arrivalTime || '—'}</td>
                <td>{s.route?.departure} → {s.route?.destination}</td>
                <td>{s.bus?.registrationNumber}</td>
                <td>{fmtMoney(s.ticketPrice)}</td>
                <td>{s.availableSeats}/{s.totalSeats}</td>
                <td><StatusBadge status={s.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn btn-outline btn-sm" onClick={() => setModal(s)}>Edit</button>{' '}
                  {s.status === 'scheduled' && <button className="btn btn-amber btn-sm" onClick={() => cancel(s.id)}>Cancel trip</button>}{' '}
                  <button className="btn btn-danger btn-sm" onClick={() => remove(s.id)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {modal && (
        <ScheduleForm
          buses={buses} routes={routes}
          initial={modal === 'new' ? null : { id: modal.id, busId: modal.busId, routeId: modal.routeId, travelDate: String(modal.travelDate).slice(0, 10), departureTime: modal.departureTime, arrivalTime: modal.arrivalTime || '', ticketPrice: modal.ticketPrice, status: modal.status }}
          onClose={() => setModal(null)}
          onDone={() => { setModal(null); setSuccess('Schedule saved.'); load(); }}
        />
      )}
    </div>
  );
}

// ---------------- Admin bookings / payments / tickets ----------------
export function AdminBookingsPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    setError('');
    const q = new URLSearchParams();
    if (search) q.set('search', search);
    if (status) q.set('status', status);
    try { const { data } = await api.get(`/bookings?${q}`); setRows(data.bookings); }
    catch (e) { setError(apiErrorMessage(e)); }
  }, [search, status]);
  useEffect(() => { load(); }, [load]);

  const cancel = async (id) => {
    if (!window.confirm('Cancel this booking?')) return;
    try { const { data } = await api.post(`/bookings/${id}/cancel`); setSuccess(data.message); load(); }
    catch (e) { setError(apiErrorMessage(e)); }
  };

  return (
    <div>
      <div className="page-head"><h1>Bookings</h1></div>
      <Alert>{error}</Alert><Alert type="success">{success}</Alert>
      <div className="toolbar">
        <div className="grow"><input className="input" placeholder="Search by booking ref or passenger…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <select className="input" style={{ width: 180 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option><option value="pending">Pending</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option>
        </select>
      </div>
      {!rows && <Spinner />}
      {rows && rows.length === 0 && <EmptyState title="No bookings found" />}
      {rows && rows.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Ref</th><th>Passenger</th><th>Route / Bus</th><th>Travel</th><th>Seats</th><th>Amount</th><th>Status</th><th>Ticket</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id}>
                <td><strong>{b.bookingRef}</strong><br /><span className="muted small">{fmtDateTime(b.createdAt)}</span></td>
                <td>{b.passengerName}</td>
                <td>{b.route?.departure} → {b.route?.destination}<br /><span className="muted small">{b.bus?.registrationNumber}</span></td>
                <td>{fmtDate(b.travelDate)}<br /><span className="muted small">{b.schedule?.departureTime}</span></td>
                <td>{b.seatNumbers?.join(', ')}</td>
                <td>{fmtMoney(b.totalAmount)}</td>
                <td><StatusBadge status={b.status} /></td>
                <td>{b.ticket ? <Link to={`/admin/tickets/${b.ticket.id}`}>{b.ticket.ticketNumber}</Link> : <span className="muted small">—</span>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {b.status === 'pending' && <Link to={`/admin/bookings/${b.id}/pay`} className="btn btn-amber btn-sm">Record payment</Link>}{' '}
                  {b.status !== 'cancelled' && <button className="btn btn-outline btn-sm" onClick={() => cancel(b.id)}>Cancel</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

export function AdminBookingPayPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  return (
    <div>
      <h1>Record payment</h1>
      <PaymentPanel bookingId={bookingId} backTo="/admin/bookings" onSuccess={() => navigate('/admin/payments')} />
    </div>
  );
}

export function AdminPaymentsPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    try { const { data } = await api.get(`/payments${status ? `?status=${status}` : ''}`); setRows(data.payments); }
    catch (e) { setError(apiErrorMessage(e)); }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const verify = async (id, newStatus) => {
    try {
      const { data } = await api.post(`/payments/${id}/verify`, { status: newStatus });
      setSuccess(data.message); load();
    } catch (e) { setError(apiErrorMessage(e)); }
  };

  const total = (rows || []).filter((p) => p.status === 'successful').reduce((s, p) => s + Number(p.amount), 0);

  return (
    <div>
      <div className="page-head"><div><h1>Payments</h1><p className="muted" style={{ margin: 0 }}>Successful revenue: <strong>{fmtMoney(total)}</strong></p></div></div>
      <Alert>{error}</Alert><Alert type="success">{success}</Alert>
      <div className="toolbar">
        <select className="input" style={{ width: 200 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option><option value="successful">Successful</option><option value="failed">Failed</option><option value="pending">Pending</option><option value="refunded">Refunded</option>
        </select>
      </div>
      {!rows && <Spinner />}
      {rows && rows.length === 0 && <EmptyState title="No payments found" />}
      {rows && rows.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Transaction ref</th><th>Booking</th><th>Passenger</th><th>Method</th><th>Amount</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.transactionRef}</strong></td>
                <td>{p.booking?.bookingRef || `#${p.bookingId}`}</td>
                <td>{p.booking?.passengerName}</td>
                <td>{p.method}</td>
                <td>{fmtMoney(p.amount)}</td>
                <td>{fmtDateTime(p.paymentDate || p.createdAt)}</td>
                <td><StatusBadge status={p.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {p.status !== 'successful' && <button className="btn btn-primary btn-sm" onClick={() => verify(p.id, 'successful')}>Verify</button>}{' '}
                  {p.status === 'successful' && <button className="btn btn-outline btn-sm" onClick={() => verify(p.id, 'refunded')}>Refund</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

export function AdminTicketsPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    try { const { data } = await api.get('/tickets'); setRows(data.tickets); }
    catch (e) { setError(apiErrorMessage(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = (rows || []).filter((t) => !search || t.ticketNumber.toLowerCase().includes(search.toLowerCase()) || (t.passengerName || '').toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      <div className="page-head"><h1>Tickets</h1></div>
      <Alert>{error}</Alert>
      <div className="toolbar"><div className="grow"><input className="input" placeholder="Search ticket number or passenger…" value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>
      {!rows && <Spinner />}
      {rows && filtered.length === 0 && <EmptyState title="No tickets issued yet" message="Tickets are generated automatically after successful payment." />}
      {rows && filtered.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Ticket no.</th><th>Passenger</th><th>Route</th><th>Date</th><th>Seat(s)</th><th>Bus</th><th>Paid</th><th></th></tr></thead>
          <tbody>
            {filtered.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.ticketNumber}</strong></td>
                <td>{t.passengerName}</td>
                <td>{t.departure} → {t.destination}</td>
                <td>{fmtDate(t.travelDate)}<br /><span className="muted small">{t.departureTime}</span></td>
                <td>{t.seatNumber}</td>
                <td>{t.bus?.registrationNumber}</td>
                <td>{fmtMoney(t.amountPaid)}</td>
                <td><Link className="btn btn-outline btn-sm" to={`/admin/tickets/${t.id}`}>View</Link></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

export function AdminTicketDetailPage() {
  const { id } = useParams();
  const [bookingId, setBookingId] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get(`/tickets/${id}`)
      .then((r) => setBookingId(r.data.ticket.bookingId))
      .catch((e) => setError(apiErrorMessage(e)));
  }, [id]);
  return (
    <div>
      <h1>Ticket detail</h1>
      <Alert>{error}</Alert>
      {bookingId ? <TicketView bookingId={bookingId} /> : (!error && <Spinner />)}
      <p className="center" style={{ marginTop: '1rem' }}><Link to="/admin/tickets">← All tickets</Link></p>
    </div>
  );
}

// ---------------- Passengers & staff ----------------
export function AdminUsersPage() {
  return (
    <CrudPage
      title="Users" subtitle="Passengers, ticket officers and administrators."
      loadUrl="/users" extract={(d) => d.users}
      columns={[
        { label: 'Name', value: (u) => <strong>{u.fullName}</strong> },
        { label: 'Email', value: (u) => u.email },
        { label: 'Phone', value: (u) => u.phone || '—' },
        { label: 'Role', value: (u) => <span className="badge badge-blue" style={{ textTransform: 'capitalize' }}>{u.role}</span> },
        { label: 'Status', value: (u) => <StatusBadge status={u.status} /> },
        { label: 'Joined', value: (u) => fmtDate(u.createdAt) },
      ]}
      formFields={[
        { name: 'fullName', label: 'Full name', required: true },
        { name: 'email', label: 'Email', type: 'email', required: true, hint: 'Required when creating.' },
        { name: 'phone', label: 'Phone' },
        { name: 'password', label: 'Password', type: 'password', hint: 'Required on create; leave blank on edit to keep current.' },
        { name: 'role', label: 'Role', type: 'select', options: [{ value: 'passenger', label: 'Passenger' }, { value: 'officer', label: 'Ticket Officer' }, { value: 'admin', label: 'Administrator' }] },
        { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'disabled', label: 'Disabled' }] },
      ]}
      toPayload={(f) => ({ fullName: f.fullName, email: f.email, phone: f.phone || null, role: f.role || 'passenger', status: f.status || 'active', ...(f.password ? { password: f.password } : {}) })}
      onSave={async (id, p) => (id ? api.put(`/users/${id}`, p) : api.post('/users', p))}
      onDelete={async (id) => api.delete(`/users/${id}`)}
    />
  );
}

// ---------------- Reports ----------------
export function AdminReportsPage() {
  const [tab, setTab] = useState('daily');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    const url = tab === 'revenue' ? '/reports/revenue' : tab === 'per-bus' ? '/reports/per-bus' : tab === 'passengers' ? '/reports/passengers' : tab === 'cancelled' ? '/reports/cancelled' : tab === 'schedules' ? '/reports/schedules' : `/reports/${tab}`;
    try { const r = await api.get(`${url}?${q}`); setData(r.data); }
    catch (e) { setError(apiErrorMessage(e, 'Only administrators and officers can view reports.')); }
    finally { setLoading(false); }
  }, [tab, from, to]);

  useEffect(() => { load(); }, [load]);

  const exportBookings = () => {
    const rows = [['Booking Ref', 'Passenger', 'Route', 'Bus', 'Travel Date', 'Seats', 'Amount (RWF)', 'Status']];
    (data.bookings || []).forEach((b) => rows.push([b.bookingRef, b.passengerName, `${b.route?.departure || ''} -> ${b.route?.destination || ''}`, b.bus?.registrationNumber || '', String(b.travelDate || '').slice(0, 10), (b.seatNumbers || []).join(' '), b.totalAmount, b.status]));
    downloadCSV(`${tab}-report.csv`, rows);
  };
  const exportRevenue = () => {
    const rows = [['Date', 'Transaction Ref', 'Method', 'Amount (RWF)', 'Status']];
    (data.payments || []).forEach((p) => rows.push([String(p.paymentDate || '').slice(0, 10), p.transactionRef, p.method, p.amount, p.status]));
    rows.push(['TOTAL', '', '', data.totalRevenue, '']);
    downloadCSV('revenue-report.csv', rows);
  };

  const tabs = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['revenue', 'Revenue'], ['per-bus', 'Tickets per Bus'], ['passengers', 'Passengers'], ['schedules', 'Bus Schedules'], ['cancelled', 'Cancelled']];

  return (
    <div>
      <div className="page-head"><h1>Reports</h1></div>
      <div className="tabs">
        {tabs.map(([v, l]) => <button key={v} className={`tab ${tab === v ? 'active' : ''}`} onClick={() => setTab(v)}>{l}</button>)}
      </div>
      <div className="toolbar card" style={{ padding: '1rem' }}>
        <Field label="From date"><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To date"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <button className="btn btn-outline" onClick={() => { setFrom(''); setTo(''); }}>Clear dates</button>
        <div style={{ flex: 1 }} />
        {(tab === 'daily' || tab === 'weekly' || tab === 'monthly' || tab === 'cancelled') && data?.bookings && <button className="btn btn-primary" onClick={exportBookings}>⬇ Export CSV</button>}
        {tab === 'revenue' && data?.payments && <button className="btn btn-primary" onClick={exportRevenue}>⬇ Export CSV</button>}
      </div>
      <Alert>{error}</Alert>
      {loading && <Spinner label="Generating report…" />}
      {!loading && data && (
        <>
          {data.summary && (
            <div className="stats">
              <StatCard value={data.summary.totalBookings} label="Bookings" />
              <StatCard value={data.summary.paidBookings} label="Paid" />
              <StatCard value={data.summary.pendingBookings} label="Pending" />
              <StatCard value={data.summary.cancelledBookings} label="Cancelled" />
              <StatCard value={fmtMoney(data.summary.totalRevenue)} label="Revenue" />
            </div>
          )}
          {data.label && <p className="muted">Period: <strong>{data.label}</strong>{data.from && ` (${data.from} → ${data.to})`}</p>}

          {(tab === 'daily' || tab === 'weekly' || tab === 'monthly' || tab === 'cancelled') && (
            data.bookings?.length ? (
              <div className="table-wrap"><table className="data">
                <thead><tr><th>Ref</th><th>Passenger</th><th>Route</th><th>Bus</th><th>Travel</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>{data.bookings.map((b) => (
                  <tr key={b.id}><td><strong>{b.bookingRef}</strong></td><td>{b.passengerName}</td><td>{b.route?.departure} → {b.route?.destination}</td><td>{b.bus?.registrationNumber}</td><td>{fmtDate(b.travelDate)}</td><td>{fmtMoney(b.totalAmount)}</td><td><StatusBadge status={b.status} /></td></tr>
                ))}</tbody>
              </table></div>
            ) : <EmptyState title="No bookings in this period" />
          )}

          {tab === 'revenue' && (
            <>
              <div className="stats">
                <StatCard value={fmtMoney(data.totalRevenue)} label="Total revenue" />
                <StatCard value={data.paymentCount} label="Successful payments" />
                {(data.byMethod || []).map((m) => <StatCard key={m.method} value={fmtMoney(m.amount)} label={`Via ${m.method}`} />)}
              </div>
              <div className="table-wrap"><table className="data">
                <thead><tr><th>Date</th><th>Transaction</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>{(data.payments || []).map((p) => (
                  <tr key={p.id}><td>{fmtDate(p.paymentDate)}</td><td>{p.transactionRef}</td><td>{p.method}</td><td>{fmtMoney(p.amount)}</td><td><StatusBadge status={p.status} /></td></tr>
                ))}</tbody>
              </table></div>
            </>
          )}

          {tab === 'per-bus' && (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Bus</th><th>Model</th><th>Schedules</th><th>Bookings</th><th>Tickets sold</th><th>Revenue</th></tr></thead>
              <tbody>{(data.buses || []).map((r) => (
                <tr key={r.bus.id}><td><strong>{r.bus.registrationNumber}</strong></td><td>{r.bus.nameModel}</td><td>{r.schedules}</td><td>{r.bookings}</td><td>{r.ticketsSold}</td><td>{fmtMoney(r.revenue)}</td></tr>
              ))}</tbody>
            </table></div>
          )}

          {tab === 'passengers' && (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Bookings</th><th>Paid bookings</th><th>Total paid</th></tr></thead>
              <tbody>{(data.passengers || []).map((p) => (
                <tr key={p.id}><td><strong>{p.fullName}</strong></td><td>{p.email}</td><td>{p.phone || '—'}</td><td>{p.bookingsCount}</td><td>{p.paidBookings}</td><td>{fmtMoney(p.totalPaid)}</td></tr>
              ))}</tbody>
            </table></div>
          )}

          {tab === 'schedules' && (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Date</th><th>Route</th><th>Bus</th><th>Bookings</th><th>Tickets sold</th><th>Revenue</th><th>Status</th></tr></thead>
              <tbody>{(data.schedules || []).map((s) => (
                <tr key={s.id}><td>{fmtDate(s.travelDate)} {s.departureTime}</td><td>{s.route?.departure} → {s.route?.destination}</td><td>{s.bus?.registrationNumber}</td><td>{s.bookings}</td><td>{s.ticketsSold}</td><td>{fmtMoney(s.revenue)}</td><td><StatusBadge status={s.status} /></td></tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------- Ticket officer pages ----------------
export function OfficerDashboard() {
  const { data, error } = useApiList('/reports/dashboard');
  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;
  const s = data.stats;
  return (
    <div>
      <div className="stats">
        <StatCard value={s.totalBookings} label="Bookings today (system)" />
        <StatCard value={s.paidBookings} label="Paid bookings" />
        <StatCard value={fmtMoney(s.totalRevenue)} label="Revenue collected" />
        <StatCard value={s.upcomingSchedules} label="Upcoming trips" />
      </div>
      <div className="grid2">
        <div className="card"><h3>🎟️ Walk-in booking</h3><p className="muted">Register a passenger at the office, allocate seats and record cash/Mobile Money payment.</p><Link to="/officer/book" className="btn btn-primary">New walk-in booking</Link></div>
        <div className="card"><h3>Recent bookings</h3>
          {data.recentBookings.slice(0, 6).map((b) => (
            <p key={b.id} className="small" style={{ marginBottom: '.4rem' }}><strong>{b.bookingRef}</strong> · {b.passengerName} · {b.route?.departure} → {b.route?.destination} <StatusBadge status={b.status} /></p>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OfficerBookPage() {
  const [schedules, setSchedules] = useState(null);
  const [scheduleId, setScheduleId] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/schedules').then((r) => setSchedules(r.data.schedules)).catch((e) => setError(apiErrorMessage(e)));
  }, []);
  return (
    <div>
      <Alert>{error}</Alert>
      <div className="card" style={{ marginBottom: '1.2rem' }}>
        <h3>1. Choose a trip</h3>
        <Field label="Schedule">
          <select className="input" value={scheduleId} onChange={(e) => setScheduleId(e.target.value)}>
            <option value="">— select trip —</option>
            {(schedules || []).map((s) => <option key={s.id} value={s.id}>{fmtDate(s.travelDate)} {s.departureTime} · {s.route?.departure} → {s.route?.destination} · {s.bus?.registrationNumber} · {s.availableSeats} seats free</option>)}
          </select>
        </Field>
      </div>
      {scheduleId && (
        <>
          <h3 style={{ marginBottom: '.8rem' }}>2. Allocate seats &amp; passenger</h3>
          <SeatPicker scheduleId={scheduleId} allowStaffPassenger />
        </>
      )}
      {!scheduleId && <p className="muted">Select a trip above to see its seat map.</p>}
    </div>
  );
}

export function OfficerBookingsPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    try { const { data } = await api.get(`/bookings${search ? `?search=${encodeURIComponent(search)}` : ''}`); setRows(data.bookings); }
    catch (e) { setError(apiErrorMessage(e)); }
  }, [search]);
  useEffect(() => { load(); }, [load]);
  return (
    <div>
      <div className="page-head"><h1>Bookings</h1><div style={{ flex: 1 }} /><Link to="/officer/book" className="btn btn-primary">➕ New walk-in</Link></div>
      <Alert>{error}</Alert>
      <div className="toolbar"><div className="grow"><input className="input" placeholder="Search ref or passenger…" value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>
      {!rows && <Spinner />}
      {rows && rows.length === 0 && <EmptyState title="No bookings found" />}
      {rows && rows.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Ref</th><th>Passenger</th><th>Trip</th><th>Seats</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{rows.map((b) => (
            <tr key={b.id}>
              <td><strong>{b.bookingRef}</strong></td><td>{b.passengerName}</td>
              <td>{b.route?.departure} → {b.route?.destination}<br /><span className="muted small">{fmtDate(b.travelDate)} {b.schedule?.departureTime} · {b.bus?.registrationNumber}</span></td>
              <td>{b.seatNumbers?.join(', ')}</td><td>{fmtMoney(b.totalAmount)}</td><td><StatusBadge status={b.status} /></td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {b.status === 'pending' && <Link to={`/officer/bookings/${b.id}/pay`} className="btn btn-amber btn-sm">Record payment</Link>}{' '}
                {b.status === 'paid' && <Link to={`/officer/bookings/${b.id}/ticket`} className="btn btn-primary btn-sm">Print ticket</Link>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

export function OfficerBookingPayPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  return (
    <div>
      <h1>Record payment</h1>
      <PaymentPanel bookingId={bookingId} backTo="/officer/bookings" onSuccess={() => navigate(`/officer/bookings/${bookingId}/ticket`)} />
    </div>
  );
}

export function OfficerPaymentsPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/payments').then((r) => setRows(r.data.payments)).catch((e) => setError(apiErrorMessage(e)));
  }, []);
  return (
    <div>
      <h1>Payments</h1>
      <Alert>{error}</Alert>
      {!rows && <Spinner />}
      {rows && rows.length === 0 && <EmptyState title="No payments recorded yet" />}
      {rows && rows.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Transaction</th><th>Booking</th><th>Passenger</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{rows.map((p) => (
            <tr key={p.id}><td>{p.transactionRef}</td><td>{p.booking?.bookingRef}</td><td>{p.booking?.passengerName}</td><td>{p.method}</td><td>{fmtMoney(p.amount)}</td><td><StatusBadge status={p.status} /></td></tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

export function OfficerTicketPage() {
  const { bookingId } = useParams();
  return (
    <div>
      <h1>Ticket — ready to print</h1>
      <TicketView bookingId={bookingId} />
      <p className="center" style={{ marginTop: '1rem' }}><Link to="/officer/bookings">← Back to bookings</Link></p>
    </div>
  );
}
