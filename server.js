'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const { db, DATA_DIR, IMAGE_DIR } = require('./db');
const auth = require('./auth');

const PORT = Number(process.env.PORT || 3120);
const HOST = process.env.HOST || '127.0.0.1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const ADMIN_SESSION_DAYS = 7;
const ADMIN_COOKIE = 'dsrental_admin';
// Alamat halaman admin. Tukar kepada laluan rahsia, cth. ADMIN_PATH=/urus-8k2x9
const ADMIN_PATH = ('/' + String(process.env.ADMIN_PATH || '/admin').replace(/^\/+|\/+$/g, '')).replace(/[^\w/-]/g, '');

// ───────────────────────── Setup kali pertama ─────────────────────────
const SETUP_FILE = path.join(DATA_DIR, 'SETUP-CODE.txt');
let setupCode = null;
function refreshSetup() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM admins').get().n;
  if (count > 0) {
    setupCode = null;
    fs.rmSync(SETUP_FILE, { force: true });
    return;
  }
  if (!setupCode) {
    setupCode = (process.env.SETUP_CODE || crypto.randomBytes(4).toString('hex')).trim();
    fs.writeFileSync(SETUP_FILE, setupCode + '\n', { mode: 0o600 });
    console.log('═══════════════════════════════════════════════════');
    console.log(`  KOD SETUP ADMIN: ${setupCode}`);
    console.log(`  Buka ${ADMIN_PATH} dan masukkan kod ini untuk cipta akaun owner.`);
    console.log(`  (Kod juga disimpan di ${SETUP_FILE})`);
    console.log('═══════════════════════════════════════════════════');
  }
}
refreshSetup();

// ───────────────────────── Masa ─────────────────────────
const STATUSES = ['pending', 'confirmed', 'completed', 'no_show', 'cancelled'];

const nowLocalAbs = () => Math.floor(Date.now() / 60000) + config.timezoneOffsetMinutes;
const todayDay = () => Math.floor(nowLocalAbs() / 1440);
const dayToDate = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const fmt = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function dateToDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return dayToDate(t / 86400000) === s ? t / 86400000 : null;
}
function parseTime(s) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(s || ''));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}

// ───────────────────────── Tetapan & motor ─────────────────────────
function settings() {
  const out = { ...config.defaults };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) if (r.key in out) out[r.key] = JSON.parse(r.value);
  return out;
}
const licenceFor = (cc) => (cc <= 250 ? 'B2' : cc <= 500 ? 'B1' : 'B');
const LICENCE = { B2: 1, B1: 2, B: 3 };
const bikeView = (b) => ({ id: b.id, name: b.name, type: b.type, cc: b.cc, price: b.price, image: b.image ? `images/${b.image}` : '', ok: Boolean(b.ok), licence: licenceFor(b.cc) });
const listBikes = () => db.prepare('SELECT * FROM bikes WHERE archived = 0 ORDER BY ok DESC, id').all().map(bikeView);

// ───────────────────────── Kekosongan ─────────────────────────
const BUF = config.bufferMinutes;
const qOverlap = db.prepare(`SELECT 1 FROM bookings WHERE bike_id = ? AND status IN ('pending','confirmed')
  AND start_abs < ? AND end_abs > ? AND id != ?`);
const isFree = (bikeId, s, e, excludeId = 0) => !qOverlap.get(bikeId, e + BUF, s - BUF, excludeId);
const busyFor = (bikeId) => db.prepare(`SELECT start_abs, end_abs FROM bookings WHERE bike_id = ?
  AND status IN ('pending','confirmed') AND end_abs > ? ORDER BY start_abs`)
  .all(bikeId, nowLocalAbs() - BUF).map((r) => [r.start_abs - BUF, r.end_abs + BUF]);

// ───────────────────────── Pengesahan input ─────────────────────────
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function normalisePhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '6' + d;
  else if (d.startsWith('1')) d = '60' + d;
  return /^60\d{8,11}$/.test(d) ? d : null;
}
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const newRef = () => 'DR-' + crypto.randomBytes(4).toString('base64url').replace(/[-_]/g, 'X').slice(0, 6).toUpperCase();

