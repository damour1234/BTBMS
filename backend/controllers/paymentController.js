const { asyncHandler, AppError, genTxnRef } = require('../services/helpers');
const { issueTicket, enrichBooking } = require('./bookingController');

const METHODS = ['Mobile Money', 'Bank', 'Cash'];
const STATUSES = ['pending', 'successful', 'failed', 'refunded'];

// Simulated payment gateway: in production this verifies with MTN/Airtel callbacks.
// Rule for the prototype: a payment marked "successful" with the exact booking amount verifies.
function verifySimulatedPayment({ amount, bookingAmount, phone, method }) {
  const amt = Number(amount);
  if (!(amt > 0)) return { status: 'failed', reason: 'Amount must be greater than 0' };
  if (amt !== Number(bookingAmount)) return { status: 'failed', reason: `Amount (${amt}) does not match booking total (${bookingAmount})` };
  if (method === 'Mobile Money' && phone && !/^[0-9+\s]{9,15}$/.test(String(phone).trim()))
    return { status: 'failed', reason: 'Invalid Mobile Money phone number' };
  return { status: 'successful' };
}

const createPayment = (store) => asyncHandler(async (req, res) => {
  const { bookingId, amount, method, phone } = req.body || {};
  if (!bookingId) throw new AppError('"bookingId" is required', 400);
  const useMethod = method && METHODS.includes(method) ? method : 'Mobile Money';

  const booking = await store.get('bookings', bookingId);
  if (!booking) throw new AppError('Booking not found', 404);
  const isStaff = ['admin', 'officer'].includes(req.user.role);
  if (!isStaff && Number(booking.passengerId) !== req.user.id) throw new AppError('You do not have access to this booking', 403);
  if (booking.status === 'cancelled') throw new AppError('Cannot pay for a cancelled booking', 400);
  if (booking.status === 'paid') throw new AppError('This booking has already been paid', 400);

  const payAmount = amount !== undefined ? Number(amount) : Number(booking.totalAmount);
  const verdict = verifySimulatedPayment({ amount: payAmount, bookingAmount: booking.totalAmount, phone, method: useMethod });

  const payment = await store.insert('payments', {
    bookingId: booking.id,
    amount: payAmount,
    method: useMethod,
    transactionRef: req.body.transactionRef || genTxnRef(useMethod),
    status: verdict.status,
    paymentDate: new Date().toISOString(),
  });

  let ticket = null;
  if (verdict.status === 'successful') {
    await store.update('bookings', booking.id, { status: 'paid' });
    ticket = await issueTicket(store, booking);
  }

  const enriched = await enrichBooking(store, await store.get('bookings', booking.id));
  res.status(201).json({
    success: verdict.status === 'successful',
    message: verdict.status === 'successful'
      ? 'Payment successful. Your electronic ticket has been generated.'
      : `Payment failed: ${verdict.reason}. Please try again.`,
    payment: { ...payment, amount: Number(payment.amount) },
    booking: enriched,
    ticket,
  });
});

const listPayments = (store) => asyncHandler(async (req, res) => {
  let payments = await store.list('payments');
  const bookings = await store.list('bookings');
  const bookingMap = Object.fromEntries(bookings.map((b) => [b.id, b]));
  if (!['admin', 'officer'].includes(req.user.role)) {
    payments = payments.filter((p) => bookingMap[p.bookingId] && Number(bookingMap[p.bookingId].passengerId) === req.user.id);
  }
  if (req.query.status) payments = payments.filter((p) => p.status === req.query.status);
  if (req.query.bookingId) payments = payments.filter((p) => Number(p.bookingId) === Number(req.query.bookingId));
  if (req.query.method) payments = payments.filter((p) => p.method === req.query.method);
  const enriched = payments
    .map((p) => ({ ...p, amount: Number(p.amount), booking: bookingMap[p.bookingId] || null }))
    .sort((a, b) => b.id - a.id);
  res.json({ success: true, count: enriched.length, payments: enriched });
});

const getPayment = (store) => asyncHandler(async (req, res) => {
  const payment = await store.get('payments', req.params.id);
  if (!payment) throw new AppError('Payment not found', 404);
  const booking = await store.get('bookings', payment.bookingId);
  const isStaff = ['admin', 'officer'].includes(req.user.role);
  if (!isStaff && booking && Number(booking.passengerId) !== req.user.id) throw new AppError('You do not have access to this payment', 403);
  res.json({ success: true, payment: { ...payment, amount: Number(payment.amount) }, booking });
});

