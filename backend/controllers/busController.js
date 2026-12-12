const { asyncHandler, AppError, requireFields } = require('../services/helpers');

// Generate physical seat rows for a bus (1..capacity)
async function generateSeats(store, busId, capacity) {
  const existing = await store.findAllBy('seats', 'busId', busId);
  const have = new Set(existing.map((s) => String(s.seatNumber)));
  for (let i = 1; i <= Number(capacity); i++) {
    if (!have.has(String(i))) await store.insert('seats', { busId: Number(busId), seatNumber: String(i) });
  }
}

const listBuses = (store) => asyncHandler(async (req, res) => {
  let buses = await store.list('buses');
  if (req.query.status) buses = buses.filter((b) => b.status === req.query.status);
  res.json({ success: true, count: buses.length, buses });
});

const getBus = (store) => asyncHandler(async (req, res) => {
  const bus = await store.get('buses', req.params.id);
  if (!bus) throw new AppError('Bus not found', 404);
  res.json({ success: true, bus });
});

const createBus = (store) => asyncHandler(async (req, res) => {
  requireFields(req.body, ['registrationNumber', 'nameModel', 'seatingCapacity']);
  const capacity = Number(req.body.seatingCapacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) throw new AppError('Seating capacity must be between 1 and 200', 400);
  const dupe = await store.findBy('buses', 'registrationNumber', String(req.body.registrationNumber).trim());
  if (dupe) throw new AppError('A bus with this registration number already exists', 409);
  const bus = await store.insert('buses', {
    registrationNumber: String(req.body.registrationNumber).trim(),
    nameModel: String(req.body.nameModel).trim(),
    busType: req.body.busType || 'Standard',
    seatingCapacity: capacity,
    status: req.body.status || 'active',
  });
  await generateSeats(store, bus.id, capacity);
  res.status(201).json({ success: true, message: 'Bus added successfully', bus });
});

const updateBus = (store) => asyncHandler(async (req, res) => {
  const bus = await store.get('buses', req.params.id);
  if (!bus) throw new AppError('Bus not found', 404);
  const patch = {};
  if (req.body.registrationNumber) patch.registrationNumber = String(req.body.registrationNumber).trim();
  if (req.body.nameModel) patch.nameModel = String(req.body.nameModel).trim();
  if (req.body.busType) patch.busType = req.body.busType;
  if (req.body.status) patch.status = req.body.status;
  if (req.body.seatingCapacity !== undefined) {
    const cap = Number(req.body.seatingCapacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 200) throw new AppError('Seating capacity must be between 1 and 200', 400);
    patch.seatingCapacity = cap;
  }
  const updated = await store.update('buses', bus.id, patch);
  if (patch.seatingCapacity) await generateSeats(store, bus.id, patch.seatingCapacity);
  res.json({ success: true, message: 'Bus updated', bus: updated });
});

const deleteBus = (store) => asyncHandler(async (req, res) => {
  const bus = await store.get('buses', req.params.id);
  if (!bus) throw new AppError('Bus not found', 404);
  const schedules = await store.findAllBy('schedules', 'busId', bus.id);
  const active = schedules.filter((s) => s.status === 'scheduled');
  if (active.length) throw new AppError('Cannot delete: this bus is assigned to active schedules. Cancel those schedules first.', 400);
  const seats = await store.findAllBy('seats', 'busId', bus.id);
  for (const s of seats) await store.remove('seats', s.id);
  await store.remove('buses', bus.id);
  res.json({ success: true, message: 'Bus deleted' });
});

module.exports = { listBuses, getBus, createBus, updateBus, deleteBus, generateSeats };
