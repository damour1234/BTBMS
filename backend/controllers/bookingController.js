const { asyncHandler, AppError, requireFields, genBookingRef, genTicketNumber } = require('../services/helpers');

async function enrichBooking(store, booking) {
  const schedule = await store.get('schedules', booking.scheduleId);
  const bus = schedule ? await store.get('buses', schedule.busId) : null;
  const route = schedule ? await store.get('routes', schedule.routeId) : null;
  const passenger = await store.get('users', booking.passengerId);
  const mySeats = await store.findAllBy('booking_seats', 'bookingId', booking.id);
  const payments = await store.findAllBy('payments', 'bookingId', booking.id);
  const ticket = await store.findBy('tickets', 'bookingId', booking.id);
  return {
    ...booking,
    totalAmount: Number(booking.totalAmount),
    schedule,
    bus,
    route,
    passenger: passenger ? { id: passenger.id, fullName: passenger.fullName, email: passenger.email, phone: passenger.phone } : null,
    seats: mySeats.map((s) => ({ id: s.id, seatId: s.seatId, seatNumber: String(s.seatNumber) })),
    seatNumbers: mySeats.map((s) => String(s.seatNumber)),
    payments: payments.map((p) => ({ ...p, amount: Number(p.amount) })),
    ticket: ticket || null,
    hasTicket: Boolean(ticket),
  };
}
const enrichBookings = async (store, list) => Promise.all(list.map((b) => enrichBooking(store, b)));

// Create booking. Body: { scheduleId, seatIds:[..] | seatNumbers:[..], passengerId?(staff only), passengerName?(walk-in) }
const createBooking = (store) => asyncHandler(async (req, res) => {
  const { scheduleId, seatIds, seatNumbers } = req.body || {};
  requireFields(req.body, ['scheduleId']);
  if ((!Array.isArray(seatIds) || !seatIds.length) && (!Array.isArray(seatNumbers) || !seatNumbers.length)) {
    throw new AppError('Please select at least one seat', 400);
  }
  const schedule = await store.get('schedules', scheduleId);
  if (!schedule) throw new AppError('Schedule not found', 404);
  if (schedule.status !== 'scheduled') throw new AppError('This schedule is no longer available for booking', 400);

  const bus = await store.get('buses', schedule.busId);
  if (!bus) throw new AppError('Bus for this schedule not found', 404);
  const busSeats = await store.findAllBy('seats', 'busId', bus.id);
  const byId = {};
  const byNumber = {};
  for (const s of busSeats) { byId[s.id] = s; byNumber[String(s.seatNumber)] = s; }

  // Resolve requested seats
  let requested = [];
  if (Array.isArray(seatIds) && seatIds.length) {
    requested = seatIds.map((id) => byId[Number(id)]).filter(Boolean);
    if (requested.length !== seatIds.length) throw new AppError('One or more selected seats do not exist on this bus', 400);
  } else {
    requested = seatNumbers.map((n) => byNumber[String(n)]).filter(Boolean);
    if (requested.length !== seatNumbers.length) throw new AppError('One or more selected seats do not exist on this bus', 400);
  }
  const uniqueIds = new Set(requested.map((s) => s.id));
  if (uniqueIds.size !== requested.length) throw new AppError('Duplicate seats selected', 400);

  // Availability check against THIS schedule only
  const existing = await store.findAllBy('booking_seats', 'scheduleId', schedule.id);
  const bookings = await store.list('bookings');
  const cancelled = new Set(bookings.filter((b) => b.status === 'cancelled').map((b) => b.id));
  const takenSeatIds = new Set(existing.filter((bs) => !cancelled.has(bs.bookingId)).map((bs) => bs.seatId));
  const conflicts = requested.filter((s) => takenSeatIds.has(s.id));
  if (conflicts.length) {
    const nums = conflicts.map((s) => s.seatNumber).join(', ');
    throw new AppError(`Seat(s) ${nums} ${conflicts.length === 1 ? 'is' : 'are'} already booked for this trip. Please choose another seat.`, 409);
  }

  // Who is the passenger?
  let passengerId = req.user.id;
  let passengerName = req.user.fullName;
  if (['admin', 'officer'].includes(req.user.role)) {
    if (req.body.passengerId) {
      const p = await store.get('users', req.body.passengerId);
      if (p) { passengerId = p.id; passengerName = p.fullName; }
    } else if (req.body.passengerName) {
      passengerName = String(req.body.passengerName).trim();
      // Walk-in: booking belongs to the staff member, name kept on the booking
      passengerId = req.user.id;
    }
  }

  const totalAmount = Number(schedule.ticketPrice) * requested.length;
  const booking = await store.insert('bookings', {
    bookingRef: genBookingRef(),
    passengerId: Number(passengerId),
    passengerName,
    scheduleId: Number(schedule.id),
    travelDate: String(schedule.travelDate).slice(0, 10),
    totalAmount,
    status: 'pending',
  });
  for (const seat of requested) {
    await store.insert('booking_seats', {
      bookingId: booking.id, scheduleId: schedule.id, seatId: seat.id, seatNumber: String(seat.seatNumber),
    });
  }
  const enriched = await enrichBooking(store, booking);
  res.status(201).json({ success: true, message: 'Booking created. Please complete payment to receive your ticket.', booking: enriched });
});

