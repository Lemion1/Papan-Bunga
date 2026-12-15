# DESIGN.md: Styro Board Studio

## Identitas & Arah Visual
- **Produk:** Styro Board Studio, aplikasi perangkai huruf sterofoam papan bunga model Jakarta dan generator vektor CNC (`.svg` / `.tap`) untuk HP Android dan komputer produksi workshop.
- **Karakter:** Gaya modern studio kriya presisi, bersih, ringan, cepat dioperasikan satu tangan di layar HP, sekaligus tajam saat memeriksa garis potong CNC.
- **Dial:** `ENERGY 2 / RHYTHM 2 / MOTION 1`

## Palet Warna (Terverifikasi WCAG AA >= 4.5:1 & Non-Text >= 3:1)
- **Tema Terang (Default):**
  - Latar halaman: `#F8FAFC`
  - Permukaan kartu & panel: `#FFFFFF`
  - Permukaan kontrol sekunder: `#F1F5F9`
  - Teks utama: `#0F172A` (kontras `17.85:1` di atas `#FFFFFF`)
  - Teks sekunder: `#475569` (kontras `7.58:1` di atas `#FFFFFF`)
  - Batas kontrol interaktif: `#64748B` (kontras `4.76:1` di atas `#FFFFFF`)
  - Aksen utama (Emerald Studio): `#047857` dengan teks `#FFFFFF` (kontras `5.48:1`), hover `#065F46` (`7.68:1`)
- **Tema Gelap:**
  - Latar halaman: `#0B1120`
  - Permukaan kartu & panel: `#151F32`
  - Permukaan kontrol sekunder: `#1E293B`
  - Teks utama: `#F8FAFC` (kontras `15.76:1` di atas `#151F32`)
  - Teks sekunder: `#CBD5E1` (kontras `11.10:1` di atas `#151F32`)
  - Batas kontrol interaktif: `#94A3B8` (kontras `6.43:1` di atas `#151F32`)
  - Aksen utama (Emerald Terang): `#34D399` dengan teks `#042F2E` (kontras `7.53:1`), hover `#6EE7B7` (`9.49:1`)

## Tipografi, Radius, & Gerak
- **Font:** Stack sistem modern bersih (`"Segoe UI"`, `system-ui`, `sans-serif`) agar memuat instan offline di LAN workshop tanpa script eksternal; `Consolas` khusus angka dimensi (`cm`, `mm`, `°`, `DPI`).
- **Hirarki Radius:** `12px` (`rounded-xl`) untuk kanvas & panel utama, `8px` (`rounded-lg`) untuk tombol & input, `6px` (`rounded-md`) untuk kontrol segmen kecil.
- **Target Sentuh:** Seluruh kontrol interaktif memiliki tinggi sentuh minimal `44px`.
- **Gerak (`MOTION 1`):** Hanya umpan balik hover, active press, dan transisi warna ringan; menghormati `prefers-reduced-motion: reduce`.
