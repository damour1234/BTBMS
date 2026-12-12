const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { asyncHandler, AppError, isEmail, requireFields, publicUser } = require('../services/helpers');

const ROLES = ['admin', 'passenger', 'officer'];

function signToken(storeUser) {
  return jwt.sign(
    { id: storeUser.id, email: storeUser.email, role: storeUser.role },
    process.env.JWT_SECRET || 'dev-secret-change-me',
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

const register = (store) => asyncHandler(async (req, res) => {
  const { fullName, email, phone, password, role } = req.body || {};
  requireFields(req.body, ['fullName', 'email', 'password']);
  if (!isEmail(email)) throw new AppError('Please provide a valid email address', 400);
  if (String(password).length < 6) throw new AppError('Password must be at least 6 characters', 400);
  // Self-registration is always a passenger (prevents privilege escalation)
  const assignedRole = 'passenger';
  if (role && !ROLES.includes(role)) throw new AppError('Invalid role', 400);

  const existing = await store.findBy('users', 'email', String(email).trim().toLowerCase());
  if (existing) throw new AppError('An account with this email already exists', 409);

  const passwordHash = await bcrypt.hash(String(password), 10);
  const user = await store.insert('users', {
    fullName: String(fullName).trim(),
    email: String(email).trim().toLowerCase(),
    phone: phone ? String(phone).trim() : null,
    passwordHash,
    role: assignedRole,
    status: 'active',
  });
  res.status(201).json({ success: true, message: 'Registration successful. You can now log in.', token: signToken(user), user: publicUser(user) });
});

const login = (store) => asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  requireFields(req.body, ['email', 'password']);
  const user = await store.findBy('users', 'email', String(email).trim().toLowerCase());
  if (!user) throw new AppError('Invalid email or password', 401);
  if (user.status && user.status !== 'active') throw new AppError('This account is disabled. Contact the administrator.', 403);
  const ok = await bcrypt.compare(String(password), user.passwordHash);
  if (!ok) throw new AppError('Invalid email or password', 401);
  res.json({ success: true, message: 'Login successful', token: signToken(user), user: publicUser(user) });
});

const me = (store) => asyncHandler(async (req, res) => {
  const user = await store.get('users', req.user.id);
  if (!user) throw new AppError('User not found', 404);
  res.json({ success: true, user: publicUser(user) });
});

const updateMe = (store) => asyncHandler(async (req, res) => {
  const patch = {};
  if (req.body.fullName) patch.fullName = String(req.body.fullName).trim();
  if (req.body.phone !== undefined) patch.phone = req.body.phone ? String(req.body.phone).trim() : null;
  if (req.body.password) {
    if (String(req.body.password).length < 6) throw new AppError('Password must be at least 6 characters', 400);
    patch.passwordHash = await bcrypt.hash(String(req.body.password), 10);
  }
  const user = await store.update('users', req.user.id, patch);
  res.json({ success: true, message: 'Profile updated', user: publicUser(user) });
});

// Admin: list / create (any role) / update / delete users
const listUsers = (store) => asyncHandler(async (req, res) => {
  const users = await store.list('users');
  const q = String(req.query.search || '').toLowerCase();
  const filtered = q ? users.filter((u) => (u.fullName + u.email + (u.phone || '')).toLowerCase().includes(q)) : users;
  res.json({ success: true, count: filtered.length, users: filtered.map(publicUser) });
});

const createUser = (store) => asyncHandler(async (req, res) => {
  const { fullName, email, phone, password, role, status } = req.body || {};
  requireFields(req.body, ['fullName', 'email', 'password']);
  if (!isEmail(email)) throw new AppError('Please provide a valid email address', 400);
  const assignedRole = role && ROLES.includes(role) ? role : 'passenger';
  if (await store.findBy('users', 'email', String(email).trim().toLowerCase()))
    throw new AppError('An account with this email already exists', 409);
  const user = await store.insert('users', {
    fullName: String(fullName).trim(), email: String(email).trim().toLowerCase(),
    phone: phone || null, passwordHash: await bcrypt.hash(String(password), 10),
    role: assignedRole, status: status || 'active',
  });
  res.status(201).json({ success: true, user: publicUser(user) });
});

const updateUser = (store) => asyncHandler(async (req, res) => {
  const target = await store.get('users', req.params.id);
  if (!target) throw new AppError('User not found', 404);
  const patch = {};
  if (req.body.fullName) patch.fullName = String(req.body.fullName).trim();
  if (req.body.phone !== undefined) patch.phone = req.body.phone;
  if (req.body.role && ROLES.includes(req.body.role)) patch.role = req.body.role;
  if (req.body.status) patch.status = req.body.status;
  if (req.body.password) patch.passwordHash = await bcrypt.hash(String(req.body.password), 10);
  const user = await store.update('users', target.id, patch);
  res.json({ success: true, user: publicUser(user) });
});

const deleteUser = (store) => asyncHandler(async (req, res) => {
  const target = await store.get('users', req.params.id);
  if (!target) throw new AppError('User not found', 404);
  if (Number(req.params.id) === req.user.id) throw new AppError('You cannot delete your own account', 400);
  await store.remove('users', target.id);
  res.json({ success: true, message: 'User deleted' });
});

module.exports = { register, login, me, updateMe, listUsers, createUser, updateUser, deleteUser, signToken };