const listBookings = (store) => asyncHandler(async (req, res) => {
  let bookings = await store.list('bookings');
  const isStaff = ['admin', 'officer'].includes(req.user.role);
  if (!isStaff) bookings = bookings.filter((b) => Number(b.passengerId) === req.user.id);
  if (req.query.status) bookings = bookings.filter((b) => b.status === req.query.status);
  if (req.query.scheduleId) bookings = bookings.filter((b) => Number(b.scheduleId) === Number(req.query.scheduleId));
  if (req.query.passengerId && isStaff) bookings = bookings.filter((b) => Number(b.passengerId) === Number(req.query.passengerId));
  if (req.query.search) {
    const q = String(req.query.search).toLowerCase();
    bookings = bookings.filter((b) => (b.bookingRef + ' ' + (b.passengerName || '')).toLowerCase().includes(q));
  }
  if (req.query.from || req.query.to) {
    bookings = bookings.filter((b) => {
      const d = String(b.travelDate || b.createdAt).slice(0, 10);
      return (!req.query.from || d >= req.query.from) && (!req.query.to || d <= req.query.to);
    });
  }
  bookings.sort((a, b) => b.id - a.id);
  const enriched = await enrichBookings(store, bookings);
  res.json({ success: true, count: enriched.length, bookings: enriched });
});

const getBooking = (store) => asyncHandler(async (req, res) => {
  const booking = await store.get('bookings', req.params.id);
  if (!booking) throw new AppError('Booking not found', 404);
  const isStaff = ['admin', 'officer'].includes(req.user.role);
  if (!isStaff && Number(booking.passengerId) !== req.user.id) throw new AppError('You do not have access to this booking', 403);
  res.json({ success: true, booking: await enrichBooking(store, booking) });
});

const myBookings = (store) => asyncHandler(async (req, res) => {
  let bookings = (await store.list('bookings')).filter((b) => Number(b.passengerId) === req.user.id);
  if (req.query.status) bookings = bookings.filter((b) => b.status === req.query.status);
  bookings.sort((a, b) => b.id - a.id);
  res.json({ success: true, count: bookings.length, bookings: await enrichBookings(store, bookings) });
});

const cancelBooking = (store) => asyncHandler(async (req, res) => {
  const booking = await store.get('bookings', req.params.id);
  if (!booking) throw new AppError('Booking not found', 404);
  const isStaff = ['admin', 'officer'].includes(req.user.role);
  if (!isStaff && Number(booking.passengerId) !== req.user.id) throw new AppError('You do not have access to this booking', 403);
  if (booking.status === 'cancelled') throw new AppError('Booking is already cancelled', 400);
  if (booking.status === 'paid') throw new AppError('A paid booking cannot be cancelled online. Please contact the office for a refund.', 400);
  await store.update('bookings', booking.id, { status: 'cancelled' });
  res.json({ success: true, message: 'Booking cancelled. The seat(s) are now available again.' });
});

const updateBookingStatus = (store) => asyncHandler(async (req, res) => {
  const booking = await store.get('bookings', req.params.id);
  if (!booking) throw new AppError('Booking not found', 404);
  const allowed = ['pending', 'paid', 'cancelled', 'confirmed'];
  if (!allowed.includes(req.body.status)) throw new AppError('Invalid status. Allowed: ' + allowed.join(', '), 400);
  const updated = await store.update('bookings', booking.id, { status: req.body.status });
  res.json({ success: true, booking: await enrichBooking(store, updated) });
});

// Ticket is issued ONLY after verified successful payment (called by payment flow)
async function issueTicket(store, booking) {
  const existing = await store.findBy('tickets', 'bookingId', booking.id);
  if (existing) return existing;
  const seats = await store.findAllBy('booking_seats', 'bookingId', booking.id);
  const seatLabel = seats.map((s) => String(s.seatNumber)).sort((a, b) => Number(a) - Number(b)).join(', ');
  return store.insert('tickets', {
    ticketNumber: genTicketNumber(),
    bookingId: booking.id,
    passengerId: booking.passengerId,
    scheduleId: booking.scheduleId,
    seatNumber: seatLabel,
    amountPaid: Number(booking.totalAmount),
    status: 'issued',
  });
}

module.exports = { createBooking, listBookings, getBooking, myBookings, cancelBooking, updateBookingStatus, issueTicket, enrichBooking };
