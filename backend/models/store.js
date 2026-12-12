/**
 * Data store abstraction.
 * - MySQLStore  : real MySQL via mysql2/promise, parameterized queries (used when DB_MODE=mysql, or auto+reachable)
 * - FileStore   : JSON file fallback so the demo/tests run even without a MySQL server installed.
 * Both expose the SAME async interface used by controllers:
 *   list(table), get(table,id), insert(table,obj), update(table,id,obj),
 *   remove(table,id), findBy(table,field,value), findAllBy(table,field,value)
 */
const fs = require('fs');
const path = require('path');

const TABLES = ['users', 'buses', 'routes', 'schedules', 'seats', 'bookings', 'booking_seats', 'payments', 'tickets'];

// Columns allowed per table (whitelist -> safe parameterized SQL)
const COLUMNS = {
  users: ['id', 'fullName', 'email', 'phone', 'passwordHash', 'role', 'status', 'createdAt'],
  buses: ['id', 'registrationNumber', 'nameModel', 'busType', 'seatingCapacity', 'status', 'createdAt'],
  routes: ['id', 'departure', 'destination', 'distanceKm', 'ticketPrice', 'status', 'createdAt'],
  schedules: ['id', 'busId', 'routeId', 'travelDate', 'departureTime', 'arrivalTime', 'ticketPrice', 'status', 'createdAt'],
  seats: ['id', 'busId', 'seatNumber', 'createdAt'],
  bookings: ['id', 'bookingRef', 'passengerId', 'passengerName', 'scheduleId', 'bookingDate', 'travelDate', 'totalAmount', 'status', 'createdAt'],
  booking_seats: ['id', 'bookingId', 'scheduleId', 'seatId', 'seatNumber', 'createdAt'],
  payments: ['id', 'bookingId', 'amount', 'method', 'transactionRef', 'status', 'paymentDate', 'createdAt'],
  tickets: ['id', 'ticketNumber', 'bookingId', 'passengerId', 'scheduleId', 'seatNumber', 'amountPaid', 'status', 'createdAt'],
};

// camelCase (JS) -> snake_case (MySQL column)
const toSnake = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const toCamel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

function assertTable(table) {
  if (!TABLES.includes(table)) throw new Error(`Unknown table: ${table}`);
}
function pick(table, obj) {
  const out = {};
  for (const c of COLUMNS[table]) if (obj[c] !== undefined) out[c] = obj[c];
  return out;
}
const nowISO = () => new Date().toISOString();

class FileStore {
  constructor(file) {
    this.file = file || path.join(__dirname, '..', 'data', 'store.json');
    this.data = {};
    this.mode = 'file';
  }
  async init() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (fs.existsSync(this.file)) {
      try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = {}; }
    }
    for (const t of TABLES) if (!Array.isArray(this.data[t])) this.data[t] = [];
    this._save();
  }
  _save() { fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2)); }
  _nextId(table) { return this.data[table].reduce((m, r) => Math.max(m, r.id || 0), 0) + 1; }
  async list(table) { assertTable(table); return [...this.data[table]]; }
  async get(table, id) { assertTable(table); return this.data[table].find((r) => r.id === Number(id)) || null; }
  async findBy(table, field, value) { assertTable(table); return this.data[table].find((r) => String(r[field]) === String(value)) || null; }
  async findAllBy(table, field, value) { assertTable(table); return this.data[table].filter((r) => String(r[field]) === String(value)); }
  async insert(table, obj) {
    assertTable(table);
    const row = { id: this._nextId(table), ...pick(table, obj), createdAt: obj.createdAt || nowISO() };
    this.data[table].push(row);
    this._save();
    return row;
  }
  async update(table, id, patch) {
    assertTable(table);
    const row = this.data[table].find((r) => r.id === Number(id));
    if (!row) return null;
    Object.assign(row, pick(table, patch));
    this._save();
    return row;
  }
  async remove(table, id) {
    assertTable(table);
    const before = this.data[table].length;
    this.data[table] = this.data[table].filter((r) => r.id !== Number(id));
    this._save();
    return before !== this.data[table].length;
  }
}

const SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS users (id INT AUTO_INCREMENT PRIMARY KEY, full_name VARCHAR(120) NOT NULL, email VARCHAR(160) NOT NULL UNIQUE, phone VARCHAR(30), password_hash VARCHAR(255) NOT NULL, role ENUM('admin','passenger','officer') NOT NULL DEFAULT 'passenger', status VARCHAR(30) NOT NULL DEFAULT 'active', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS buses (id INT AUTO_INCREMENT PRIMARY KEY, registration_number VARCHAR(40) NOT NULL UNIQUE, name_model VARCHAR(120) NOT NULL, bus_type VARCHAR(60), seating_capacity INT NOT NULL DEFAULT 30, status VARCHAR(30) NOT NULL DEFAULT 'active', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS routes (id INT AUTO_INCREMENT PRIMARY KEY, departure VARCHAR(120) NOT NULL, destination VARCHAR(120) NOT NULL, distance_km DECIMAL(10,2), ticket_price DECIMAL(10,2) NOT NULL, status VARCHAR(30) NOT NULL DEFAULT 'active', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS schedules (id INT AUTO_INCREMENT PRIMARY KEY, bus_id INT NOT NULL, route_id INT NOT NULL, travel_date DATE NOT NULL, departure_time VARCHAR(10) NOT NULL, arrival_time VARCHAR(10), ticket_price DECIMAL(10,2) NOT NULL, status VARCHAR(30) NOT NULL DEFAULT 'scheduled', created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (bus_id) REFERENCES buses(id), FOREIGN KEY (route_id) REFERENCES routes(id))`,
  `CREATE TABLE IF NOT EXISTS seats (id INT AUTO_INCREMENT PRIMARY KEY, bus_id INT NOT NULL, seat_number VARCHAR(10) NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_bus_seat (bus_id, seat_number), FOREIGN KEY (bus_id) REFERENCES buses(id) ON DELETE CASCADE)`,
  `CREATE TABLE IF NOT EXISTS bookings (id INT AUTO_INCREMENT PRIMARY KEY, booking_ref VARCHAR(40) NOT NULL UNIQUE, passenger_id INT NOT NULL, passenger_name VARCHAR(120), schedule_id INT NOT NULL, booking_date DATETIME DEFAULT CURRENT_TIMESTAMP, travel_date DATE, total_amount DECIMAL(10,2) NOT NULL, status VARCHAR(30) NOT NULL DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (passenger_id) REFERENCES users(id), FOREIGN KEY (schedule_id) REFERENCES schedules(id))`,
  `CREATE TABLE IF NOT EXISTS booking_seats (id INT AUTO_INCREMENT PRIMARY KEY, booking_id INT NOT NULL, schedule_id INT NOT NULL, seat_id INT NOT NULL, seat_number VARCHAR(10) NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_schedule_seat (schedule_id, seat_id), FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE, FOREIGN KEY (schedule_id) REFERENCES schedules(id))`,
  `CREATE TABLE IF NOT EXISTS payments (id INT AUTO_INCREMENT PRIMARY KEY, booking_id INT NOT NULL, amount DECIMAL(10,2) NOT NULL, method VARCHAR(40) NOT NULL, transaction_ref VARCHAR(80) UNIQUE, status VARCHAR(30) NOT NULL DEFAULT 'pending', payment_date DATETIME DEFAULT CURRENT_TIMESTAMP, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (booking_id) REFERENCES bookings(id))`,
  `CREATE TABLE IF NOT EXISTS tickets (id INT AUTO_INCREMENT PRIMARY KEY, ticket_number VARCHAR(40) NOT NULL UNIQUE, booking_id INT NOT NULL UNIQUE, passenger_id INT, schedule_id INT, seat_number VARCHAR(10), amount_paid DECIMAL(10,2), status VARCHAR(30) NOT NULL DEFAULT 'issued', created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (booking_id) REFERENCES bookings(id))`,
];

class MySQLStore {
  constructor(cfg) {
    this.mode = 'mysql';
    this.cfg = cfg;
    this.pool = null;
  }
  async init() {
    const mysql = require('mysql2/promise');
    this.pool = mysql.createPool({
      host: this.cfg.host, port: this.cfg.port, user: this.cfg.user,
      password: this.cfg.password, database: this.cfg.database,
      waitForConnections: true, connectionLimit: 10,
      connectTimeout: 4000,
    });
    // Verify connectivity (throws if unreachable)
    const conn = await this.pool.getConnection();
    try { await conn.query('SELECT 1'); } finally { conn.release(); }
    for (const sql of SCHEMA_SQL) await this.pool.query(sql);
  }
  _row(table, r) {
    if (!r) return null;
    const out = {};
    for (const k of Object.keys(r)) out[toCamel(k)] = r[k];
    // Normalize Dates to ISO strings for travelDate etc.
    for (const k of Object.keys(out)) if (out[k] instanceof Date) out[k] = out[k].toISOString().slice(0, 10);
    return out;
  }
  async list(table) {
    assertTable(table);
    const [rows] = await this.pool.query(`SELECT * FROM \`${table}\` ORDER BY id ASC`);
    return rows.map((r) => this._row(table, r));
  }
  async get(table, id) {
    assertTable(table);
    const [rows] = await this.pool.query(`SELECT * FROM \`${table}\` WHERE id = ?`, [id]);
    return rows.length ? this._row(table, rows[0]) : null;
  }
  async findBy(table, field, value) {
    assertTable(table);
    const col = toSnake(field);
    const [rows] = await this.pool.query(`SELECT * FROM \`${table}\` WHERE \`${col}\` = ? LIMIT 1`, [value]);
    return rows.length ? this._row(table, rows[0]) : null;
  }
  async findAllBy(table, field, value) {
    assertTable(table);
    const col = toSnake(field);
    const [rows] = await this.pool.query(`SELECT * FROM \`${table}\` WHERE \`${col}\` = ?`, [value]);
    return rows.map((r) => this._row(table, r));
  }
  async insert(table, obj) {
    assertTable(table);
    const data = pick(table, obj);
    delete data.id;
    const cols = Object.keys(data);
    const sql = `INSERT INTO \`${table}\` (${cols.map((c) => '`' + toSnake(c) + '`').join(',')}) VALUES (${cols.map(() => '?').join(',')})`;
    const [res] = await this.pool.query(sql, cols.map((c) => data[c]));
    return this.get(table, res.insertId);
  }
  async update(table, id, patch) {
    assertTable(table);
    const data = pick(table, patch);
    delete data.id;
    const cols = Object.keys(data);
    if (!cols.length) return this.get(table, id);
    const sql = `UPDATE \`${table}\` SET ${cols.map((c) => '`' + toSnake(c) + '` = ?').join(', ')} WHERE id = ?`;
    await this.pool.query(sql, [...cols.map((c) => data[c]), id]);
    return this.get(table, id);
  }
  async remove(table, id) {
    assertTable(table);
    const [res] = await this.pool.query(`DELETE FROM \`${table}\` WHERE id = ?`, [id]);
    return res.affectedRows > 0;
  }
}

async function createStore() {
  const mode = (process.env.DB_MODE || 'auto').toLowerCase();
  const cfg = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bus_ticket_db',
  };
  if (mode === 'memory' || mode === 'file') {
    const s = new FileStore(process.env.DATA_FILE || undefined);
    await s.init();
    return s;
  }
  if (mode === 'mysql' || mode === 'auto') {
    try {
      const s = new MySQLStore(cfg);
      await s.init();
      console.log('[db] Connected to MySQL database:', cfg.database);
      return s;
    } catch (err) {
      if (mode === 'mysql') throw err;
      console.warn('[db] MySQL not reachable (' + err.code + ': ' + err.message + '). Falling back to file store at backend/data/store.json');
      console.warn('[db] Install/start MySQL (XAMPP) and import database/bus_ticket_db.sql, or set DB_MODE=file for the demo store.');
      const s = new FileStore(process.env.DATA_FILE || undefined);
      await s.init();
      return s;
    }
  }
  throw new Error('Invalid DB_MODE: ' + mode);
}

module.exports = { createStore, FileStore, MySQLStore, TABLES, COLUMNS };