function checkNewPassword(pw, lang = 'en') {
  const s = String(pw || '');
  if (s.length < 8) throw new HttpError(400, lang === 'ms' ? 'Kata laluan mesti sekurang-kurangnya 8 aksara.' : 'Password must be at least 8 characters.');
  if (s.length > 200) throw new HttpError(400, 'Password too long.');
  return s;
}

// ───────────────────────── Tempahan ─────────────────────────
const isBlocked = (day) => Boolean(db.prepare('SELECT 1 FROM blocked_dates WHERE date = ?').get(dayToDate(day)));

function createBooking(input, { admin = false } = {}) {
  const say = (ms, en) => (admin ? ms : en);
  const name = clean(input.name, 80);
  if (name.length < 2) throw new HttpError(400, say('Masukkan nama.', 'Please enter your name.'));
  const phone = normalisePhone(input.phone);
  if (!phone) throw new HttpError(400, say('Nombor telefon tidak sah.', 'Please enter a valid Malaysian phone number.'));
  const day = dateToDay(input.date);
  const startMin = parseTime(input.time);
  if (day == null || startMin == null) throw new HttpError(400, say('Pilih tarikh dan masa.', 'Please choose a date and time.'));
  const days = Number(input.days);
  if (!Number.isInteger(days) || days < 1 || days > 90 || (!admin && !config.days.includes(days))) throw new HttpError(400, say('Bilangan hari tidak sah.', 'Please choose how many days.'));
  const cfg = settings();
  if (!admin && !cfg.times.includes(input.time)) throw new HttpError(400, 'Please choose a pickup time.');
  const s = day * 1440 + startMin;
  const e = s + days * 1440;
  const today = todayDay();
  if (day < today || day > today + (admin ? 365 : config.maxDaysAhead)) throw new HttpError(400, say('Tarikh di luar julat.', 'That date is not available.'));
  if (!admin && s < nowLocalAbs() + config.minLeadMinutes) throw new HttpError(400, 'That pickup time is too soon. Please choose a later one.');
  if (!admin && isBlocked(day)) throw new HttpError(400, 'We are closed on that pickup date. Please choose another.');
  if (!admin && isBlocked(day + days)) throw new HttpError(400, 'We are closed on that return date. Please change the number of days.');
  const licence = String(input.licence || '');
  if (!LICENCE[licence]) throw new HttpError(400, say('Pilih kelas lesen.', 'Please choose your licence class.'));

  db.exec('BEGIN IMMEDIATE');
  try {
    const bike = db.prepare('SELECT * FROM bikes WHERE id = ? AND archived = 0').get(Number(input.bike) || 0);
    if (!bike) throw new HttpError(400, say('Pilih motor.', 'Please choose a bike.'));
    if (!bike.ok && !admin) throw new HttpError(409, 'Sorry, that bike is not available right now.');
    const need = licenceFor(bike.cc);
    if (LICENCE[licence] < LICENCE[need]) throw new HttpError(400, say(`${bike.name} perlukan lesen ${need}.`, `${bike.name} needs a ${need} licence.`));
    if (!isFree(bike.id, s, e)) throw new HttpError(409, say('Motor ini sudah ditempah pada tarikh tersebut.', 'Sorry, that bike was just booked for those dates. Please choose other dates.'));
    const outside = input.outside === true || input.outside === '1';
    const total = bike.price * days + (outside ? cfg.outsideFee : 0);
    const r = db.prepare(`INSERT INTO bookings (ref, bike_id, bike_name, price, days, outside, total, start_abs, end_abs, name, phone, licence, notes, status, source)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(newRef(), bike.id, bike.name, bike.price, days, outside ? 1 : 0, total, s, e,
      name, phone, licence, clean(input.notes, 500), admin ? 'confirmed' : 'pending', admin ? 'admin' : 'online');
    db.exec('COMMIT');
    const { id, adminNote, source, createdAt, ...pub } = bookingView(db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(r.lastInsertRowid)));
    return pub;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function bookingView(r) {
  return {
    id: r.id, ref: r.ref, bike: r.bike_name, price: r.price, days: r.days, outside: Boolean(r.outside), total: r.total,
    date: dayToDate(Math.floor(r.start_abs / 1440)), time: fmt(r.start_abs % 1440), endDate: dayToDate(Math.floor(r.end_abs / 1440)),
    late: r.status === 'confirmed' && r.end_abs < nowLocalAbs(),
    name: r.name, phone: r.phone, licence: r.licence, notes: r.notes, adminNote: r.admin_note,
    status: r.status, source: r.source, createdAt: r.created_at,
  };
}

function bikeInput(body) {
  const name = clean(body.name, 60);
  const cc = Number(body.cc); const price = Number(body.price);
  if (name.length < 2) throw new HttpError(400, 'Masukkan nama motor.');
  if (!config.types.includes(body.type)) throw new HttpError(400, 'Pilih jenis motor.');
  if (!Number.isInteger(cc) || cc < 50 || cc > 3000) throw new HttpError(400, 'cc tidak sah.');
  if (!Number.isInteger(price) || price < 1 || price > 10000) throw new HttpError(400, 'Harga mesti nombor bulat, contohnya 130.');
  return { name, type: body.type, cc, price };
}
function saveImage(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  const buf = m && Buffer.from(m[1], 'base64');
  if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8) throw new HttpError(400, 'Gambar tidak sah.');
  const file = `motor-${crypto.randomBytes(8).toString('hex')}.jpg`;
  fs.writeFileSync(path.join(IMAGE_DIR, file), buf);
  return file;
}

// ───────────────────────── Sesi & had kadar ─────────────────────────
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const clientIp = (req) =>
  (TRUST_PROXY && String(req.headers['x-real-ip'] || '').trim()) || req.socket.remoteAddress || '?';
const isHttps = (req) => TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https';
const cookie = (req, name, value, maxAgeSec) =>
  `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${isHttps(req) ? '; Secure' : ''}`;

function currentAdmin(req) {
  const s = auth.getSession('admin', parseCookies(req)[ADMIN_COOKIE]);
  return s && db.prepare('SELECT id, username, name, role FROM admins WHERE id = ?').get(s.user_id);
}
const buckets = new Map(); // `${name}|${ip}` -> [timestamps]
function rateLimit(name, req, max, windowMs, msg) {
  const key = `${name}|${clientIp(req)}`;
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) throw new HttpError(429, msg);
  hits.push(now);
  buckets.set(key, hits);
}
const clearRate = (name, req) => buckets.delete(`${name}|${clientIp(req)}`);

// ───────────────────────── HTTP ─────────────────────────
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

function send(res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isJson ? JSON.stringify(body) : body);
}

function readJson(req, max = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(new HttpError(413, 'Request too large.')); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new HttpError(400, 'Invalid JSON.')); }
    });
    req.on('error', reject);
  });
}

const PUBLIC_DIR = path.join(__dirname, 'public');
const STATIC = {
  '/': 'index.html', '/index.html': 'index.html',
  [ADMIN_PATH]: 'admin.html',
  '/style.css': 'style.css', '/rental.css': 'rental.css', '/bike-art.js': 'bike-art.js', '/app.js': 'app.js', '/admin.js': 'admin.js',
  '/favicon.png': 'favicon.png', '/logo.png': 'logo.png',
};
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

function serveStatic(res, file, dir = PUBLIC_DIR) {
  fs.readFile(path.join(dir, file), (err, buf) => {
    if (err) return send(res, 404, 'Not found');
    send(res, 200, buf, { 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache' });
  });
}

function publicConfig() {
  const today = todayDay();
  return {
    businessName: config.businessName, ...settings(),
    today: dayToDate(today), nowAbs: nowLocalAbs(), minLead: config.minLeadMinutes, maxDaysAhead: config.maxDaysAhead, days: config.days,
    blockedDates: db.prepare('SELECT date FROM blocked_dates WHERE date >= ?').all(dayToDate(today)).map((r) => r.date),
    bikes: listBikes(),
  };
}

// ───────────────────────── Laluan ─────────────────────────
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const m = req.method;

  if ((m === 'GET' || m === 'HEAD') && STATIC[p]) return serveStatic(res, STATIC[p]);
  if ((m === 'GET' || m === 'HEAD') && /^\/images\/[\w-]+\.(jpe?g|png|webp)$/i.test(p)) return serveStatic(res, path.basename(p), IMAGE_DIR);
  if (m === 'GET' && p === '/health') return send(res, 200, { ok: true });
  if (!p.startsWith('/api/')) throw new HttpError(404, 'Not found');

  // Perlindungan CSRF: semua permintaan yang mengubah data mesti JSON.
  if (m !== 'GET' && !String(req.headers['content-type'] || '').startsWith('application/json')) {
    throw new HttpError(415, 'Expected JSON.');
  }
  const big = p.startsWith('/api/admin/bikes') && currentAdmin(req);
  const body = m === 'GET' ? {} : await readJson(req, big ? 3 * 1024 * 1024 : undefined);

  // ── API awam ──
  if (m === 'GET' && p === '/api/config') return send(res, 200, publicConfig());

  if (m === 'GET' && p === '/api/busy') return send(res, 200, { busy: busyFor(Number(url.searchParams.get('bike')) || 0) });

  if (m === 'POST' && p === '/api/bookings') {
    if (body.company) throw new HttpError(400, 'Invalid request.'); // honeypot untuk bot
    rateLimit('booking', req, 5, 10 * 60000, 'Too many bookings. Please WhatsApp us instead.');
    return send(res, 201, createBooking(body));
  }

  // ── Admin ──
  if (p.startsWith('/api/admin/')) return handleAdmin(req, res, url, p, m, body);

  throw new HttpError(404, 'Not found');
}

function handleAdmin(req, res, url, p, m, body) {
  if (p === '/api/admin/status' && m === 'GET') return send(res, 200, { setupNeeded: Boolean(setupCode) });

  if (p === '/api/admin/setup' && m === 'POST') {
    rateLimit('setup', req, 10, 15 * 60000, 'Terlalu banyak cubaan. Cuba lagi dalam 15 minit.');
    if (!setupCode) throw new HttpError(400, 'Setup sudah selesai. Sila log masuk.');
    const a = Buffer.from(String(body.code || '').trim().toLowerCase());
    const b = Buffer.from(setupCode.toLowerCase());
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(401, 'Kod setup salah.');
    const username = clean(body.username, 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new HttpError(400, 'Username: 3–40 aksara (huruf, nombor, . _ -).');
    const name = clean(body.name, 80) || username;
    const r = db.prepare(`INSERT INTO admins (username, name, password_hash, role) VALUES (?, ?, ?, 'owner')`)
      .run(username, name, auth.hashPassword(checkNewPassword(body.password, 'ms')));
    refreshSetup();
    const token = auth.createSession('admin', Number(r.lastInsertRowid), ADMIN_SESSION_DAYS);
    return send(res, 201, { ok: true }, { 'Set-Cookie': cookie(req, ADMIN_COOKIE, token, ADMIN_SESSION_DAYS * 86400) });
  }

  if (p === '/api/admin/login' && m === 'POST') {
    rateLimit('admin-login', req, 8, 15 * 60000, 'Terlalu banyak cubaan. Cuba lagi dalam 15 minit.');
    const a = db.prepare('SELECT * FROM admins WHERE username = ?').get(clean(body.username, 40));
    if (!auth.verifyPassword(body.password, a?.password_hash)) throw new HttpError(401, 'Username atau kata laluan salah.');
    clearRate('admin-login', req);
    const token = auth.createSession('admin', a.id, ADMIN_SESSION_DAYS);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, ADMIN_COOKIE, token, ADMIN_SESSION_DAYS * 86400) });
  }

  if (p === '/api/admin/logout' && m === 'POST') {
    auth.deleteSession(parseCookies(req)[ADMIN_COOKIE]);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, ADMIN_COOKIE, '', 0) });
  }

  const me = currentAdmin(req);
  if (!me) throw new HttpError(401, 'Sila log masuk.');
  const ownerOnly = () => { if (me.role !== 'owner') throw new HttpError(403, 'Hanya owner boleh buat ini.'); };

  if (p === '/api/admin/me' && m === 'GET') {
    return send(res, 200, { user: me, ...publicConfig(), types: config.types });
  }

  if (p === '/api/admin/password' && m === 'POST') {
    const row = db.prepare('SELECT password_hash FROM admins WHERE id = ?').get(me.id);
    if (!auth.verifyPassword(body.current, row.password_hash)) throw new HttpError(400, 'Kata laluan semasa salah.');
    db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(auth.hashPassword(checkNewPassword(body.password, 'ms')), me.id);
    auth.deleteUserSessions('admin', me.id, parseCookies(req)[ADMIN_COOKIE]);
    return send(res, 200, { ok: true });
  }

  // Staff
  if (p === '/api/admin/staff' && m === 'GET') {
    return send(res, 200, { staff: db.prepare('SELECT id, username, name, role, created_at FROM admins ORDER BY id').all() });
  }
  if (p === '/api/admin/staff' && m === 'POST') {
    ownerOnly();
    const username = clean(body.username, 40).toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new HttpError(400, 'Username: 3–40 aksara (huruf, nombor, . _ -).');
    if (db.prepare('SELECT 1 FROM admins WHERE username = ?').get(username)) throw new HttpError(409, 'Username sudah digunakan.');
    const role = body.role === 'owner' ? 'owner' : 'staff';
    const password = auth.tempPassword();
    db.prepare('INSERT INTO admins (username, name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(username, clean(body.name, 80) || username, auth.hashPassword(password), role);
    return send(res, 201, { username, password });
  }
  const sm = /^\/api\/admin\/staff\/(\d+)(\/reset)?$/.exec(p);
  if (sm) {
    ownerOnly();
    const id = Number(sm[1]);
    const target = db.prepare('SELECT * FROM admins WHERE id = ?').get(id);
    if (!target) throw new HttpError(404, 'Akaun tidak dijumpai.');
    if (id === me.id) throw new HttpError(400, 'Guna "Tukar kata laluan" untuk akaun sendiri.');
    if (sm[2] && m === 'POST') {
      const password = auth.tempPassword();
      db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(auth.hashPassword(password), id);
      auth.deleteUserSessions('admin', id);
      return send(res, 200, { username: target.username, password });
    }
    if (!sm[2] && m === 'DELETE') {
      db.prepare('DELETE FROM admins WHERE id = ?').run(id);
      auth.deleteUserSessions('admin', id);
      return send(res, 200, { ok: true });
    }
  }

  // Tempahan
  if (p === '/api/admin/bookings' && m === 'GET') {
    const from = dateToDay(url.searchParams.get('from')) ?? todayDay();
    const to = dateToDay(url.searchParams.get('to')) ?? from;
    const rows = db.prepare('SELECT * FROM bookings WHERE start_abs < ? AND end_abs > ? ORDER BY start_abs')
      .all((to + 1) * 1440, from * 1440);
    const late = db.prepare(`SELECT * FROM bookings WHERE status = 'confirmed' AND end_abs < ? ORDER BY end_abs`).all(nowLocalAbs());
    return send(res, 200, { bookings: rows.map(bookingView), late: late.map(bookingView) });
  }
  if (p === '/api/admin/pending' && m === 'GET') {
    const rows = db.prepare(`SELECT * FROM bookings WHERE status = 'pending' ORDER BY start_abs`).all();
    return send(res, 200, { bookings: rows.map(bookingView) });
  }
  if (p === '/api/admin/bookings' && m === 'POST') return send(res, 201, createBooking(body, { admin: true }));

  const bm = /^\/api\/admin\/bookings\/(\d+)$/.exec(p);
  if (bm && m === 'PATCH') {
    const id = Number(bm[1]);
    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!row) throw new HttpError(404, 'Tempahan tidak dijumpai.');
    const status = body.status ?? row.status;
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Status tidak sah.');
    const reviving = ['pending', 'confirmed'].includes(status) && !['pending', 'confirmed'].includes(row.status);
    if (reviving && !isFree(row.bike_id, row.start_abs, row.end_abs, id)) throw new HttpError(409, 'Motor ini sudah ada tempahan lain pada tarikh tersebut.');
    const note = body.adminNote !== undefined ? clean(body.adminNote, 500) : row.admin_note;
    db.prepare(`UPDATE bookings SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?`).run(status, note, id);
    return send(res, 200, bookingView(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id)));
  }

  // Motor
  if (p === '/api/admin/bikes' && m === 'POST') {
    const b = bikeInput(body);
    const image = body.photo ? saveImage(body.photo) : '';
    db.prepare('INSERT INTO bikes (name, type, cc, price, image) VALUES (?,?,?,?,?)').run(b.name, b.type, b.cc, b.price, image);
    return send(res, 201, { bikes: listBikes() });
  }
  const km = /^\/api\/admin\/bikes\/(\d+)$/.exec(p);
  if (km) {
    const row = db.prepare('SELECT * FROM bikes WHERE id = ? AND archived = 0').get(Number(km[1]));
    if (!row) throw new HttpError(404, 'Motor tidak dijumpai.');
    if (m === 'PATCH') {
      const b = bikeInput({ ...row, ...body });
      const image = body.photo ? saveImage(body.photo) : row.image;
      const ok = body.ok === undefined ? row.ok : body.ok ? 1 : 0;
      db.prepare('UPDATE bikes SET name=?, type=?, cc=?, price=?, image=?, ok=? WHERE id=?').run(b.name, b.type, b.cc, b.price, image, ok, row.id);
      if (image !== row.image && row.image) fs.rmSync(path.join(IMAGE_DIR, row.image), { force: true });
      return send(res, 200, { bikes: listBikes() });
    }
    if (m === 'DELETE') {
      if (db.prepare(`SELECT 1 FROM bookings WHERE bike_id = ? AND status IN ('pending','confirmed')`).get(row.id)) throw new HttpError(409, 'Motor ini masih ada tempahan aktif. Selesaikan atau batalkan dulu.');
      db.prepare('UPDATE bikes SET archived = 1 WHERE id = ?').run(row.id);
      return send(res, 200, { bikes: listBikes() });
    }
  }

  // Tetapan
  if (p === '/api/admin/settings' && m === 'POST') {
    ownerOnly();
    const whatsapp = normalisePhone(body.whatsapp);
    if (!whatsapp) throw new HttpError(400, 'Nombor WhatsApp tidak sah.');
    const outsideFee = Number(body.outsideFee);
    if (body.outsideFee === '' || !Number.isInteger(outsideFee) || outsideFee < 0 || outsideFee > 10000) throw new HttpError(400, 'Caj luar KL tidak sah.');
    const times = [...new Set(String(body.times || '').split(/[\s,]+/).filter(Boolean))].sort();
    if (!times.length || times.some((t) => parseTime(t) == null)) throw new HttpError(400, 'Masa mesti format 24 jam, contohnya 10:00, 14:00.');
    for (const [k, v] of Object.entries({ whatsapp, outsideFee, times })) db.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)').run(k, JSON.stringify(v));
    return send(res, 200, settings());
  }

  // Hari tutup
  if (p === '/api/admin/blocks' && m === 'GET') {
    return send(res, 200, { blocks: db.prepare('SELECT * FROM blocked_dates WHERE date >= ? ORDER BY date').all(dayToDate(todayDay())) });
  }
  if (p === '/api/admin/blocks' && m === 'POST') {
    if (dateToDay(body.date) == null) throw new HttpError(400, 'Tarikh tidak sah.');
    db.prepare('INSERT OR REPLACE INTO blocked_dates (date, reason) VALUES (?, ?)').run(body.date, clean(body.reason, 120));
    return send(res, 201, { ok: true });
  }
  const blk = /^\/api\/admin\/blocks\/(\d{4}-\d{2}-\d{2})$/.exec(p);
  if (blk && m === 'DELETE') {
    db.prepare('DELETE FROM blocked_dates WHERE date = ?').run(blk[1]);
    return send(res, 200, { ok: true });
  }

  // Pelanggan (dikumpul ikut nombor telefon)
  if (p === '/api/admin/customers' && m === 'GET') {
    const rows = db.prepare(`SELECT phone,
        (SELECT name FROM bookings b2 WHERE b2.phone = b.phone ORDER BY b2.id DESC LIMIT 1) AS name,
        SUM(status = 'completed') AS rentals, COUNT(*) AS total,
        SUM(CASE WHEN status = 'completed' THEN b.total ELSE 0 END) AS spent
      FROM bookings b GROUP BY phone ORDER BY MAX(id) DESC LIMIT 2000`).all();
    return send(res, 200, { customers: rows });
  }

  throw new HttpError(404, 'Not found');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    console.error(err);
    send(res, 500, { error: 'Server error. Please try again or WhatsApp us.' });
  });
});

server.listen(PORT, HOST, () => console.log(`Darkside Rental berjalan di http://${HOST}:${PORT}  ·  admin: ${ADMIN_PATH}`));

// Buang sesi tamat tempoh & had kadar lapuk setiap jam.
setInterval(() => {
  auth.purgeExpired();
  const now = Date.now();
  for (const [k, v] of buckets) if (!v.some((t) => now - t < 60 * 60000)) buckets.delete(k);
}, 3600000).unref();
