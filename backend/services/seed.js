const bcrypt = require('bcryptjs');
const { toDateStr, addDays } = require('./helpers');
const { generateSeats } = require('../controllers/busController');

const DEMO_PASSWORD = '123456';

async function ensureUser(store, fullName, email, phone, role) {
  const existing = await store.findBy('users', 'email', email);
  if (existing) return existing;
  return store.insert('users', {
    fullName, email, phone,
    passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
    role, status: 'active',
  });
}

async function seed(store) {
  const [admin, officer, passenger] = await Promise.all([
    ensureUser(store, 'System Administrator', 'admin@btbms.rw', '0788000001', 'admin'),
    ensureUser(store, 'Ticket Officer', 'officer@btbms.rw', '0788000002', 'officer'),
    ensureUser(store, 'Aline Uwase', 'passenger@btbms.rw', '0788123456', 'passenger'),
  ]);

  const busesData = [
    { registrationNumber: 'RAD 123 A', nameModel: 'Scania K410', busType: 'Luxury', seatingCapacity: 40, status: 'active' },
    { registrationNumber: 'RAD 456 B', nameModel: 'Mercedes-Benz 0403', busType: 'Standard', seatingCapacity: 35, status: 'active' },
    { registrationNumber: 'RAE 789 C', nameModel: 'Higer KLQ6125', busType: 'Standard', seatingCapacity: 45, status: 'active' },
    { registrationNumber: 'RAF 101 D', nameModel: 'Toyota Coaster', busType: 'Mini', seatingCapacity: 25, status: 'active' },
  ];
  const buses = [];
  for (const b of busesData) {
    let bus = await store.findBy('buses', 'registrationNumber', b.registrationNumber);
    if (!bus) bus = await store.insert('buses', b);
    await generateSeats(store, bus.id, bus.seatingCapacity);
    buses.push(bus);
  }

  const routesData = [
    { departure: 'Kigali', destination: 'Musanze', distanceKm: 100, ticketPrice: 3500 },
    { departure: 'Kigali', destination: 'Huye', distanceKm: 130, ticketPrice: 4000 },
    { departure: 'Kigali', destination: 'Rubavu', distanceKm: 160, ticketPrice: 5000 },
    { departure: 'Musanze', destination: 'Rubavu', distanceKm: 60, ticketPrice: 2500 },
    { departure: 'Kigali', destination: 'Rusumo', distanceKm: 160, ticketPrice: 5500 },
    { departure: 'Kigali', destination: 'Kibuye', distanceKm: 135, ticketPrice: 4500 },
  ];
  const routes = [];
  for (const r of routesData) {
    const all = await store.list('routes');
    let route = all.find((x) => x.departure === r.departure && x.destination === r.destination);
    if (!route) route = await store.insert('routes', { ...r, status: 'active' });
    routes.push(route);
  }

  const today = new Date();
  const schedulesData = [
    { bus: 0, route: 0, offset: 0, departureTime: '07:00', arrivalTime: '09:30' },
    { bus: 0, route: 0, offset: 1, departureTime: '07:00', arrivalTime: '09:30' },
    { bus: 1, route: 1, offset: 0, departureTime: '08:00', arrivalTime: '11:00' },
    { bus: 1, route: 2, offset: 1, departureTime: '06:30', arrivalTime: '10:00' },
    { bus: 2, route: 3, offset: 0, departureTime: '09:00', arrivalTime: '10:30' },
    { bus: 2, route: 0, offset: 2, departureTime: '14:00', arrivalTime: '16:30' },
    { bus: 3, route: 4, offset: 1, departureTime: '05:30', arrivalTime: '09:30' },
    { bus: 0, route: 1, offset: 3, departureTime: '13:00', arrivalTime: '16:00' },
    { bus: 1, route: 5, offset: 2, departureTime: '10:00', arrivalTime: '13:00' },
    { bus: 2, route: 1, offset: 1, departureTime: '09:30', arrivalTime: '12:30' },
  ];
  const schedules = [];
  for (const s of schedulesData) {
    const travelDate = toDateStr(addDays(today, s.offset));
    const all = await store.list('schedules');
    let sched = all.find((x) =>
      Number(x.busId) === buses[s.bus].id && Number(x.routeId) === routes[s.route].id &&
      String(x.travelDate).slice(0, 10) === travelDate && String(x.departureTime) === s.departureTime);
    if (!sched) {
      sched = await store.insert('schedules', {
        busId: buses[s.bus].id,
        routeId: routes[s.route].id,
        travelDate,
        departureTime: s.departureTime,
        arrivalTime: s.arrivalTime,
        ticketPrice: routes[s.route].ticketPrice,
        status: 'scheduled',
      });
    }
    schedules.push(sched);
  }

  return { admin, officer, passenger, buses, routes, schedules };
}

module.exports = { seed, DEMO_PASSWORD };
