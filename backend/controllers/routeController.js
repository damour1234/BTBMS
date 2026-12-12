const { asyncHandler, AppError, requireFields } = require('../services/helpers');

const listRoutes = (store) => asyncHandler(async (req, res) => {
  let routes = await store.list('routes');
  if (req.query.status) routes = routes.filter((r) => r.status === req.query.status);
  if (req.query.search) {
    const q = String(req.query.search).toLowerCase();
    routes = routes.filter((r) => (r.departure + ' ' + r.destination).toLowerCase().includes(q));
  }
  res.json({ success: true, count: routes.length, routes });
});

const getRoute = (store) => asyncHandler(async (req, res) => {
  const route = await store.get('routes', req.params.id);
  if (!route) throw new AppError('Route not found', 404);
  res.json({ success: true, route });
});

const createRoute = (store) => asyncHandler(async (req, res) => {
  requireFields(req.body, ['departure', 'destination', 'ticketPrice']);
  const price = Number(req.body.ticketPrice);
  if (!(price > 0)) throw new AppError('Ticket price must be greater than 0', 400);
  const all = await store.list('routes');
  const dupe = all.find((r) =>
    r.departure.toLowerCase() === String(req.body.departure).trim().toLowerCase() &&
    r.destination.toLowerCase() === String(req.body.destination).trim().toLowerCase());
  if (dupe) throw new AppError('This route already exists', 409);
  const route = await store.insert('routes', {
    departure: String(req.body.departure).trim(),
    destination: String(req.body.destination).trim(),
    distanceKm: req.body.distanceKm ? Number(req.body.distanceKm) : null,
    ticketPrice: price,
    status: req.body.status || 'active',
  });
  res.status(201).json({ success: true, message: 'Route added successfully', route });
});

const updateRoute = (store) => asyncHandler(async (req, res) => {
  const route = await store.get('routes', req.params.id);
  if (!route) throw new AppError('Route not found', 404);
  const patch = {};
  if (req.body.departure) patch.departure = String(req.body.departure).trim();
  if (req.body.destination) patch.destination = String(req.body.destination).trim();
  if (req.body.distanceKm !== undefined) patch.distanceKm = req.body.distanceKm ? Number(req.body.distanceKm) : null;
  if (req.body.ticketPrice !== undefined) {
    if (!(Number(req.body.ticketPrice) > 0)) throw new AppError('Ticket price must be greater than 0', 400);
    patch.ticketPrice = Number(req.body.ticketPrice);
  }
  if (req.body.status) patch.status = req.body.status;
  const updated = await store.update('routes', route.id, patch);
  res.json({ success: true, message: 'Route updated', route: updated });
});

const deleteRoute = (store) => asyncHandler(async (req, res) => {
  const route = await store.get('routes', req.params.id);
  if (!route) throw new AppError('Route not found', 404);
  const schedules = await store.findAllBy('schedules', 'routeId', route.id);
  if (schedules.some((s) => s.status === 'scheduled')) throw new AppError('Cannot delete: this route has scheduled trips.', 400);
  await store.remove('routes', route.id);
  res.json({ success: true, message: 'Route deleted' });
});

module.exports = { listRoutes, getRoute, createRoute, updateRoute, deleteRoute };
