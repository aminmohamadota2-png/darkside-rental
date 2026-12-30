'use strict';
// Motor, harga, nombor WhatsApp, caj luar KL dan masa ambil diurus di halaman admin.
// Di sini hanya nilai permulaan (dipakai sekali, masa database kosong) dan peraturan asas.
module.exports = {
  businessName: 'Darkside Rental',
  timezoneOffsetMinutes: 480, // Malaysia
  maxDaysAhead: 60,
  minLeadMinutes: 120,   // tempah sekurang-kurangnya 2 jam awal
  bufferMinutes: 60,     // rehat antara motor dipulangkan dan sewa seterusnya
  days: [1, 2, 3, 4, 5, 6, 7, 14, 30],
  types: ['Sport', 'Naked', 'Kapcai', 'Scooter', 'Touring', 'Adventure'],
  defaults: {
    whatsapp: '60106532090',
    outsideFee: 50,
    times: ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00'],
  },
  seedBikes: [
    { name: 'CFMoto 250NK Lite', type: 'Naked', cc: 250, price: 130, image: 'cfmoto-250nk-lite.jpg' },
    { name: 'QJMotor SRK 250R', type: 'Sport', cc: 250, price: 130, image: 'qjmotor-srk-250r.jpg' },
  ],
};
