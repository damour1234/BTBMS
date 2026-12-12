import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, homeForRole } from '../context/AuthContext';
import api, { apiErrorMessage } from '../services/api';
import { Spinner, Alert, Field } from '../components/ui';
import { useState } from 'react';
import { fmtMoney } from '../services/utils';

export function RequireAuth({ roles, children }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (!user) navigate('/login', { replace: true });
    else if (roles && !roles.includes(user.role)) navigate(homeForRole(user.role), { replace: true });
  }, [user, loading, roles, navigate]);
  if (loading || !user) return <Spinner label="Checking your session…" />;
  if (roles && !roles.includes(user.role)) return <Spinner label="Redirecting…" />;
  return children;
}

export function SearchTrips({ compact = false, onSearch }) {
  const [routes, setRoutes] = useState([]);
  const [form, setForm] = useState({ departure: '', destination: '', date: '' });
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/routes?status=active').then((r) => setRoutes(r.data.routes)).catch(() => {});
  }, []);

  const cities = [...new Set(routes.flatMap((r) => [r.departure, r.destination]))].sort();

  const submit = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (form.departure) params.set('from', form.departure);
    if (form.destination) params.set('to', form.destination);
    if (form.date) params.set('date', form.date);
    const qs = params.toString();
    if (onSearch) onSearch(form);
    else navigate(qs ? `/search?${qs}` : '/search');
  };

  return (
    <form className="searchbar" onSubmit={submit} aria-label="Search buses">
      <Field label="From">
        <select className="input" value={form.departure} onChange={(e) => setForm({ ...form, departure: e.target.value })}>
          <option value="">Anywhere</option>
          {cities.map((c) => <option key={'f' + c} value={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="To">
        <select className="input" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })}>
          <option value="">Any destination</option>
          {cities.map((c) => <option key={'t' + c} value={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Travel date">
        <input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
      </Field>
      <button type="submit" className="btn btn-amber btn-block" style={{ height: '46px', marginBottom: '1rem' }}>🔍 Search Buses</button>
      {compact && <p className="hint" style={{ gridColumn: '1/-1', margin: 0 }}>Tip: leave fields blank to see all upcoming trips.</p>}
    </form>
  );
}

export function HomePage() {
  const [schedules, setSchedules] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/schedules').then((r) => setSchedules(r.data.schedules.slice(0, 6))).catch((e) => setError(apiErrorMessage(e, 'Could not load trips. Is the backend running on port 5000?')));
  }, []);
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>Travel Rwanda the comfortable way.</h1>
          <p>Search buses between Kigali, Musanze, Rubavu, Huye and more — pick your seat, pay by Mobile Money, bank or cash at the office, and get your electronic ticket instantly.</p>
          <div style={{ marginTop: '1.6rem' }}><SearchTrips compact /></div>
          <p className="small" style={{ marginTop: '.9rem', color: '#bfe3d2' }}>✓ No queues at the office &nbsp;·&nbsp; ✓ Guaranteed seat &nbsp;·&nbsp; ✓ Instant e-ticket</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2>Upcoming trips</h2>
          {error && <Alert>{error}</Alert>}
          {!schedules && !error && <Spinner />}
          {schedules && schedules.length === 0 && <p className="muted">No trips scheduled yet. Please check back soon.</p>}
          <div className="trip-grid">
            {(schedules || []).map((s) => (
              <article key={s.id} className="trip-card">
                <div className="route-line"><span>{s.route?.departure}</span><span className="route-arrow">→</span><span>{s.route?.destination}</span></div>
                <div className="muted small">
                  🗓️ {new Date(s.travelDate + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · 🕖 {s.departureTime} → {s.arrivalTime || '—'}<br />
                  🚌 {s.bus?.registrationNumber} ({s.bus?.nameModel})
                </div>
                <div className="price">{fmtMoney(s.ticketPrice)}</div>
                <div className="small muted">{s.availableSeats} of {s.totalSeats} seats available</div>
                <div className="seatbar"><div style={{ width: s.totalSeats ? `${(s.availableSeats / s.totalSeats) * 100}%` : '0%' }} /></div>
                <Link to={`/search`} className="btn btn-primary btn-block" style={{ marginTop: '.4rem' }}>Book this trip</Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="wrap grid3">
          <div className="card"><h3>🎟️ 1. Search &amp; pick a seat</h3><p className="muted">Choose your route and travel date, then select any available seat on the bus. Seats are reserved per trip, so no double booking.</p></div>
          <div className="card"><h3>💳 2. Pay securely</h3><p className="muted">Pay with Mobile Money, bank transfer, or cash recorded by our ticket officers. Payment is verified before your ticket is issued.</p></div>
          <div className="card"><h3>🧾 3. Travel with your e-ticket</h3><p className="muted">Download or print your ticket with a QR code showing passenger, bus, route, seat and amount paid. Just show it at boarding.</p></div>
        </div>
      </section>
    </>
  );
}

export function AboutPage() {
  return (
    <div className="wrap section" style={{ maxWidth: 820 }}>
      <h1>About Rwanda Express</h1>
      <p>Rwanda Express Transport Company provides safe, comfortable passenger transport between Kigali and towns across Rwanda — including Musanze, Rubavu, Huye, Kibuye and Rusumo.</p>
      <p>This Bus Ticket Booking and Management System (BTBMS) replaces manual notebook bookings with a secure web platform where passengers can register, search for buses, choose seats, pay, and receive electronic tickets — while administrators and ticket officers manage buses, routes, schedules, bookings, payments and reports from one dashboard.</p>
      <div className="grid3" style={{ marginTop: '1.4rem' }}>
        <div className="card"><h3>Safety first</h3><p className="muted small">Well-maintained buses and professional drivers on every route.</p></div>
        <div className="card"><h3>Comfort</h3><p className="muted small">Choose your exact seat and travel stress-free with a guaranteed reservation.</p></div>
        <div className="card"><h3>Convenience</h3><p className="muted small">Book 24/7 online, or visit any booking office — your ticket is always in your account.</p></div>
      </div>
      <p style={{ marginTop: '1.4rem' }}><Link to="/search" className="btn btn-primary">Find a bus →</Link></p>
    </div>
  );
}

export function ContactPage() {
  return (
    <div className="wrap section" style={{ maxWidth: 820 }}>
      <h1>Contact Us</h1>
      <div className="grid2">
        <div className="card">
          <h3>Head Office — Kigali</h3>
          <p className="muted">KN 3 Road, Kigali, Rwanda<br />📞 <a href="tel:+250795635214">0795635214</a><br />✉️ <a href="mailto:niyongamijejeandamour782@gmail.com">niyongamijejeandamour782@gmail.com</a><br />🕗 Mon–Sun: 05:30 – 21:00</p>
        </div>
        <div className="card">
          <h3>Booking Offices</h3>
          <p className="muted">Kigali (Nyabugogo) · Musanze · Rubavu · Huye · Kibuye · Rusumo<br /><br />Walk-in passengers are assisted by our ticket officers, who can register bookings and record payments on the spot.</p>
        </div>
      </div>
      <p style={{ marginTop: '1.2rem' }} className="small muted">This is a demonstration system built for a Software Development practical examination. Contact details are illustrative.</p>
    </div>
  );
}

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) navigate(homeForRole(user.role), { replace: true }); }, [user, navigate]);

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const u = await login(form.email.trim(), form.password);
      navigate(homeForRole(u.role));
    } catch (err) {
      setError(apiErrorMessage(err, 'Login failed. Check your email and password.'));
    } finally { setBusy(false); }
  };

  const quickFill = (email) => setForm({ email, password: '123456' });

  return (
    <div className="wrap section" style={{ maxWidth: 480 }}>
      <div className="card">
        <h1 style={{ textAlign: 'center' }}>Welcome back</h1>
        <p className="muted center">Log in to book trips and manage your tickets.</p>
        {params.get('expired') === '1' && <Alert type="info">Your session expired. Please log in again.</Alert>}
        <Alert>{error}</Alert>
        <form onSubmit={submit}>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" autoComplete="email" /></Field>
          <Field label="Password"><input className="input" type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" autoComplete="current-password" /></Field>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Logging in…' : 'Log In'}</button>
        </form>
        <p className="center small" style={{ marginTop: '1rem' }}>New passenger? <Link to="/register">Create an account</Link></p>
        <div className="alert alert-info small" style={{ marginTop: '1rem', marginBottom: 0 }}>
          <strong>Demo accounts (password: 123456)</strong><br />
          <button className="btn btn-ghost btn-sm" onClick={() => quickFill('admin@btbms.rw')}>Admin</button>
          <button className="btn btn-ghost btn-sm" onClick={() => quickFill('officer@btbms.rw')}>Ticket Officer</button>
          <button className="btn btn-ghost btn-sm" onClick={() => quickFill('passenger@btbms.rw')}>Passenger</button><br />
          <span className="muted">Click one to fill the form, then Log In.</span>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register, user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (user) navigate(homeForRole(user.role), { replace: true }); }, [user, navigate]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return setError('Please enter a valid email address.');
    if (form.password.length < 6) return setError('Password must be at least 6 characters.');
    if (form.password !== form.confirm) return setError('Passwords do not match.');
    setBusy(true);
    try {
      const u = await register({ fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password });
      navigate(homeForRole(u.role));
    } catch (err) {
      setError(apiErrorMessage(err, 'Registration failed. Please try again.'));
    } finally { setBusy(false); }
  };

  return (
    <div className="wrap section" style={{ maxWidth: 540 }}>
      <div className="card">
        <h1 style={{ textAlign: 'center' }}>Create your account</h1>
        <p className="muted center">Register once to book buses, pay online and keep all your e-tickets.</p>
        <Alert>{error}</Alert>
        <form onSubmit={submit}>
          <Field label="Full name"><input className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="e.g. Aline Uwase" autoComplete="name" /></Field>
          <div className="form-grid">
            <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" autoComplete="email" /></Field>
            <Field label="Phone (WhatsApp)"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0788…" autoComplete="tel" /></Field>
          </div>
          <div className="form-grid">
            <Field label="Password" hint="Minimum 6 characters. Stored hashed with bcrypt."><input className="input" type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" /></Field>
            <Field label="Confirm password"><input className="input" type="password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" /></Field>
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Register'}</button>
        </form>
        <p className="center small" style={{ marginTop: '1rem' }}>Already registered? <Link to="/login">Log in</Link></p>
      </div>
    </div>
  );
}
