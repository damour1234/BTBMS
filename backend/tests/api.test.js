/**
 * Integration tests for BTBMS API (node --test).
 * Uses an isolated temp file store + ephemeral port. Run: npm test (in backend/)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

const { FileStore } = require('../models/store');
const { seed } = require('../services/seed');
const { buildApp } = require('../app');

let server;
let base;
let tmpFile;
let tokens = {};
let ctx = {};

async function req(method, url, { token, body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

before(async () => {
  tmpFile = path.join(os.tmpdir(), `btbms-test-${Date.now()}.json`);
  const store = new FileStore(tmpFile);
  await store.init();
  const seeded = await seed(store);
  ctx = seeded;
  const app = buildApp(store);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((r) => server.close(r));
  try { fs.unlinkSync(tmpFile); } catch {}
});

test('health endpoint reports ok', async () => {
  const r = await req('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.success, true);
});

test('seeded demo logins work for admin, officer, passenger', async () => {
  for (const [role, email] of [['admin', 'admin@btbms.rw'], ['officer', 'officer@btbms.rw'], ['passenger', 'passenger@btbms.rw']]) {
    const r = await req('POST', '/api/auth/login', { body: { email, password: '123456' } });
    assert.equal(r.status, 200, `${email} login failed: ${JSON.stringify(r.json)}`);
    assert.equal(r.json.user.role, role);
    assert.ok(r.json.token);
    tokens[role] = r.json.token;
  }
});

test('wrong password is rejected with 401', async () => {
  const r = await req('POST', '/api/auth/login', { body: { email: 'passenger@btbms.rw', password: 'wrong-pass' } });
  assert.equal(r.status, 401);
});

test('passenger registration creates a passenger account (no privilege escalation)', async () => {
  const r = await req('POST', '/api/auth/register', {
    body: { fullName: 'Test Traveler', email: 'traveler@test.rw', phone: '0788000999', password: 'secret123', role: 'admin' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.user.role, 'passenger');
  tokens.newPassenger = r.json.token;
  ctx.newPassengerId = r.json.user.id;
});

test('duplicate email registration is rejected with 409', async () => {
  const r = await req('POST', '/api/auth/register', {
    body: { fullName: 'Dup', email: 'traveler@test.rw', password: 'secret123' },
  });
  assert.equal(r.status, 409);
});

test('public schedule search returns upcoming trips with route/bus/availability', async () => {
  const r = await req('GET', '/api/schedules');
  assert.equal(r.status, 200);
  assert.ok(r.json.schedules.length >= 5);
  const s = r.json.schedules[0];
  assert.ok(s.route && s.route.departure);
  assert.ok(s.bus && s.bus.registrationNumber);
  assert.ok(typeof s.availableSeats === 'number');
});

test('seat map for a schedule lists every bus seat as available initially', async () => {
  const sched = ctx.schedules[0];
  const r = await req('GET', `/api/schedules/${sched.id}/seats`);
  assert.equal(r.status, 200);
  assert.equal(r.json.availableCount, r.json.totalSeats);
  ctx.firstSeat = r.json.seats.find((s) => s.seatNumber === '1');
  assert.ok(ctx.firstSeat);
});

test('booking locks chosen seats and payment issues exactly one ticket', async () => {
  const sched = ctx.schedules[0];
  const seatsR = await req('GET', `/api/schedules/${sched.id}/seats`);
  const seat1 = seatsR.json.seats.find((s) => s.seatNumber === '1');
  const seat2 = seatsR.json.seats.find((s) => s.seatNumber === '2');

  const bk = await req('POST', '/api/bookings', {
    token: tokens.newPassenger,
    body: { scheduleId: sched.id, seatIds: [seat1.id, seat2.id] },
  });
  assert.equal(bk.status, 201, JSON.stringify(bk.json));
  assert.equal(bk.json.booking.status, 'pending');
  assert.equal(bk.json.booking.totalAmount, Number(sched.ticketPrice) * 2);
  ctx.booking = bk.json.booking;

  // Seat map now shows them booked
  const after = await req('GET', `/api/schedules/${sched.id}/seats`);
  assert.equal(after.json.seats.find((s) => s.id === seat1.id).status, 'booked');
  assert.equal(after.json.availableCount, after.json.totalSeats - 2);

  // Wrong amount -> failed payment, no ticket, booking still pending
  const bad = await req('POST', '/api/payments', {
    token: tokens.newPassenger,
    body: { bookingId: ctx.booking.id, amount: 1, method: 'Mobile Money', phone: '0788000999' },
  });
  assert.equal(bad.json.success, false);
  assert.equal(bad.json.payment.status, 'failed');
  assert.equal(bad.json.ticket, null);

  // Correct amount -> successful, ticket issued, booking paid
  const good = await req('POST', '/api/payments', {
    token: tokens.newPassenger,
    body: { bookingId: ctx.booking.id, amount: ctx.booking.totalAmount, method: 'Mobile Money', phone: '0788000999' },
  });
  assert.equal(good.status, 201, JSON.stringify(good.json));
  assert.equal(good.json.success, true);
  assert.equal(good.json.payment.status, 'successful');
  assert.ok(good.json.ticket && good.json.ticket.ticketNumber);
  assert.equal(good.json.booking.status, 'paid');
  ctx.ticket = good.json.ticket;

  // Ticket retrievable by booking
  const t = await req('GET', `/api/tickets/booking/${ctx.booking.id}`, { token: tokens.newPassenger });
  assert.equal(t.status, 200);
  assert.equal(t.json.ticket.ticketNumber, ctx.ticket.ticketNumber);
  assert.ok(t.json.ticket.route.departure);
});

test('CRITICAL: duplicate seat booking for same schedule is rejected (409)', async () => {
  const sched = ctx.schedules[0];
  const seatsR = await req('GET', `/api/schedules/${sched.id}/seats`);
  const taken = seatsR.json.seats.find((s) => s.status === 'booked');
  assert.ok(taken);
  const dup = await req('POST', '/api/bookings', {
    token: tokens.passenger,
    body: { scheduleId: sched.id, seatIds: [taken.id] },
  });
  assert.equal(dup.status, 409, JSON.stringify(dup.json));
  assert.match(dup.json.message, /already booked/i);
});

test('same physical seat CAN be booked on a different schedule', async () => {
  const other = ctx.schedules.find((s) => s.id !== ctx.schedules[0].id && Number(s.busId) === Number(ctx.schedules[0].busId));
  assert.ok(other, 'need another schedule on same bus');
  const seatsR = await req('GET', `/api/schedules/${other.id}/seats`);
  const seat1 = seatsR.json.seats.find((s) => s.seatNumber === '1');
  const bk = await req('POST', '/api/bookings', {
    token: tokens.passenger,
    body: { scheduleId: other.id, seatIds: [seat1.id] },
  });
  assert.equal(bk.status, 201, JSON.stringify(bk.json));
});

test('passenger cannot access another passenger booking (403)', async () => {
  const r = await req('GET', `/api/bookings/${ctx.booking.id}`, { token: tokens.passenger });
  assert.equal(r.status, 403);
});

test('passenger is forbidden from admin endpoints (403)', async () => {
  const r = await req('POST', '/api/buses', {
    token: tokens.passenger,
    body: { registrationNumber: 'XXX 000', nameModel: 'Test', seatingCapacity: 10 },
  });
  assert.equal(r.status, 403);
  const r2 = await req('GET', '/api/reports/dashboard', { token: tokens.passenger });
  assert.equal(r2.status, 403);
});

test('unauthenticated protected endpoint returns 401', async () => {
  const r = await req('GET', '/api/bookings/my');
  assert.equal(r.status, 401);
});

test('admin CRUD: bus, route, schedule lifecycle', async () => {
  const bus = await req('POST', '/api/buses', {
    token: tokens.admin,
    body: { registrationNumber: 'TEST 001 A', nameModel: 'Test Bus', busType: 'Standard', seatingCapacity: 12 },
  });
  assert.equal(bus.status, 201, JSON.stringify(bus.json));
  assert.equal(bus.json.bus.seatingCapacity, 12);

  // Seats auto-generated
  const busSeats = await req('GET', `/api/buses/${bus.json.bus.id}/seats`);
  assert.equal(busSeats.json.count, 12);

  const route = await req('POST', '/api/routes', {
    token: tokens.admin,
    body: { departure: 'Kigali', destination: 'Testville', distanceKm: 42, ticketPrice: 3000 },
  });
  assert.equal(route.status, 201, JSON.stringify(route.json));

  const sched = await req('POST', '/api/schedules', {
    token: tokens.admin,
    body: { busId: bus.json.bus.id, routeId: route.json.route.id, travelDate: '2099-01-15', departureTime: '08:00', arrivalTime: '09:00' },
  });
  assert.equal(sched.status, 201, JSON.stringify(sched.json));
  assert.equal(Number(sched.json.schedule.ticketPrice), 3000);

  // Same bus/date/time clash rejected
  const clash = await req('POST', '/api/schedules', {
    token: tokens.admin,
    body: { busId: bus.json.bus.id, routeId: route.json.route.id, travelDate: '2099-01-15', departureTime: '08:00' },
  });
  assert.equal(clash.status, 409);

  // Update bus capacity grows seats
  const upd = await req('PUT', `/api/buses/${bus.json.bus.id}`, { token: tokens.admin, body: { seatingCapacity: 14 } });
  assert.equal(upd.status, 200);
  const busSeats2 = await req('GET', `/api/buses/${bus.json.bus.id}/seats`);
  assert.equal(busSeats2.json.count, 14);
});

test('officer walk-in booking with passenger name + cash payment + ticket', async () => {
  const sched = ctx.schedules[1];
  const seatsR = await req('GET', `/api/schedules/${sched.id}/seats`);
  const free = seatsR.json.seats.find((s) => s.status === 'available');
  const bk = await req('POST', '/api/bookings', {
    token: tokens.officer,
    body: { scheduleId: sched.id, seatIds: [free.id], passengerName: 'Walk In Person' },
  });
  assert.equal(bk.status, 201, JSON.stringify(bk.json));
  assert.equal(bk.json.booking.passengerName, 'Walk In Person');

  const pay = await req('POST', '/api/payments', {
    token: tokens.officer,
    body: { bookingId: bk.json.booking.id, amount: bk.json.booking.totalAmount, method: 'Cash' },
  });
  assert.equal(pay.json.success, true);
  assert.ok(pay.json.ticket);
});

test('cancelling a pending booking frees the seat', async () => {
  const sched = ctx.schedules[2];
  const seatsR = await req('GET', `/api/schedules/${sched.id}/seats`);
  const free = seatsR.json.seats.find((s) => s.status === 'available');
  const bk = await req('POST', '/api/bookings', { token: tokens.passenger, body: { scheduleId: sched.id, seatIds: [free.id] } });
  assert.equal(bk.status, 201);
  const cancel = await req('POST', `/api/bookings/${bk.json.booking.id}/cancel`, { token: tokens.passenger });
  assert.equal(cancel.status, 200);
  const after = await req('GET', `/api/schedules/${sched.id}/seats`);
  assert.equal(after.json.seats.find((s) => s.id === free.id).status, 'available');
});

test('admin dashboard and reports return consistent totals', async () => {
  const dash = await req('GET', '/api/reports/dashboard', { token: tokens.admin });
  assert.equal(dash.status, 200);
  assert.ok(dash.json.stats.totalRevenue > 0, 'revenue should include paid bookings from this suite');
  assert.ok(dash.json.stats.totalPassengers >= 2);

  for (const path of ['/api/reports/daily', '/api/reports/weekly', '/api/reports/monthly', '/api/reports/revenue', '/api/reports/per-bus', '/api/reports/passengers', '/api/reports/schedules', '/api/reports/cancelled']) {
    const r = await req('GET', path, { token: tokens.admin });
    assert.equal(r.status, 200, `${path} -> ${r.status} ${JSON.stringify(r.json)}`);
  }
  const rev = await req('GET', '/api/reports/revenue', { token: tokens.admin });
  assert.equal(rev.json.totalRevenue, dash.json.stats.totalRevenue);
});
