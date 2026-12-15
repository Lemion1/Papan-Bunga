# Styro Board Studio

Aplikasi monorepo untuk merangkai teks papan bunga sterofoam model Jakarta dari HP Android dan menghasilkan file vektor `.svg` murni (tanpa tag `<text>`, skala presisi 1:1 dalam milimeter, kompatibel Inkscape 90 DPI dan 96 DPI) beserta antrean potong untuk komputer produksi CNC.

## Struktur Monorepo

- `packages/vector-engine`: Modul TypeScript bersama untuk kalibrasi DPI (90/96 DPI), tipe geometri papan, konversi teks ke path, mode sambung huruf (`Normal`, `Auto-Bridge A-k-u`, `Weld Script`), serta interface ekspor `.svg` dan `.tap`.
- `apps/server`: Backend Node.js + Express + SQLite untuk manajemen koleksi font `.ttf`/`.otf`, penyimpanan file `.svg` siap potong, dan antrean pekerjaan produksi.
- `apps/client`: Antarmuka React + TypeScript + Vite + Tailwind CSS untuk diagnostik sistem, editor mobile-first (Android via Capacitor), dan halaman komputer produksi (`/pc-station`).

## Menjalankan Secara Lokal

1. Instal seluruh dependensi dari root folder:
   ```powershell
   npm install
   ```
2. Jalankan server API (port `3001`) dan client Vite (port `5173`) secara bersamaan:
   ```powershell
   npm run dev
   ```
3. Buka browser di `http://localhost:5173` untuk melihat halaman diagnostik kesiapan sistem, atau akses langsung endpoint `http://localhost:3001/api/health`.

## Pemeriksaan Tipe & Build

```powershell
npm run typecheck
npm run build
```
