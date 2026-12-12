const crypto = require('crypto');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());

function requireFields(body, fields) {
  for (const f of fields) {
    if (body[f] === undefined || body[f] === null || String(body[f]).trim() === '') {
      throw new AppError(`"${f}" is required`, 400);
    }
  }
}

const genBookingRef = () =>
  'BK-' + crypto.randomBytes(4).toString('hex').toUpperCase() + '-' + Date.now().toString().slice(-6);

const genTicketNumber = () =>
  'TKT-' + Date.now().toString().slice(-6) + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();

const genTxnRef = (method) => {
  const prefix = method === 'Mobile Money' ? 'MM' : method === 'Cash' ? 'CASH' : 'BANK';
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};

const toDateStr = (d) => {
  const date = d instanceof Date ? d : new Date(d);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const addDays = (base, days) => {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
};

// Strip password hash before sending user to client
const publicUser = (u) => {
  if (!u) return null;
  const { passwordHash, password_hash, ...rest } = u;
  return rest;
};

module.exports = {
  asyncHandler, AppError, isEmail, requireFields,
  genBookingRef, genTicketNumber, genTxnRef, toDateStr, addDays, publicUser,
};
