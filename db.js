'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const IMAGE_DIR = path.join(DATA_DIR, 'images');
fs.mkdirSync(IMAGE_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'rental.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS bikes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, type TEXT NOT NULL, cc INTEGER NOT NULL, price INTEGER NOT NULL,
    image TEXT NOT NULL DEFAULT '',
    ok INTEGER NOT NULL DEFAULT 1,        -- 0 = sedang diservis
    archived INTEGER NOT NULL DEFAULT 0   -- 1 = dibuang dari senarai
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref TEXT NOT NULL UNIQUE,
    bike_id INTEGER NOT NULL, bike_name TEXT NOT NULL, price INTEGER NOT NULL,
    days INTEGER NOT NULL, outside INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL,
    start_abs INTEGER NOT NULL, end_abs INTEGER NOT NULL,   -- minit sejak 1970, waktu Malaysia
    name TEXT NOT NULL, phone TEXT NOT NULL, licence TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '', admin_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',  -- pending | confirmed | completed | no_show | cancelled
    source TEXT NOT NULL DEFAULT 'online',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_bk_time ON bookings(bike_id, start_abs, end_abs);
  CREATE TABLE IF NOT EXISTS blocked_dates (date TEXT PRIMARY KEY, reason TEXT NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'staff',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL
  );
`);

if (!db.prepare(`SELECT 1 FROM settings WHERE key = 'seeded'`).get()) {
  for (const b of config.seedBikes) {
    fs.copyFileSync(path.join(__dirname, 'seed', b.image), path.join(IMAGE_DIR, b.image));
    db.prepare('INSERT INTO bikes (name, type, cc, price, image) VALUES (?,?,?,?,?)').run(b.name, b.type, b.cc, b.price, b.image);
  }
  db.prepare(`INSERT INTO settings VALUES ('seeded', '1')`).run();
}
module.exports = { db, DATA_DIR, IMAGE_DIR };
