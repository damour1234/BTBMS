-- ============================================================
-- BTBMS - Bus Ticket Booking and Management System
-- MySQL schema + seed data  (bus_ticket_db)
-- Import:  mysql -u root -p < bus_ticket_db.sql
--       or phpMyAdmin (XAMPP) -> Import -> choose this file
-- ============================================================

CREATE DATABASE IF NOT EXISTS bus_ticket_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE bus_ticket_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS tickets;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS booking_seats;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS schedules;
DROP TABLE IF EXISTS seats;
DROP TABLE IF EXISTS routes;
DROP TABLE IF EXISTS buses;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------- users (admin / passenger / ticket officer) ----------
CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  phone         VARCHAR(30),
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('admin','passenger','officer') NOT NULL DEFAULT 'passenger',
  status        VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------- buses ----------
CREATE TABLE buses (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  registration_number VARCHAR(40) NOT NULL UNIQUE,
  name_model         VARCHAR(120) NOT NULL,
  bus_type           VARCHAR(60),
  seating_capacity   INT NOT NULL DEFAULT 30,
  status             VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at         DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------- routes ----------
CREATE TABLE routes (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  departure    VARCHAR(120) NOT NULL,
  destination  VARCHAR(120) NOT NULL,
  distance_km  DECIMAL(10,2),
  ticket_price DECIMAL(10,2) NOT NULL,
  status       VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_route (departure, destination)
) ENGINE=InnoDB;

-- ---------- schedules (one trip = one schedule) ----------
CREATE TABLE schedules (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  bus_id        INT NOT NULL,
  route_id      INT NOT NULL,
  travel_date   DATE NOT NULL,
  departure_time VARCHAR(10) NOT NULL,
  arrival_time   VARCHAR(10),
  ticket_price   DECIMAL(10,2) NOT NULL,
  status         VARCHAR(30) NOT NULL DEFAULT 'scheduled',
  created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sched_bus   FOREIGN KEY (bus_id)   REFERENCES buses(id)  ON DELETE RESTRICT,
  CONSTRAINT fk_sched_route FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------- seats (physical seats that belong to a bus) ----------
CREATE TABLE seats (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  bus_id      INT NOT NULL,
  seat_number VARCHAR(10) NOT NULL,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bus_seat (bus_id, seat_number),
  CONSTRAINT fk_seat_bus FOREIGN KEY (bus_id) REFERENCES buses(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------- bookings ----------
CREATE TABLE bookings (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  booking_ref    VARCHAR(40) NOT NULL UNIQUE,
  passenger_id   INT NOT NULL,
  passenger_name VARCHAR(120),
  schedule_id    INT NOT NULL,
  booking_date   DATETIME DEFAULT CURRENT_TIMESTAMP,
  travel_date    DATE,
  total_amount   DECIMAL(10,2) NOT NULL,
  status         VARCHAR(30) NOT NULL DEFAULT 'pending',
  created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_book_passenger FOREIGN KEY (passenger_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_book_schedule  FOREIGN KEY (schedule_id)  REFERENCES schedules(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------- booking_seats (seat holds are PER SCHEDULE) ----------
-- UNIQUE(schedule_id, seat_id) is the hard guarantee against double booking.
CREATE TABLE booking_seats (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  booking_id  INT NOT NULL,
  schedule_id INT NOT NULL,
  seat_id     INT NOT NULL,
  seat_number VARCHAR(10) NOT NULL,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_schedule_seat (schedule_id, seat_id),
  CONSTRAINT fk_bs_booking  FOREIGN KEY (booking_id)  REFERENCES bookings(id)  ON DELETE CASCADE,
  CONSTRAINT fk_bs_schedule FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE RESTRICT,
  CONSTRAINT fk_bs_seat     FOREIGN KEY (seat_id)     REFERENCES seats(id)     ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------- payments ----------
CREATE TABLE payments (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  booking_id      INT NOT NULL,
  amount          DECIMAL(10,2) NOT NULL,
  method          VARCHAR(40) NOT NULL,              -- Mobile Money | Bank | Cash
  transaction_ref VARCHAR(80) UNIQUE,
  status          VARCHAR(30) NOT NULL DEFAULT 'pending', -- pending|successful|failed|refunded
  payment_date    DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pay_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ---------- tickets ----------
CREATE TABLE tickets (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  ticket_number VARCHAR(40) NOT NULL UNIQUE,
  booking_id    INT NOT NULL UNIQUE,               -- one ticket per paid booking
  passenger_id  INT,
  schedule_id   INT,
  seat_number   VARCHAR(10),
  amount_paid   DECIMAL(10,2),
  status        VARCHAR(30) NOT NULL DEFAULT 'issued',
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ticket_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ============================================================
-- SEED DATA
-- Passwords (all): 123456  (bcrypt hashes below; also created by backend seeder)
-- admin@btbms.rw (admin) | officer@btbms.rw (officer) | passenger@btbms.rw (passenger)
-- ============================================================
INSERT INTO users (full_name, email, phone, password_hash, role, status) VALUES
 ('System Administrator', 'admin@btbms.rw',    '0788000001', '$2a$10$8ChnTnnLXR1.AyfJhujf6O3w/neR0TJSMaSqX.mr9HBdn6NTWxTNa', 'admin',     'active'),
 ('Ticket Officer',       'officer@btbms.rw',  '0788000002', '$2a$10$8ChnTnnLXR1.AyfJhujf6O3w/neR0TJSMaSqX.mr9HBdn6NTWxTNa', 'officer',   'active'),
 ('Aline Uwase',          'passenger@btbms.rw','0788123456', '$2a$10$8ChnTnnLXR1.AyfJhujf6O3w/neR0TJSMaSqX.mr9HBdn6NTWxTNa', 'passenger', 'active');

INSERT INTO buses (registration_number, name_model, bus_type, seating_capacity, status) VALUES
 ('RAD 123 A', 'Scania K410',        'Luxury',  40, 'active'),
 ('RAD 456 B', 'Mercedes-Benz 0403', 'Standard', 35, 'active'),
 ('RAE 789 C', 'Higer KLQ6125',      'Standard', 45, 'active'),
 ('RAF 101 D', 'Toyota Coaster',     'Mini',    25, 'active');

INSERT INTO routes (departure, destination, distance_km, ticket_price, status) VALUES
 ('Kigali', 'Musanze', 100, 3500,  'active'),
 ('Kigali', 'Huye',     130, 4000,  'active'),
 ('Kigali', 'Rubavu',   160, 5000,  'active'),
 ('Musanze','Rubavu',    60, 2500,  'active'),
 ('Kigali', 'Rusumo',   160, 5500,  'active'),
 ('Kigali', 'Kibuye',   135, 4500,  'active');

-- Schedules for the coming days (CURDATE()-relative so the demo is never empty)
INSERT INTO schedules (bus_id, route_id, travel_date, departure_time, arrival_time, ticket_price, status) VALUES
 (1, 1, CURDATE(),       '07:00', '09:30', 3500, 'scheduled'),
 (1, 1, CURDATE()+1,     '07:00', '09:30', 3500, 'scheduled'),
 (2, 2, CURDATE(),       '08:00', '11:00', 4000, 'scheduled'),
 (2, 3, CURDATE()+1,     '06:30', '10:00', 5000, 'scheduled'),
 (3, 4, CURDATE(),       '09:00', '10:30', 2500, 'scheduled'),
 (3, 1, CURDATE()+2,     '14:00', '16:30', 3500, 'scheduled'),
 (4, 5, CURDATE()+1,     '05:30', '09:30', 5500, 'scheduled'),
 (1, 2, CURDATE()+3,     '13:00', '16:00', 4000, 'scheduled'),
 (2, 6, CURDATE()+2,     '10:00', '13:00', 4500, 'scheduled');

-- Seats generated for each bus according to its capacity (1..N)
INSERT INTO seats (bus_id, seat_number)
SELECT b.id, n.n
FROM buses b
JOIN (SELECT 1 n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5
      UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10
      UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15
      UNION ALL SELECT 16 UNION ALL SELECT 17 UNION ALL SELECT 18 UNION ALL SELECT 19 UNION ALL SELECT 20
      UNION ALL SELECT 21 UNION ALL SELECT 22 UNION ALL SELECT 23 UNION ALL SELECT 24 UNION ALL SELECT 25
      UNION ALL SELECT 26 UNION ALL SELECT 27 UNION ALL SELECT 28 UNION ALL SELECT 29 UNION ALL SELECT 30
      UNION ALL SELECT 31 UNION ALL SELECT 32 UNION ALL SELECT 33 UNION ALL SELECT 34 UNION ALL SELECT 35
      UNION ALL SELECT 36 UNION ALL SELECT 37 UNION ALL SELECT 38 UNION ALL SELECT 39 UNION ALL SELECT 40
      UNION ALL SELECT 41 UNION ALL SELECT 42 UNION ALL SELECT 43 UNION ALL SELECT 44 UNION ALL SELECT 45) n
  ON n.n <= b.seating_capacity;
