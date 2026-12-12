const { asyncHandler, AppError, requireFields } = require('../services/helpers');

async function enrichSchedules(store, schedules) {
  const buses = await store.list('buses');
  const routes = await store.list('routes');
  const busMap = Object.fromEntries(buses.map((b) => [b.id, b]));
  const routeMap = Object.fromEntries(routes.map((r) => [r.id, r]));
  const bookingSeats = await store.list('booking_seats');
  const bookings = await store.list('bookings');
  const cancelledIds = new Set(bookings.filter((b) => b.status === 'cancelled').map((b) => b.id));
  return schedules.map((s) => {
    const taken = new Set(
      bookingSeats.filter((bs) => bs.scheduleId === s.id && !cancelledIds.has(bs.bookingId)).map((bs) => String(bs.seatNumber))
    );
    const bus = busMap[s.busId] || null;
    const capacity = bus ? Number(bus.seatingCapacity) : 0;
    return {
      ...s,
      ticketPrice: Number(s.ticketPrice),
      bus,
      route: routeMap[s.routeId] || null,
      bookedSeats: [...taken],
      availableSeats: Math.max(capacity - taken.size, 0),
      totalSeats: capacity,
    };
  });
}

const listSchedules = (store) => asyncHandler(async (req, res) => {
  let schedules = await store.list('schedules');
  const { from, to, date, departure, destination, routeId, busId, status } = req.query;
  if (status) schedules = schedules.filter((s) => s.status === status);
  else schedules = schedules.filter((s) => s.status === 'scheduled');
  if (date) schedules = schedules.filter((s) => String(s.travelDate).slice(0, 10) === String(date).slice(0, 10));
  if (from) schedules = schedules.filter((s) => String(s.travelDate).slice(0, 10) >= String(from).slice(0, 10));
  if (to) schedules = schedules.filter((s) => String(s.travelDate).slice(0, 10) <= String(to).slice(0, 10));
  if (routeId) schedules = schedules.filter((s) => Number(s.routeId) === Number(routeId));
  if (busId) schedules = schedules.filter((s) => Number(s.busId) === Number(busId));

  const enriched = await enrichSchedules(store, schedules);
  let result = enriched;
  if (departure || destination) {
    result = enriched.filter((s) =>
      (!departure || (s.route && s.route.departure.toLowerCase().includes(String(departure).toLowerCase()))) &&
      (!destination || (s.route && s.route.destination.toLowerCase().includes(String(destination).toLowerCase()))));
  }
  result.sort((a, b) => String(a.travelDate).localeCompare(String(b.travelDate)) || String(a.departureTime).localeCompare(String(b.departureTime)));
  res.json({ success: true, count: result.length, schedules: result });
});

const getSchedule = (store) => asyncHandler(async (req, res) => {
  const s = await store.get('schedules', req.params.id);
  if (!s) throw new AppError('Schedule not found', 404);
  const [enriched] = await enrichSchedules(store, [s]);
  res.json({ success: true, schedule: enriched });
});

const createSchedule = (store) => asyncHandler(async (req, res) => {
  requireFields(req.body, ['busId', 'routeId', 'travelDate', 'departureTime']);
  const bus = await store.get('buses', req.body.busId);
  if (!bus) throw new AppError('Bus not found', 404);
  const route = await store.get('routes', req.body.routeId);
  if (!route) throw new AppError('Route not found', 404);
  const price = req.body.ticketPrice !== undefined && req.body.ticketPrice !== '' ? Number(req.body.ticketPrice) : Number(route.ticketPrice);
  if (!(price > 0)) throw new AppError('Ticket price must be greater than 0', 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.travelDate).slice(0, 10))) throw new AppError('Travel date must be YYYY-MM-DD', 400);

  // Prevent the same bus being scheduled twice at the same date+time
  const all = await store.list('schedules');
  const clash = all.find((s) =>
    Number(s.busId) === Number(bus.id) && s.status === 'scheduled' &&
    String(s.travelDate).slice(0, 10) === String(req.body.travelDate).slice(0, 10) &&
    String(s.departureTime) === String(req.body.departureTime));
  if (clash) throw new AppError('This bus already has a schedule at this date and departure time', 409);

  const schedule = await store.insert('schedules', {
    busId: Number(bus.id),
    routeId: Number(route.id),
    travelDate: String(req.body.travelDate).slice(0, 10),
    departureTime: String(req.body.departureTime),
    arrivalTime: req.body.arrivalTime || null,
    ticketPrice: price,
    status: req.body.status || 'scheduled',
  });
  const [enriched] = await enrichSchedules(store, [schedule]);
  res.status(201).json({ success: true, message: 'Schedule created successfully', schedule: enriched });
});

const updateSchedule = (store) => asyncHandler(async (req, res) => {
  const s = await store.get('schedules', req.params.id);
  if (!s) throw new AppError('Schedule not found', 404);
  const patch = {};
  if (req.body.busId !== undefined) {
    if (!(await store.get('buses', req.body.busId))) throw new AppError('Bus not found', 404);
    patch.busId = Number(req.body.busId);
  }
  if (req.body.routeId !== undefined) {
    if (!(await store.get('routes', req.body.routeId))) throw new AppError('Route not found', 404);
    patch.routeId = Number(req.body.routeId);
  }
  if (req.body.travelDate) patch.travelDate = String(req.body.travelDate).slice(0, 10);
  if (req.body.departureTime) patch.departureTime = String(req.body.departureTime);
  if (req.body.arrivalTime !== undefined) patch.arrivalTime = req.body.arrivalTime || null;
  if (req.body.ticketPrice !== undefined) patch.ticketPrice = Number(req.body.ticketPrice);
  if (req.body.status) patch.status = req.body.status;
  const updated = await store.update('schedules', s.id, patch);
  const [enriched] = await enrichSchedules(store, [updated]);
  res.json({ success: true, message: 'Schedule updated', schedule: enriched });
});

const cancelSchedule = (store) => asyncHandler(async (req, res) => {
  const s = await store.get('schedules', req.params.id);
  if (!s) throw new AppError('Schedule not found', 404);
  await store.update('schedules', s.id, { status: 'cancelled' });
  res.json({ success: true, message: 'Schedule cancelled' });
});

const deleteSchedule = (store) => asyncHandler(async (req, res) => {
  const s = await store.get('schedules', req.params.id);
  if (!s) throw new AppError('Schedule not found', 404);
  const bookings = await store.findAllBy('bookings', 'scheduleId', s.id);
  if (bookings.length) throw new AppError('Cannot delete: this schedule already has bookings. Cancel it instead.', 400);
  await store.remove('schedules', s.id);
  res.json({ success: true, message: 'Schedule deleted' });
});

module.exports = { listSchedules, getSchedule, createSchedule, updateSchedule, cancelSchedule, deleteSchedule, enrichSchedules };
