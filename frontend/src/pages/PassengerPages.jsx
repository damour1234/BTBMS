import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api, { apiErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Spinner, Alert, EmptyState, StatusBadge, Field } from '../components/ui';
import { fmtMoney, fmtDate, fmtDateTime, todayStr } from '../services/utils';

export function BookingFlowBar({ step }) {
  const steps = ['1 · Trip', '2 · Seats', '3 · Payment', '4 · E-Ticket'];
  return (
    <div className="tabs" aria-label="Booking progress">
      {steps.map((s, i) => <span key={s} className={`tab ${step === i + 1 ? 'active' : ''}`}>{s}</span>)}
    </div>
  );
}

export function SearchPage() {
  const [params] = useSearchParams();
  const [routes, setRoutes] = useState([]);
  const [schedules, setSchedules] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    departure: params.get('from') || '',
    destination: params.get('to') || '',
    date: params.get('date') || '',
  });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const q = new URLSearchParams();
    if (filters.departure) q.set('departure', filters.departure);
    if (filters.destination) q.set('destination', filters.destination);
    if (filters.date) q.set('date', filters.date);
    try {
      const { data } = await api.get(`/schedules?${q.toString()}`);
      setSchedules(data.schedules);
    } catch (e) { setError(apiErrorMessage(e)); setSchedules([]); }
    finally { setLoading(false); }
  }, [filters]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/routes?status=active').then((r) => setRoutes(r.data.routes)).catch(() => {}); }, []);

  const cities = useMemo(() => [...new Set(routes.flatMap((r) => [r.departure, r.destination]))].sort(), [routes]);

  return (
    <div className="wrap section">
      <BookingFlowBar step={1} />
      <h1>Find your bus</h1>
      <p className="muted">Search upcoming trips, then choose your seat.</p>
      <Alert>{error}</Alert>
      <form className="card" style={{ marginBottom: '1.2rem' }} onSubmit={(e) => { e.preventDefault(); load(); }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: '1rem', alignItems: 'end' }}>
          <Field label="From">
            <select className="input" value={filters.departure} onChange={(e) => setFilters({ ...filters, departure: e.target.value })}>
              <option value="">Anywhere</option>{cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="To">
            <select className="input" value={filters.destination} onChange={(e) => setFilters({ ...filters, destination: e.target.value })}>
              <option value="">Any destination</option>{cities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Travel date">
            <input type="date" className="input" value={filters.date} min={todayStr()} onChange={(e) => setFilters({ ...filters, date: e.target.value })} />
          </Field>
          <button className="btn btn-primary" type="submit">🔍 Search</button>
        </div>
      </form>

      {loading && <Spinner label="Searching buses…" />}
      {!loading && schedules?.length === 0 && (
        <EmptyState title="No buses found for this search" message="Try a different date or route — new schedules are added regularly." />
      )}
      <div className="trip-grid">
        {(schedules || []).map((s) => (
          <article key={s.id} className="trip-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="route-line small"><span>{s.route?.departure}</span><span className="route-arrow">→</span><span>{s.route?.destination}</span></div>
              <StatusBadge status={s.status} />
            </div>
            <div className="muted small">
              🗓️ {fmtDate(s.travelDate)}<br />
              🕖 Departs {s.departureTime} · Arrives {s.arrivalTime || '—'}<br />
              🚌 {s.bus?.registrationNumber} · {s.bus?.nameModel} ({s.bus?.busType})
            </div>
            <div className="price">{fmtMoney(s.ticketPrice)} <span className="small muted" style={{ fontFamily: 'Inter' }}>per seat</span></div>
            <div className="small muted">{s.availableSeats} of {s.totalSeats} seats available</div>
            <div className="seatbar"><div style={{ width: s.totalSeats ? `${(s.availableSeats / s.totalSeats) * 100}%` : '0%' }} /></div>
            <Link to={`/book/${s.id}/seats`} className="btn btn-primary btn-block" style={{ marginTop: '.3rem' }} aria-disabled={s.availableSeats === 0}>
              {s.availableSeats === 0 ? 'Fully booked' : 'Select seats →'}
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}

// Shared seat-picker used by passengers (booking) and officers (walk-in)
export function SeatPicker({ scheduleId, allowStaffPassenger = false }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [passengerName, setPassengerName] = useState('');
  const navigate = useNavigate();
  const { user } = useAuth();

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get(`/schedules/${scheduleId}/seats`);
      setData(data);
    } catch (e) { setError(apiErrorMessage(e)); }
  }, [scheduleId]);

  useEffect(() => { load(); }, [load]);

  const toggle = (seat) => {
    if (seat.status === 'booked') return;
    setSelected((prev) => prev.includes(seat.id) ? prev.filter((id) => id !== seat.id) : [...prev, seat.id]);
  };

  const price = data?.schedulePrice;

  const submitBooking = async (e) => {
    e.preventDefault();
    if (!selected.length) return setError('Please select at least one seat.');
    setBusy(true); setError('');
    try {
      const payload = { scheduleId: Number(scheduleId), seatIds: selected };
      if (allowStaffPassenger && passengerName.trim()) payload.passengerName = passengerName.trim();
      const { data } = await api.post('/bookings', payload);
      const booking = data.booking;
      if (allowStaffPassenger) {
        navigate(`/officer/bookings/${booking.id}/pay`);
      } else {
        navigate(`/book/${booking.id}/pay`);
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not create booking.'));
      load();
    } finally { setBusy(false); }
  };

  if (!data && !error) return <Spinner label="Loading seat map…" />;

  const ticketPrice = data?.ticketPrice || price || 0;
  const total = ticketPrice * selected.length;
  const selectedNumbers = (data?.seats || []).filter((s) => selected.includes(s.id)).map((s) => s.seatNumber);

  return (
    <div className="grid2" style={{ alignItems: 'start' }}>
      <div className="card">
        <h3>Choose your seat{allowStaffPassenger ? ' for the passenger' : ''}</h3>
        <Alert>{error}</Alert>
        {data && (
          <>
            <div className="bus-front">— DRIVER · FRONT —</div>
            <div className="seatmap" role="group" aria-label="Bus seats">
              {data.seats.map((seat) => (
                <button
                  key={seat.id}
                  type="button"
                  className={`seat ${selected.includes(seat.id) ? 'selected' : ''} ${seat.status === 'booked' ? 'booked' : ''}`}
                  disabled={seat.status === 'booked'}
                  onClick={() => toggle(seat)}
                  aria-pressed={selected.includes(seat.id)}
                  aria-label={`Seat ${seat.seatNumber} ${seat.status === 'booked' ? 'booked' : 'available'}`}
                >
                  {seat.seatNumber}
                </button>
              ))}
            </div>
            <div className="legend">
              <span><i /> Available</span>
              <span className="l-sel"><i /> Selected by you</span>
              <span className="l-booked"><i /> Already booked</span>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={load}>↻ Refresh seats</button>
          </>
        )}
      </div>

      <form className="card" onSubmit={submitBooking}>
        <h3>Booking summary</h3>
        {data ? (
          <>
            <dl className="kv">
              <dt>Route</dt><dd>{data.route?.departure} → {data.route?.destination}</dd>
              <dt>Date</dt><dd>{fmtDate(data.travelDate)}</dd>
              <dt>Departure</dt><dd>{data.departureTime}</dd>
              <dt>Bus</dt><dd>{data.bus?.registrationNumber} · {data.bus?.nameModel}</dd>
              <dt>Price / seat</dt><dd>{fmtMoney(ticketPrice)}</dd>
            </dl>
            {allowStaffPassenger && (
              <div style={{ marginTop: '1rem' }}>
                <Field label="Passenger name (walk-in)" hint="Leave blank only if this is a registered passenger booking made by staff.">
                  <input className="input" value={passengerName} onChange={(e) => setPassengerName(e.target.value)} placeholder="e.g. Jean Habimana" />
                </Field>
              </div>
            )}
            <hr style={{ borderColor: 'var(--line)' }} />
            <p>Selected seats: <strong>{selected.length ? selectedNumbers.join(', ') : '— none yet —'}</strong></p>
            <p style={{ fontSize: '1.1rem' }}>Total to pay: <strong>{fmtMoney(total)}</strong></p>
            <button className="btn btn-amber btn-block" disabled={busy || !selected.length}>
              {busy ? 'Creating booking…' : 'Confirm & continue to payment →'}
            </button>
            <p className="hint">Seats are held for this trip only once the booking is created. A ticket is issued after payment succeeds.</p>
            {user && !allowStaffPassenger && <p className="hint">Booking as: {user.fullName} ({user.email})</p>}
          </>
        ) : <p className="muted">Seat details unavailable.</p>}
      </form>
    </div>
  );
}

export function SeatSelectionPage() {
  const { scheduleId } = useParams();
  return (
    <div className="wrap section">
      <BookingFlowBar step={2} />
      <h1>Select your seats</h1>
      <SeatPicker scheduleId={scheduleId} />
    </div>
  );
}

export function PaymentPanel({ bookingId, backTo, onSuccess }) {
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ method: 'Mobile Money', phone: '', amount: '' });
  const navigate = useNavigate();

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/bookings/${bookingId}`);
      setBooking(data.booking);
      setForm((f) => ({ ...f, amount: data.booking.totalAmount }));
    } catch (e) { setError(apiErrorMessage(e)); }
  }, [bookingId]);

  useEffect(() => { load(); }, [load]);

  const pay = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setSuccess('');
    try {
      const { data } = await api.post('/payments', {
        bookingId: Number(bookingId),
        amount: Number(form.amount),
        method: form.method,
        phone: form.phone || undefined,
      });
      if (data.success && data.ticket) {
        setSuccess(data.message);
        setBooking(data.booking);
        if (onSuccess) onSuccess(data);
        else navigate(`/bookings/${bookingId}/ticket`);
      } else {
        setError(data.message || 'Payment failed. Please check the amount and try again.');
        load();
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Payment failed. Please try again.'));
    } finally { setBusy(false); }
  };

  if (!booking && !error) return <Spinner label="Loading booking…" />;

  return (
    <div className="grid2" style={{ alignItems: 'start' }}>
      <div className="card">
        <h3>Booking details</h3>
        <Alert>{error}</Alert>
        <Alert type="success">{success}</Alert>
        {booking && (
          <>
            <dl className="kv">
              <dt>Booking ref</dt><dd>{booking.bookingRef}</dd>
              <dt>Passenger</dt><dd>{booking.passengerName}</dd>
              <dt>Route</dt><dd>{booking.route?.departure} → {booking.route?.destination}</dd>
              <dt>Travel date</dt><dd>{fmtDate(booking.travelDate)}</dd>
              <dt>Departure</dt><dd>{booking.schedule?.departureTime}</dd>
              <dt>Bus</dt><dd>{booking.bus?.registrationNumber}</dd>
              <dt>Seats</dt><dd>{(booking.seatNumbers || []).join(', ')}</dd>
              <dt>Status</dt><dd><StatusBadge status={booking.status} /></dd>
              <dt>Total amount</dt><dd>{fmtMoney(booking.totalAmount)}</dd>
            </dl>
            {booking.payments?.length > 0 && (
              <>
                <h4 style={{ marginTop: '1rem' }}>Payment attempts</h4>
                <ul className="small">
                  {booking.payments.map((p) => (
                    <li key={p.id}>{fmtMoney(p.amount)} via {p.method} — <StatusBadge status={p.status} /> <span className="muted">({p.transactionRef})</span></li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>

      <form className="card" onSubmit={pay}>
        <h3>Complete payment</h3>
        <p className="muted small">Demonstration payment: enter the exact total amount. Mobile Money is simulated — no real money moves. Your e-ticket is generated only after a successful payment is verified.</p>
        <Field label="Payment method">
          <div className="radio-cards">
            {['Mobile Money', 'Bank', 'Cash'].map((m) => (
              <label key={m} className={`radio-card ${form.method === m ? 'active' : ''}`}>
                <input type="radio" name="method" checked={form.method === m} onChange={() => setForm({ ...form, method: m })} />
                {m === 'Mobile Money' ? '📱 Mobile Money' : m === 'Bank' ? '🏦 Bank' : '💵 Cash (office)'}
              </label>
            ))}
          </div>
        </Field>
        {form.method === 'Mobile Money' && (
          <Field label="Mobile Money phone number" hint="MTN / Airtel number that will receive the payment prompt.">
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0788…" inputMode="tel" />
          </Field>
        )}
        <Field label="Amount (RWF)" hint={`Must match the booking total: ${fmtMoney(booking?.totalAmount)}`}>
          <input className="input" type="number" min="1" step="1" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy || booking?.status === 'paid'}>
          {busy ? 'Processing payment…' : booking?.status === 'paid' ? 'Already paid ✓' : `Pay ${fmtMoney(form.amount || booking?.totalAmount)}`}
        </button>
        {booking?.status === 'paid' && (
          <Link to={`/bookings/${booking.id}/ticket`} className="btn btn-amber btn-block" style={{ marginTop: '.6rem' }}>View my e-ticket →</Link>
        )}
        {backTo && <Link to={backTo} className="btn btn-ghost btn-block" style={{ marginTop: '.4rem' }}>← Back</Link>}
      </form>
    </div>
  );
}

export function PaymentPage() {
  const { bookingId } = useParams();
  return (
    <div className="wrap section">
      <BookingFlowBar step={3} />
      <h1>Payment</h1>
      <PaymentPanel bookingId={bookingId} backTo="/app/bookings" />
    </div>
  );
}

export function TicketView({ bookingId }) {
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    (async () => {
      try {
        if (bookingId) {
          const { data } = await api.get(`/tickets/booking/${bookingId}`);
          setTicket(data.ticket);
        }
      } catch (e) { setError(apiErrorMessage(e, 'Ticket not available yet.')); }
    })();
  }, [bookingId]);

  if (error) return <Alert>{error}</Alert>;
  if (!ticket) return <Spinner label="Loading your ticket…" />;

  const qrValue = `BTBMS|${ticket.ticketNumber}|${ticket.bookingRef || ''}|${ticket.seatNumber || ''}|${ticket.route?.departure || ''}->${ticket.route?.destination || ''}|${String(ticket.travelDate || '').slice(0, 10)} ${ticket.departureTime || ''}`;

  return (
    <div>
      <div className="ticket" id="eticket">
        <div className="ticket-head">
          <h2>🚌 Rwanda Express — E-Ticket</h2>
          <span className="badge badge-amber">{ticket.ticketNumber}</span>
        </div>
        <div className="ticket-body">
          <dl className="kv">
            <dt>Passenger</dt><dd>{ticket.passengerName || '—'}</dd>
            <dt>Phone</dt><dd>{ticket.passengerPhone || '—'}</dd>
            <dt>Booking ref</dt><dd>{ticket.bookingRef || '—'}</dd>
            <dt>Bus</dt><dd>{ticket.bus?.registrationNumber} · {ticket.bus?.nameModel}</dd>
            <dt>Route</dt><dd>{ticket.departure} → {ticket.destination}</dd>
            <dt>Travel date</dt><dd>{fmtDate(ticket.travelDate)}</dd>
            <dt>Departure</dt><dd>{ticket.departureTime}</dd>
            <dt>Seat(s)</dt><dd><strong>{ticket.seatNumber}</strong></dd>
            <dt>Amount paid</dt><dd>{fmtMoney(ticket.amountPaid)}</dd>
            <dt>Status</dt><dd><StatusBadge status={ticket.status} /></dd>
          </dl>
          <div className="center">
            <QRCodeSVG value={qrValue} size={150} aria-label="Ticket QR code" />
            <p className="small muted" style={{ marginTop: '.4rem' }}>Show this QR code<br />at boarding</p>
          </div>
        </div>
        <hr className="perf" />
        <p className="small muted" style={{ padding: '0.8rem 1.4rem 1.2rem' }}>
          Please arrive at the station 30 minutes before departure with this ticket. Issued {fmtDateTime(ticket.createdAt)} · BTBMS demo.
        </p>
      </div>
      <div className="no-print center" style={{ marginTop: '1.2rem', display: 'flex', gap: '.7rem', justifyContent: 'center', flexWrap: 'wrap' }}>
        <button className="btn btn-primary" onClick={() => window.print()}>🖨️ Print ticket</button>
        <button className="btn btn-outline" onClick={() => {
          const blob = new Blob([qrValue], { type: 'text/plain' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = url; a.download = `${ticket.ticketNumber}.txt`; a.click();
          URL.revokeObjectURL(url);
        }}>⬇ Download details</button>
      </div>
    </div>
  );
}

export function TicketPage() {
  const { bookingId } = useParams();
  return (
    <div className="wrap section">
      <BookingFlowBar step={4} />
      <h1>Your electronic ticket</h1>
      <p className="muted">Payment confirmed — this ticket is valid for travel. Keep it safe.</p>
      <TicketView bookingId={bookingId} />
      <p className="center" style={{ marginTop: '1rem' }}><Link to="/app/bookings">← Back to my bookings</Link></p>
    </div>
  );
}

export function PassengerDashboard() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/bookings/my').then((r) => setBookings(r.data.bookings)).catch((e) => setError(apiErrorMessage(e)));
  }, []);
  const paid = (bookings || []).filter((b) => b.status === 'paid').length;
  const pending = (bookings || []).filter((b) => b.status === 'pending').length;

  return (
    <div>
      <Alert>{error}</Alert>
      <p style={{ fontSize: '1.05rem' }}>Karibu, <strong>{user?.fullName}</strong> 👋 Ready for your next trip?</p>
      <div className="stats">
        <div className="stat"><div className="num">{bookings === null ? '…' : bookings.length}</div><div className="lbl">Total bookings</div></div>
        <div className="stat"><div className="num" style={{ color: 'var(--green-800)' }}>{paid}</div><div className="lbl">Paid / tickets issued</div></div>
        <div className="stat"><div className="num" style={{ color: '#8a6500' }}>{pending}</div><div className="lbl">Awaiting payment</div></div>
      </div>
      <div className="grid2">
        <div className="card">
          <h3>Book a new trip</h3>
          <p className="muted">Search buses, pick your seat and pay in under a minute.</p>
          <Link to="/app/search" className="btn btn-primary">🔍 Search buses</Link>
        </div>
        <div className="card">
          <h3>Recent bookings</h3>
          {!bookings && <Spinner />}
          {bookings && bookings.length === 0 && <p className="muted">No bookings yet.</p>}
          <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
            {(bookings || []).slice(0, 5).map((b) => (
              <li key={b.id} className="small" style={{ marginBottom: '.4rem' }}>
                <strong>{b.bookingRef}</strong> — {b.route?.departure} → {b.route?.destination} · {fmtDate(b.travelDate)} · Seat {b.seatNumbers?.join(', ')} <StatusBadge status={b.status} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function MyBookingsPage() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    try {
      const q = filter === 'all' ? '' : `?status=${filter}`;
      const { data } = await api.get(`/bookings/my${q}`);
      setBookings(data.bookings);
    } catch (e) { setError(apiErrorMessage(e)); }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const cancel = async (id) => {
    if (!window.confirm('Cancel this booking? The seat(s) will be released.')) return;
    try {
      const { data } = await api.post(`/bookings/${id}/cancel`);
      setSuccess(data.message); load();
    } catch (e) { setError(apiErrorMessage(e)); }
  };

  return (
    <div>
      <Alert>{error}</Alert>
      <Alert type="success">{success}</Alert>
      <div className="tabs">
        {[['all', 'All'], ['pending', 'Pending payment'], ['paid', 'Paid'], ['cancelled', 'Cancelled']].map(([v, l]) => (
          <button key={v} className={`tab ${filter === v ? 'active' : ''}`} onClick={() => setFilter(v)}>{l}</button>
        ))}
      </div>
      {!bookings && <Spinner label="Loading your bookings…" />}
      {bookings && bookings.length === 0 && <EmptyState title="No bookings here" message="When you book a trip it will appear here." action={<Link to="/app/search" className="btn btn-primary">Search buses</Link>} />}
      {bookings && bookings.length > 0 && (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Ref</th><th>Route</th><th>Travel</th><th>Seat(s)</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {bookings.map((b) => (
              <tr key={b.id}>
                <td><strong>{b.bookingRef}</strong></td>
                <td>{b.route?.departure} → {b.route?.destination}<br /><span className="muted small">{b.bus?.registrationNumber}</span></td>
                <td>{fmtDate(b.travelDate)}<br /><span className="muted small">{b.schedule?.departureTime}</span></td>
                <td>{b.seatNumbers?.join(', ')}</td>
                <td>{fmtMoney(b.totalAmount)}</td>
                <td><StatusBadge status={b.status} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {b.status === 'pending' && (
                    <>
                      <Link to={`/book/${b.id}/pay`} className="btn btn-amber btn-sm">Pay now</Link>{' '}
                      <button className="btn btn-outline btn-sm" onClick={() => cancel(b.id)}>Cancel</button>
                    </>
                  )}
                  {b.status === 'paid' && <Link to={`/bookings/${b.id}/ticket`} className="btn btn-primary btn-sm">View ticket</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

export function MyTicketsPage() {
  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/tickets').then((r) => setTickets(r.data.tickets)).catch((e) => setError(apiErrorMessage(e)));
  }, []);
  return (
    <div>
      <Alert>{error}</Alert>
      {!tickets && <Spinner label="Loading tickets…" />}
      {tickets && tickets.length === 0 && <EmptyState title="No tickets yet" message="Tickets appear here after a successful payment." />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem' }}>
        {(tickets || []).map((t) => (
          <div key={t.id}>
            <TicketView bookingId={t.bookingId} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [form, setForm] = useState({ fullName: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) setForm({ fullName: user.fullName || '', phone: user.phone || '', password: '' }); }, [user]);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(''); setSuccess('');
    try {
      await api.put('/auth/me', { fullName: form.fullName, phone: form.phone, ...(form.password ? { password: form.password } : {}) });
      await refreshUser();
      setForm((f) => ({ ...f, password: '' }));
      setSuccess('Profile updated successfully.');
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ maxWidth: 560 }}>
      <Alert>{error}</Alert>
      <Alert type="success">{success}</Alert>
      <form className="card" onSubmit={submit}>
        <h3>Account details</h3>
        <p className="small muted">Email: {user?.email} · Role: <strong style={{ textTransform: 'capitalize' }}>{user?.role}</strong></p>
        <Field label="Full name"><input className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
        <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="New password (leave blank to keep current)" hint="Minimum 6 characters.">
          <input className="input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
        </Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </div>
  );
}
