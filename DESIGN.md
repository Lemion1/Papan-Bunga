# DESIGN.md: Styro Board Studio

## Identitas & Arah Visual
- **Produk:** Styro Board Studio, aplikasi perangkai huruf sterofoam papan bunga model Jakarta dan generator vektor CNC (`.svg` / `.tap`) untuk HP Android dan komputer produksi workshop.
- **Karakter:** Frosted Glassmorphism ("Emerald Atelier Glass"), modern, berlapis kaca buram dengan garis tepi spekular halus, tetap cepat dioperasikan satu tangan di HP serta tajam saat memeriksa garis potong CNC (area kanvas vektor tetap solid tanpa blur).
- **Dial:** `ENERGY 2 / RHYTHM 2 / MOTION 1`

## Palet Warna (Terverifikasi WCAG AA >= 4.5:1 & Non-Text >= 3:1)
- **Tema Terang (Frosted Botanical Atelier):**
  - Latar halaman: `#EEF3F7` dengan pendar gradien lembut emerald/amber/langit dan grid titik presisi.
  - Permukaan kartu kaca: `rgba(255, 255, 255, 0.76)` (`backdrop-filter: blur(18px) saturate(165%)`) dengan garis tepi spekular putih.
  - Permukaan kontrol sekunder: `rgba(255, 255, 255, 0.88)` dan sub-permukaan `rgba(241, 245, 249, 0.68)`.
  - Teks utama: `#0F172A`
  - Teks sekunder: `#334155`
  - Batas kontrol interaktif: `rgba(100, 116, 139, 0.55)`
  - Aksen utama (Emerald Studio): gradien `#059669` ke `#047857` dengan teks `#FFFFFF` (`>= 4.5:1`), hover `#065F46`.
- **Tema Gelap (Deep Slate Smoked Glass):**
  - Latar halaman: `#070D19` dengan pendar gradien ambient emerald/cyan/amber dan grid titik halus.
  - Permukaan kartu kaca: `rgba(17, 26, 46, 0.72)` (`backdrop-filter: blur(18px) saturate(165%)`) dengan garis tepi `rgba(148, 163, 184, 0.22)`.
  - Permukaan kontrol sekunder: `rgba(21, 31, 50, 0.86)` dan sub-permukaan `rgba(30, 41, 59, 0.58)`.
  - Teks utama: `#F8FAFC`
  - Teks sekunder: `#CBD5E1`
  - Batas kontrol interaktif: `rgba(148, 163, 184, 0.44)`
  - Aksen utama (Emerald Terang): gradien `#34D399` ke `#10B981` dengan teks `#042F2E` (`>= 7:1`), hover `#6EE7B7`.

## Tipografi, Radius, & Gerak
- **Font:** Stack sistem modern bersih (`"Segoe UI"`, `system-ui`, `sans-serif`) agar memuat instan offline di LAN workshop tanpa script eksternal; `Consolas` / monospace khusus angka dimensi (`cm`, `mm`, `°`, `DPI`).
- **Hirarki Radius:** `16px` untuk kartu kaca utama (`.surface-card`), `14px` untuk tray navigasi, `12px` untuk emblem, `10px` untuk tombol & input.
- **Target Sentuh:** Seluruh kontrol interaktif memiliki tinggi sentuh minimal `44px`.
- **Gerak (`MOTION 1`):** Hanya umpan balik hover, focus glow, dan active press ringan; menghormati `prefers-reduced-motion: reduce`.
