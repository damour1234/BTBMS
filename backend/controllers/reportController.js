const { asyncHandler, toDateStr, addDays } = require('../services/helpers');

function inRange(dateStr, from, to) {
  const d = String(dateStr || '').slice(0, 10);
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

async function loadAll(store) {
  const [users, buses, routes, schedules, bookings, payments, tickets] =
    await Promise.all(['users', 'buses', 'routes', 'schedules', 'bookings', 'payments', 'tickets'].map((t) => store.list(t)));
  const busMap = Object.fromEntries(buses.map((b) => [b.id, b]));
  const routeMap = Object.fromEntries(routes.map((r) => [r.id, r]));
  const scheduleMap = Object.fromEntries(schedules.map((s) => [s.id, s]));
  return { users, buses, routes, schedules, bookings, payments, tickets, busMap, routeMap, scheduleMap };
}

function summarize(bookings, payments) {
  const paidBookings = bookings.filter((b) => b.status === 'paid');
  const successful = payments.filter((p) => p.status === 'successful');
  return {
    totalBookings: bookings.length,
    pendingBookings: bookings.filter((b) => b.status === 'pending').length,
    paidBookings: paidBookings.length,
    cancelledBookings: bookings.filter((b) => b.status === 'cancelled').length,
    totalRevenue: successful.reduce((sum, p) => sum + Number(p.amount), 0),
    successfulPayments: successful.length,
  };
}

const dashboard = (store) => asyncHandler(async (req, res) => {
  const d = await loadAll(store);
  const recent = [...d.bookings].sort((a, b) => b.id - a.id).slice(0, 10).map((b) => {
    const s = d.scheduleMap[b.scheduleId];
    const r = s ? d.routeMap[s.routeId] : null;
    return { ...b, totalAmount: Number(b.totalAmount), route: r || null, bus: s ? d.busMap[s.busId] || null : null };
  });
  res.json({
    success: true,
    stats: {
      totalPassengers: d.users.filter((u) => u.role === 'passenger').length,
      totalOfficers: d.users.filter((u) => u.role === 'officer').length,
      totalUsers: d.users.length,
      totalBuses: d.buses.length,
      activeBuses: d.buses.filter((b) => b.status === 'active').length,
      totalRoutes: d.routes.length,
      totalSchedules: d.schedules.length,
      upcomingSchedules: d.schedules.filter((s) => s.status === 'scheduled').length,
      ...summarize(d.bookings, d.payments),
      totalTicketsIssued: d.tickets.length,
    },
    recentBookings: recent,
  });
});

function periodHandler(kind) {
  return (store) => asyncHandler(async (req, res) => {
    const d = await loadAll(store);
    const today = toDateStr(new Date());
    let from, to, label;
    if (req.query.from || req.query.to) {
      from = req.query.from || '0000-01-01';
      to = req.query.to || '9999-12-31';
      label = `${from} to ${to}`;
    } else if (kind === 'daily') {
      from = to = today; label = today;
    } else if (kind === 'weekly') {
      from = toDateStr(addDays(new Date(), -7)); to = today; label = `Last 7 days (${from} to ${to})`;
    } else {
      from = toDateStr(addDays(new Date(), -30)); to = today; label = `Last 30 days (${from} to ${to})`;
    }
    const matchDate = (x) => inRange(x.travelDate || x.bookingDate || x.createdAt, from, to);
    let bookings = d.bookings.filter(matchDate);
    let payments = d.payments.filter((p) => inRange(p.paymentDate || p.createdAt, from, to));
    if (req.query.routeId) bookings = bookings.filter((b) => { const s = d.scheduleMap[b.scheduleId]; return s && Number(s.routeId) === Number(req.query.routeId); });
    if (req.query.busId) bookings = bookings.filter((b) => { const s = d.scheduleMap[b.scheduleId]; return s && Number(s.busId) === Number(req.query.busId); });
    if (req.query.status) bookings = bookings.filter((b) => b.status === req.query.status);

    const enriched = bookings.map((b) => {
      const s = d.scheduleMap[b.scheduleId];
      return { ...b, totalAmount: Number(b.totalAmount), schedule: s || null, route: s ? d.routeMap[s.routeId] || null : null, bus: s ? d.busMap[s.busId] || null : null };
    });
    res.json({
      success: true,
      report: kind,
      label,
      from, to,
      summary: summarize(bookings, payments),
      bookings: enriched,
      payments: payments.map((p) => ({ ...p, amount: Number(p.amount) })),
    });
  });
}

const passengerReport = (store) => asyncHandler(async (req, res) => {
  const d = await loadAll(store);
  let passengers = d.users.filter((u) => u.role === 'passenger');
  if (req.query.search) {
    const q = String(req.query.search).toLowerCase();
    passengers = passengers.filter((u) => (u.fullName + ' ' + u.email + ' ' + (u.phone || '')).toLowerCase().includes(q));
  }
  const rows = passengers.map((u) => {
    const mine = d.bookings.filter((b) => Number(b.passengerId) === u.id);
    const paid = mine.filter((b) => b.status === 'paid').reduce((s, b) => s + Number(b.totalAmount), 0);
    const { passwordHash, ...safe } = u;
    return { ...safe, bookingsCount: mine.length, paidBookings: mine.filter((b) => b.status === 'paid').length, totalPaid: paid };
  });
  res.json({ success: true, count: rows.length, passengers: rows });
});

const revenueReport = (store) => asyncHandler(async (req, res) => {
  const d = await loadAll(store);
  const from = req.query.from, to = req.query.to;
  let payments = d.payments.filter((p) => p.status === 'successful');
  if (from || to) payments = payments.filter((p) => inRange(p.paymentDate || p.createdAt, from, to));
  const byMethod = {};
  const byDay = {};
  let total = 0;
  for (const p of payments) {
    total += Number(p.amount);
    byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
    const day = String(p.paymentDate || p.createdAt).slice(0, 10);
    byDay[day] = (byDay[day] || 0) + Number(p.amount);
  }
  res.json({
    success: true,
    totalRevenue: total,
    paymentCount: payments.length,
    byMethod: Object.entries(byMethod).map(([method, amount]) => ({ method, amount })),
    byDay: Object.entries(byDay).sort().map(([date, amount]) => ({ date, amount })),
    payments: payments.map((p) => ({ ...p, amount: Number(p.amount) })),
  });
});

const perBusReport = (store) => asyncHandler(async (req, res) => {
  const d = await loadAll(store);
  const rows = d.buses.map((bus) => {
    const schedIds = new Set(d.schedules.filter((s) => Number(s.busId) === bus.id).map((s) => s.id));
    const bookings = d.bookings.filter((b) => schedIds.has(Number(b.scheduleId)));
    const paid = bookings.filter((b) => b.status === 'paid');
    return {
      bus,
      schedules: schedIds.size,
      bookings: bookings.length,
      ticketsSold: paid.length,
      revenue: paid.reduce((s, b) => s + Number(b.totalAmount), 0),
    };
  }).sort((a, b) => b.revenue - a.revenue);
  res.json({ success: true, buses: rows });
});

const cancelledReport = (store) => asyncHandler(async (req, res) => {
  const d = await loadAll(store);
  const cancelled = d.bookings.filter((b) => b.status === 'cancelled');
  const enriched = cancelled.map((b) => {
    const s = d.scheduleMap[b.scheduleId];
    return { ...b, totalAmount: Number(b.totalAmount), route: s ? d.routeMap[s.routeId] || null : null, bus: s ? d.busMap[s.busId] || null : null };
  });
  res.json({ success: true, count: enriched.length, bookings: enriched });
});

const scheduleReport = (store) => asyncHandler(async (req, res) => {
  const d = await loadAll(store);
  let schedules = d.schedules;
  if (req.query.status) schedules = schedules.filter((s) => s.status === req.query.status);
  const rows = schedules.map((s) => {
    const bookings = d.bookings.filter((b) => Number(b.scheduleId) === s.id);
    const paid = bookings.filter((b) => b.status === 'paid');
    return {
      ...s, ticketPrice: Number(s.ticketPrice),
      bus: d.busMap[s.busId] || null, route: d.routeMap[s.routeId] || null,
      bookings: bookings.length, ticketsSold: paid.length,
      revenue: paid.reduce((sum, b) => sum + Number(b.totalAmount), 0),
    };
  });
  res.json({ success: true, count: rows.length, schedules: rows });
});

module.exports = {
  dashboard,
  dailyReport: periodHandler('daily'),
  weeklyReport: periodHandler('weekly'),
  monthlyReport: periodHandler('monthly'),
  passengerReport, revenueReport, perBusReport, cancelledReport, scheduleReport,
};
