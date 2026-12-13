const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const auth = require('./controllers/authController');
const buses = require('./controllers/busController');
const routes = require('./controllers/routeController');
const schedules = require('./controllers/scheduleController');
const seats = require('./controllers/seatController');
const bookings = require('./controllers/bookingController');
const payments = require('./controllers/paymentController');
const reports = require('./controllers/reportController');
const { protect, restrictTo } = require('./middleware/auth');

function buildApp(store) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const authGuard = protect(store);
  const adminOnly = restrictTo('admin');
  const staff = restrictTo('admin', 'officer');

  app.get('/api/health', (req, res) => res.json({ success: true, status: 'ok', dbMode: store.mode, time: new Date().toISOString() }));
  // GET / serves the API info JSON only when no built frontend exists;
  // otherwise the SPA (mounted after the API below) handles it. Registered
  // here without a handler conflict: see the frontend-serving block.

  // ---- Auth & users ----
  const api = express.Router();
  api.post('/auth/register', auth.register(store));
  api.post('/auth/login', auth.login(store));
  api.get('/auth/me', authGuard, auth.me(store));
  api.put('/auth/me', authGuard, auth.updateMe(store));
  api.get('/users', authGuard, adminOnly, auth.listUsers(store));
  api.post('/users', authGuard, adminOnly, auth.createUser(store));
  api.put('/users/:id', authGuard, adminOnly, auth.updateUser(store));
  api.delete('/users/:id', authGuard, adminOnly, auth.deleteUser(store));

  // ---- Buses ----
  api.get('/buses', buses.listBuses(store));
  api.get('/buses/:id/seats', seats.listBusSeats(store));
  api.get('/buses/:id', buses.getBus(store));
  api.post('/buses', authGuard, adminOnly, buses.createBus(store));
  api.put('/buses/:id', authGuard, adminOnly, buses.updateBus(store));
  api.delete('/buses/:id', authGuard, adminOnly, buses.deleteBus(store));

  // ---- Routes ----
  api.get('/routes', routes.listRoutes(store));
  api.get('/routes/:id', routes.getRoute(store));
  api.post('/routes', authGuard, adminOnly, routes.createRoute(store));
  api.put('/routes/:id', authGuard, adminOnly, routes.updateRoute(store));
  api.delete('/routes/:id', authGuard, adminOnly, routes.deleteRoute(store));

  // ---- Schedules & seats ----
  api.get('/schedules', schedules.listSchedules(store));
  api.get('/schedules/:id/seats', seats.getScheduleSeats(store));
  api.get('/schedules/:id', schedules.getSchedule(store));
  api.post('/schedules', authGuard, adminOnly, schedules.createSchedule(store));
  api.put('/schedules/:id', authGuard, adminOnly, schedules.updateSchedule(store));
  api.post('/schedules/:id/cancel', authGuard, adminOnly, schedules.cancelSchedule(store));
  api.delete('/schedules/:id', authGuard, adminOnly, schedules.deleteSchedule(store));
  // Aliases matching the spec examples
  api.get('/seats/schedule/:id', seats.getScheduleSeats(store));

  // ---- Bookings ----
  api.post('/bookings', authGuard, bookings.createBooking(store));
  api.get('/bookings/my', authGuard, bookings.myBookings(store));
  api.get('/bookings', authGuard, bookings.listBookings(store));
  api.get('/bookings/:id', authGuard, bookings.getBooking(store));
  api.post('/bookings/:id/cancel', authGuard, bookings.cancelBooking(store));
  api.put('/bookings/:id/status', authGuard, staff, bookings.updateBookingStatus(store));
  api.delete('/bookings/:id', authGuard, bookings.cancelBooking(store));

  // ---- Payments & tickets ----
  api.post('/payments', authGuard, payments.createPayment(store));
  api.get('/payments', authGuard, payments.listPayments(store));
  api.get('/payments/:id', authGuard, payments.getPayment(store));
  api.post('/payments/:id/verify', authGuard, staff, payments.verifyPayment(store));
  api.get('/tickets', authGuard, payments.listTickets(store));
  api.get('/tickets/booking/:bookingId', authGuard, payments.getTicketByBooking(store));
  api.get('/tickets/:id', authGuard, payments.getTicket(store));

  // ---- Reports & dashboard ----
  api.get('/reports/dashboard', authGuard, staff, reports.dashboard(store));
  api.get('/reports/daily', authGuard, staff, reports.dailyReport(store));
  api.get('/reports/weekly', authGuard, staff, reports.weeklyReport(store));
  api.get('/reports/monthly', authGuard, staff, reports.monthlyReport(store));
  api.get('/reports/passengers', authGuard, adminOnly, reports.passengerReport(store));
  api.get('/reports/revenue', authGuard, staff, reports.revenueReport(store));
  api.get('/reports/per-bus', authGuard, staff, reports.perBusReport(store));
  api.get('/reports/cancelled', authGuard, staff, reports.cancelledReport(store));
  api.get('/reports/schedules', authGuard, staff, reports.scheduleReport(store));

  app.use('/api', api);

  // ---- Serve the built frontend in production (single-service deploy) ----
  // The frontend build (frontend/dist) is served here so one process can be
  // deployed on Render/Railway/etc. Set FRONTEND_DIST to override the path.
  // SPA fallback: non-API GETs that accept HTML get index.html (React Router).
  const frontendDist = process.env.FRONTEND_DIST
    ? path.resolve(process.env.FRONTEND_DIST)
    : path.join(__dirname, '..', 'frontend', 'dist');
  const frontendIndex = path.join(frontendDist, 'index.html');
  if (fs.existsSync(frontendIndex)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      if (req.method !== 'GET') return next();
      const accept = req.get('Accept') || '';
      if (!accept.includes('text/html') && !accept.includes('*/*')) return next();
      return res.sendFile(frontendIndex);
    });
  } else {
    app.get('/', (req, res) => res.json({ success: true, name: 'BTBMS API', version: '1.0.0', health: '/api/health' }));
  }

  // 404 + error handler
  app.use((req, res) => res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || (err.code === 'ER_DUP_ENTRY' ? 409 : 500);
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ success: false, message: 'Duplicate record: this value already exists (e.g. seat already booked for this trip).' });
    if (process.env.NODE_ENV !== 'production') console.error('[error]', err);
    res.status(status).json({ success: false, message: err.message || 'Server error' });
  });

  return app;
}

module.exports = { buildApp };
