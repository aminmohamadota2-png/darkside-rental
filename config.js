'use strict';
// ───────── TETAPAN KEDAI: ubah di sini ─────────
window.RENTAL = {
  businessName: 'Darkside Rental',
  whatsapp: '60106532090', // nombor sama dengan Darkside Bikewash
  outsideKL: 50,           // caj luar KL (RM), contoh
  maxDaysAhead: 60,
  days: [1, 2, 3, 4, 5, 6, 7, 14, 30],
  times: ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], // contoh
  // type: Sport | Naked | Kapcai | Scooter.  ok:false = sedang diservis.
  // Gambar sebenar: tambah image:'images/r25.jpg'
  bikes: [
    { id: '250nk-lite', name: 'CFMoto 250NK Lite', type: 'Naked', cc: 250, price: 130, image: 'images/cfmoto-250nk-lite.jpg', ok: true },
    { id: 'srk-250r', name: 'QJMotor SRK 250R', type: 'Sport', cc: 250, price: 130, image: 'images/qjmotor-srk-250r.jpg', ok: true },
  ],
};
