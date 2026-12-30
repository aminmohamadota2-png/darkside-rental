# Darkside Rental

Website sewa motor dengan halaman admin. Hanya perlukan Node.js 22.13 ke atas, tiada pakej luar.

- Pelanggan pilih motor, tarikh, bilangan hari dan masa. Tarikh yang sudah ditempah ditutup.
- Admin urus motor, gambar, harga, status servis, tempahan, hari tutup, tetapan dan akaun staff.
- Satu baris motor bersamaan satu unit. Dua unit model sama perlu ditambah dua kali.

## Pasang
```bash
git clone https://github.com/aminmohamadota2-png/darkside-rental.git /opt/darkside-rental
bash /opt/darkside-rental/deploy/install.sh
```
Kemudian halakan Nginx ke `http://127.0.0.1:3120`.

## Akaun admin pertama
```bash
grep ADMIN_PATH /opt/darkside-rental/.env
cat /opt/darkside-rental/data/SETUP-CODE.txt
```

## Kemas kini
```bash
cd /opt/darkside-rental && git pull && bash deploy/install.sh
```

## Data
Database dan gambar ada dalam `data/`, dan tidak dihantar ke GitHub. Database di-backup setiap hari pukul 3 pagi ke `data/backups/`. Gambar dalam `data/images/` perlu disalin berasingan.

Peraturan asas (jarak antara sewa, pilihan hari, tempahan paling awal) ada dalam `config.js`.

## Cuba di komputer sendiri
`npm start`, kemudian buka http://127.0.0.1:3120
