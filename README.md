# Styro Board Studio

Aplikasi monorepo untuk merangkai huruf sterofoam papan bunga model Jakarta langsung dari HP Android (Capacitor) dan menghasilkan file vektor `.svg` murni (tanpa tag `<text>`, skala presisi 1:1 dalam milimeter, kompatibel Inkscape 90 DPI dan 96 DPI) beserta generator awal `.tap` (G-Code Beta) untuk komputer produksi CNC.

## Struktur Monorepo

- `packages/vector-engine`: Modul TypeScript bersama (`opentype.js` + `paper.js` headless) untuk konversi teks ke pure `<path>`, penjagaan lubang `CompoundPath`, Arc Text (`-90°` s/d `+90°`), tiga mode sambung (`Normal`, `Auto-Bridge A-k-u`, `Weld Script`), `SVGExporter` 90/96 DPI + `Auto-Align Origin`, dan `BasicTapGCodeExporter`.
- `apps/server`: Backend Node.js + Express + SQLite (mode WAL) untuk seeding 4 font bawaan SIL OFL, upload/hapus font `.ttf`/`.otf`, CRUD antrean pekerjaan, penyimpanan `.svg` 90/96 DPI siap potong, thumbnail preview, dan endpoint `.tap`.
- `apps/client`: Aplikasi React + TypeScript + Vite + Tailwind CSS + Capacitor Android yang mencakup:
  - `/` (**Editor Papan**): Editor mobile-first, 4 template papan bunga Jakarta, kontrol per baris, dan pratinjau vektor live dengan **Mode Garis Potong (Wireframe)**.
  - `/pc-station` (**Stasiun PC**): Dashboard antrean komputer produksi CNC dengan thumbnail vektor, tombol unduh 1-klik `.svg` (90/96 DPI) & `.tap` (Beta), panel kalibrasi G-Code, dan status potong.
  - `/fonts` (**Koleksi Font**): Unggah font `.ttf`/`.otf` milik workshop dan kelola daftar font.
  - `/health` (**Server & Diagnostik**): Pengaturan URL server (IP LAN lokal maupun domain HTTPS), deteksi IP LAN otomatis, dan status kesehatan SQLite.
- `docs/ANDROID-BUILD.md`: Panduan lengkap sinkronisasi Capacitor dan build file `.apk`.

## Menjalankan Secara Lokal (PC & LAN Workshop)

```powershell
# 1. Instal dependensi seluruh workspace
npm install

# 2. Jalankan server API (port 3001) + client web (port 5173)
npm run dev
```

- Editor & Web App: `http://localhost:5173`
- Dashboard PC Produksi: `http://localhost:5173/pc-station`
- Status & Alamat LAN Server: `http://localhost:3001/api/health`

## Pemeriksaan Kualitas, Unit Test, & Build Android

```powershell
# Jalankan seluruh unit test vector-engine dan integrasi server
npm test

# Periksa tipe TypeScript dan build produksi semua paket
npm run typecheck
npm run build

# Sinkronkan hasil build ke proyek Capacitor Android
npm run android:sync

# Buka proyek Android di Android Studio untuk build APK
npm run android:open
```

Lihat [docs/ANDROID-BUILD.md](docs/ANDROID-BUILD.md) untuk rincian build Debug/Release `.apk` dan pengaturan Firewall LAN Windows.