// Verify a pending/failed payment (admin/officer) - re-runs verification
const verifyPayment = (store) => asyncHandler(async (req, res) => {
  const payment = await store.get('payments', req.params.id);
  if (!payment) throw new AppError('Payment not found', 404);
  const booking = await store.get('bookings', payment.bookingId);
  if (!booking) throw new AppError('Booking not found', 404);

  let status = req.body.status;
  if (!status) {
    status = verifySimulatedPayment({ amount: payment.amount, bookingAmount: booking.totalAmount, method: payment.method }).status;
  }
  if (!STATUSES.includes(status)) throw new AppError('Invalid payment status', 400);

  const updated = await store.update('payments', payment.id, { status });
  let ticket = await store.findBy('tickets', 'bookingId', booking.id);
  if (status === 'successful') {
    await store.update('bookings', booking.id, { status: 'paid' });
    ticket = await issueTicket(store, booking);
  } else if (status === 'refunded' && booking.status === 'paid') {
    await store.update('bookings', booking.id, { status: 'cancelled' });
  }
  res.json({ success: true, message: `Payment marked as ${status}`, payment: { ...updated, amount: Number(updated.amount) }, ticket });
});

async function enrichTicket(store, ticket) {
  const booking = await store.get('bookings', ticket.bookingId);
  const schedule = booking ? await store.get('schedules', booking.scheduleId) : null;
  const bus = schedule ? await store.get('buses', schedule.busId) : null;
  const route = schedule ? await store.get('routes', schedule.routeId) : null;
  const passenger = booking ? await store.get('users', booking.passengerId) : null;
  return {
    ...ticket,
    amountPaid: Number(ticket.amountPaid || 0),
    bookingRef: booking ? booking.bookingRef : null,
    passengerName: booking ? booking.passengerName : passenger ? passenger.fullName : null,
    passengerPhone: passenger ? passenger.phone : null,
    bus,
    route,
    schedule,
    departure: route ? route.departure : null,
    destination: route ? route.destination : null,
    travelDate: schedule ? schedule.travelDate : booking ? booking.travelDate : null,
    departureTime: schedule ? schedule.departureTime : null,
  };
}

const listTickets = (store) => asyncHandler(async (req, res) => {
  let tickets = await store.list('tickets');
  if (!['admin', 'officer'].includes(req.user.role)) {
    tickets = tickets.filter((t) => Number(t.passengerId) === req.user.id);
  }
  if (req.query.search) {
    const q = String(req.query.search).toLowerCase();
    tickets = tickets.filter((t) => t.ticketNumber.toLowerCase().includes(q));
  }
  const enriched = await Promise.all(tickets.sort((a, b) => b.id - a.id).map((t) => enrichTicket(store, t)));
  res.json({ success: true, count: enriched.length, tickets: enriched });
});

const getTicket = (store) => asyncHandler(async (req, res) => {
  let ticket = await store.get('tickets', req.params.id);
  if (!ticket) ticket = await store.findBy('tickets', 'ticketNumber', req.params.id);
  if (!ticket) throw new AppError('Ticket not found', 404);
  if (!['admin', 'officer'].includes(req.user.role) && Number(ticket.passengerId) !== req.user.id)
    throw new AppError('You do not have access to this ticket', 403);
  res.json({ success: true, ticket: await enrichTicket(store, ticket) });
});

const getTicketByBooking = (store) => asyncHandler(async (req, res) => {
  const booking = await store.get('bookings', req.params.bookingId);
  if (!booking) throw new AppError('Booking not found', 404);
  if (!['admin', 'officer'].includes(req.user.role) && Number(booking.passengerId) !== req.user.id)
    throw new AppError('You do not have access to this booking', 403);
  const ticket = await store.findBy('tickets', 'bookingId', booking.id);
  if (!ticket) throw new AppError('No ticket yet. A ticket is generated only after successful payment.', 404);
  res.json({ success: true, ticket: await enrichTicket(store, ticket) });
});

module.exports = {
  createPayment, listPayments, getPayment, verifyPayment,
  listTickets, getTicket, getTicketByBooking, enrichTicket, verifySimulatedPayment,
};
