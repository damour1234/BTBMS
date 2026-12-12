import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth, homeForRole } from '../context/AuthContext';
import { initials } from '../services/utils';

export function PublicLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <>
      <header className="topnav">
        <div className="wrap topnav-inner">
          <Link to="/" className="brand">
            <span className="brand-mark" aria-hidden>🚌</span>
            <span>Rwanda Express<small>Bus Ticket Booking</small></span>
          </Link>
          <nav className="navlinks" aria-label="Main">
            <Link to="/">Home</Link>
            <Link to="/about">About Us</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/search">Find a Bus</Link>
            {user ? (
              <>
                <Link to={homeForRole(user.role)}>
                  <span className="userchip" style={{ color: 'var(--ink)' }}>
                    <span className="avatar">{initials(user.fullName)}</span> {user.fullName}
                  </span>
                </Link>
                <button className="btn btn-amber btn-sm" onClick={() => { logout(); navigate('/'); }}>Logout</button>
              </>
            ) : (
              <>
                <Link to="/login">Login</Link>
                <Link to="/register" className="btn btn-amber btn-sm">Register</Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main><Outlet /></main>
      <footer className="site">
        <div className="wrap">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <strong style={{ color: '#fff' }}>Rwanda Express Transport Company</strong>
              <p className="small" style={{ marginTop: '.4rem' }}>Kigali · Musanze · Rubavu · Huye · Rusumo · Kibuye</p>
              <p className="small">Book online, choose your seat, pay securely and travel with confidence.</p>
            </div>
            <div className="small">
              <p><strong style={{ color: '#fff' }}>Help</strong></p>
              <p><Link to="/about">About Us</Link> · <Link to="/contact">Contact Us</Link> · <Link to="/search">Search Buses</Link></p>
              <p>Demo system for Software Development practical examination.</p>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}

export function AppLayout({ links, title }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div>
          <div className="side-title">🚌 Rwanda Express</div>
          <div className="small" style={{ color: '#9fc7b2' }}>{title}</div>
        </div>
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : '')}>{l.label}</NavLink>
        ))}
        <div style={{ marginTop: 'auto' }}>
          <button className="btn btn-amber btn-block" onClick={() => { logout(); navigate('/'); }}>Logout</button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <h1>{title}</h1>
          <div className="spacer" />
          <span className="userchip">
            <span className="avatar">{initials(user?.fullName)}</span>
            <span>{user?.fullName}<br /><span className="muted small" style={{ textTransform: 'capitalize' }}>{user?.role}</span></span>
          </span>
        </div>
        <Outlet />
      </div>
    </div>
  );
}

export const passengerLinks = [
  { to: '/app', label: '🏠 Dashboard', end: true },
  { to: '/app/search', label: '🔍 Search Buses' },
  { to: '/app/bookings', label: '🎟️ My Bookings' },
  { to: '/app/tickets', label: '🧾 My Tickets' },
  { to: '/app/profile', label: '👤 My Profile' },
];

export const adminLinks = [
  { to: '/admin', label: '📊 Dashboard', end: true },
  { to: '/admin/buses', label: '🚌 Buses' },
  { to: '/admin/routes', label: '🛣️ Routes' },
  { to: '/admin/schedules', label: '🗓️ Schedules' },
  { to: '/admin/bookings', label: '🎟️ Bookings' },
  { to: '/admin/payments', label: '💳 Payments' },
  { to: '/admin/tickets', label: '🧾 Tickets' },
  { to: '/admin/passengers', label: '👥 Passengers & Staff' },
  { to: '/admin/reports', label: '📈 Reports' },
];

export const officerLinks = [
  { to: '/officer', label: '📊 Dashboard', end: true },
  { to: '/officer/book', label: '🎟️ New Walk-in Booking' },
  { to: '/officer/bookings', label: '📋 Bookings' },
  { to: '/officer/payments', label: '💳 Record Payment' },
];
