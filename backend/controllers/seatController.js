const { asyncHandler, AppError } = require('../services/helpers');
const { generateSeats } = require('./busController');

// Seat availability is PER SCHEDULE: a seat freed on one trip stays booked on others.
const getScheduleSeats = (store) => asyncHandler(async (req, res) => {
  const schedule = await store.get('schedules', req.params.id);
  if (!schedule) throw new AppError('Schedule not found', 404);
  const bus = await store.get('buses', schedule.busId);
  if (!bus) throw new AppError('Bus for this schedule not found', 404);
  await generateSeats(store, bus.id, bus.seatingCapacity);

  const seats = await store.findAllBy('seats', 'busId', bus.id);
  const bookingSeats = await store.findAllBy('booking_seats', 'scheduleId', schedule.id);
  const bookings = await store.list('bookings');
  const bookingMap = Object.fromEntries(bookings.map((b) => [b.id, b]));
  const takenBySeatId = {};
  for (const bs of bookingSeats) {
    const bk = bookingMap[bs.bookingId];
    if (bk && bk.status !== 'cancelled') takenBySeatId[bs.seatId] = bk.bookingRef;
  }
  const sorted = seats
    .map((s) => ({
      id: s.id,
      busId: s.busId,
      seatNumber: String(s.seatNumber),
      status: takenBySeatId[s.id] ? 'booked' : 'available',
      ...(takenBySeatId[s.id] ? { bookedBy: takenBySeatId[s.id] } : {}),
    }))
    .sort((a, b) => Number(a.seatNumber) - Number(b.seatNumber));

  res.json({
    success: true,
    scheduleId: schedule.id,
    schedule,
    route: await store.get('routes', schedule.routeId),
    ticketPrice: Number(schedule.ticketPrice),
    bus,
    travelDate: schedule.travelDate,
    departureTime: schedule.departureTime,
    totalSeats: sorted.length,
    availableCount: sorted.filter((s) => s.status === 'available').length,
    bookedCount: sorted.filter((s) => s.status === 'booked').length,
    seats: sorted,
  });
});

const listBusSeats = (store) => asyncHandler(async (req, res) => {
  const bus = await store.get('buses', req.params.id);
  if (!bus) throw new AppError('Bus not found', 404);
  await generateSeats(store, bus.id, bus.seatingCapacity);
  const seats = await store.findAllBy('seats', 'busId', bus.id);
  seats.sort((a, b) => Number(a.seatNumber) - Number(b.seatNumber));
  res.json({ success: true, count: seats.length, seats });
});

async function createSeat(store, busId, seatNumber) {
  const existing = await store.findAllBy('seats', 'busId', busId);
  if (existing.some((s) => String(s.seatNumber) === String(seatNumber))) throw new AppError('Seat already exists for this bus', 409);
  return store.insert('seats', { busId: Number(busId), seatNumber: String(seatNumber) });
}

module.exports = { getScheduleSeats, listBusSeats, createSeat };
