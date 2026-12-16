<div align="center">

# Styro Board Studio

**Perangkai Huruf Sterofoam Papan Bunga Jakarta & Generator Vektor CNC Presisi (`1:1 mm`)**

Susun teks papan bunga, atur lengkungan (*arc*), sambung huruf balok (`A-k-u`) atau *weld script*, optimalkan tata letak hemat bahan (*multi-sheet auto-nesting*), dan kirim langsung dari **HP Android / Browser** ke **Komputer Produksi CNC** siap potong di Inkscape (`90 DPI` / `96 DPI`) maupun `.tap` G-Code.

[![Versi](https://img.shields.io/badge/versi-1.2.4-047857?style=for-the-badge)](apps/client/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-1e293b?style=for-the-badge&logo=typescript&logoColor=white)](tsconfig.base.json)
[![React + Vite](https://img.shields.io/badge/React_19_+_Vite-Glassmorphism-0f172a?style=for-the-badge&logo=react&logoColor=34d399)](apps/client/package.json)
[![Capacitor Android](https://img.shields.io/badge/Android-Capacitor_APK-047857?style=for-the-badge&logo=android&logoColor=white)](docs/ANDROID-BUILD.md)
[![Node + SQLite](https://img.shields.io/badge/Node.js_+_SQLite-Express_API-1e293b?style=for-the-badge&logo=node.js&logoColor=34d399)](apps/server/package.json)

[Fitur Utama](#fitur-utama) · [Galeri Tampilan](#galeri-tampilan) · [Cara Penggunaan](#cara-penggunaan-fitur) · [Arsitektur & API](#arsitektur-monorepo--api) · [Menjalankan & Deploy](#menjalankan-lokal--deploy) · [Build Android APK](#build-apk-android)

<br />

<img src="docs/screenshots/editor-cutting-dark.png" alt="Styro Board Studio - Mode Pola Potong Hemat Bahan & Wireframe" width="100%" />

</div>

---

## Ringkasan Alur Kerja Produksi

**Styro Board Studio** dirancang untuk menghilangkan proses merangkai dan menyambung huruf sterofoam secara manual di komputer produksi:

1. **Rangkai di HP Android / Browser (`/`):** Pilih font workshop, ketik teks per baris, tentukan ukuran per kalimat (`Tinggi x Lebar cm`), atur lengkungan (*arc*) atau sambungan huruf (`Bridge A-k-u` / `Weld Script`), lalu pantau pratinjau *live* dalam tampilan desain maupun pola potong hemat sterofoam.
2. **Kompilasi Vektor Murni (`@styro/vector-engine`):** Teks dikonversi menjadi `<path d="...">` murni tanpa satu pun tag `<text>`, menjaga lubang dalam huruf (*inner counters* `A, B, D, O, P, Q, R, 0, 4, 6, 8, 9`), dan otomatis membagi potongan ke **Lembar 1, 2, dst.** bila melebihi tinggi lembaran sterofoam (`100 x 50 cm` atau custom).
3. **Kirim ke Antrean PC:** Isi nama pemesan dan tanggal acara, lalu klik **Generate & Kirim ke PC**. Server langsung menyimpan file `.svg` siap potong (`90 DPI` dan `96 DPI`).
4. **Potong di Stasiun PC (`/pc-station`):** Operator membuka halaman `/pc-station` di komputer produksi, mengunduh file `.svg` (1-klik sesuai versi Inkscape bengkel), lalu mengekspornya ke `.tap` (atau langsung menghasilkan `.tap` G-Code Beta dari aplikasi).

---

## Galeri Tampilan

### 1. Editor Papan & Mode Pola Potong CNC

| Mode Terang (Pratinjau Desain Papan) | Mode Gelap (Pola Potong Hemat Bahan + Wireframe) |
| :---: | :---: |
| <img src="docs/screenshots/editor-desktop-light.png" alt="Editor Desktop Tema Terang" width="100%" /> | <img src="docs/screenshots/editor-cutting-dark.png" alt="Pola Potong CNC Tema Gelap" width="100%" /> |
| *Tampilan Frosted Glassmorphism terang, pratinjau posisi desain papan, dan slider anti-salah-geser dengan tombol `-/+`.* | *Simulasi potongan 100% identik dengan `.svg` hasil ekspor lengkap dengan batas area sisa sterofoam yang masih utuh.* |

### 2. Stasiun PC Produksi, Pengaturan Terpadu & Tampilan HP

| Stasiun PC (`/pc-station`) | Pengaturan Font, PIN & Server (`/settings`) | Editor Mobile (Android / HP) |
| :---: | :---: | :---: |
| <img src="docs/screenshots/pc-station.png" alt="Stasiun PC Produksi" width="100%" /> | <img src="docs/screenshots/settings-panel.png" alt="Panel Pengaturan" width="100%" /> | <img src="docs/screenshots/editor-mobile.png" alt="Tampilan Mobile Android" width="100%" /> |
| *Daftar antrean siap potong & sudah dipotong, pemilih default `90/96 DPI`, duplikat pesanan, dan pembersih antrean.* | *Kelola koleksi font `.ttf`/`.otf`, PIN keamanan bengkel, alamat server LAN/domain, dan pembaruan APK.* | *Antarmuka mobile-first dengan navigasi 3 tab ringkas, tombol download APK, dan target sentuh >= `44px`.* |

---

## Fitur Utama

### A. Engine Vektor CNC (`@styro/vector-engine`)
- **Pure `<path>` Output (Zero `<text>`):** Seluruh huruf diubah menjadi kontur Bezier `<path d="...">` dengan stroke potong standar `fill="none" stroke="#000000" stroke-width="0.2mm"`.
- **CompoundPath & Inner Counter Aman:** Mempertahankan lubang dalam huruf (`A, B, D, O, P, Q, R, a, b, d, e, g, o, p, 0, 4, 6, 8, 9`) dan memperbaiki font yang memiliki arah *winding* terbalik atau *self-intersecting strokes*.
- **Tiga Mode Sambung Huruf:**
  - **Normal:** Huruf berdiri terpisah sesuai jarak huruf (*letter-spacing*).
  - **Bridge `A-k-u` (Huruf Balok Sambung):** Otomatis menyisipkan balok penghubung di dalam satu kata (tidak menembus spasi) dengan **Tebal Bridge (`1.5 - 12 mm`)**, **Panjang Bridge (`0 - 40 mm` / Otomatis)**, **Penetrasi Overlap (`0.5 - 3 mm`)**, dan **Posisi Vertikal** (`Bawah`, `Tengah`, atau `Slider 0% - 100%`), lalu disatukan bersih menggunakan Boolean Union.
  - **Weld Script:** Menggabungkan huruf sambung bersinggungan dengan *letter-spacing* negatif menjadi satu kontur utuh tanpa garis perpotongan di dalam sambungan.
- **Teks Melengkung (*Arc Text* `-90°` s/d `+90°`):** Mendukung lengkungan ke atas (pelangi `+`) maupun ke bawah (senyum `-`) terintegrasi dengan Auto-Bridge dan Weld Script.
- **Ukuran Per Kalimat (`Tinggi x Lebar cm`):** Atur ukuran satu kalimat secara presisi (misalnya `10 x 150 cm`) maupun proporsional otomatis.
- **Kompensasi Tebal Kawat / Mata Bor (`0.0 - 2.0 mm`):** Menebalkan outline keluar (`outlineOffsetMm`) agar huruf kecil tetap kuat setelah terkena panas kawat atau diameter mata pisau router tanpa merusak lubang huruf.
- **Multi-Sheet 2D Auto-Nesting (Hemat Bahan):** Menggunakan algoritma *MaxRects* dengan rotasi `90°` otomatis, pelurusan kata melengkung saat dipotong, celah pahat (`2 - 30 mm`), dan pemecahan otomatis ke **Lembar 1, Lembar 2, dst.** agar huruf tidak pernah terpotong di tepi bawah.
- **Kalibrasi DPI Inkscape & Auto-Align Origin:**
  - `Legacy 90 DPI` (`1 mm = 3.543307 px`, untuk Inkscape `<= 0.91`)
  - `Modern 96 DPI` (`1 mm = 3.779528 px`, untuk Inkscape `>= 0.92`)
  - `Auto-Align Origin` merapatkan hasil potong ke pojok area kerja dengan margin yang dapat diatur (default `10 mm`).

### B. Kenyamanan Editor HP, Keamanan & Stasiun Produksi
- **Slider Anti-Salah-Geser (`SafeRangeSlider`):** Pada layar sentuh Android, menggeser halaman ke atas/bawah tidak akan mengubah nilai slider secara tidak sengaja; setiap slider juga dilengkapi tombol presisi `-` dan `+`.
- **Auto-Save Draft Ketikan Saja:** Teks yang sedang diketik otomatis tersimpan di memori browser/HP (`styro_draft_texts_v1`), sementara ukuran sterofoam (`100 x 50 cm`), font, dan pengaturan lainnya tetap mulai dari setelan default yang bersih saat aplikasi dibuka ulang.
- **Auto HURUF BESAR / huruf kecil:** Tombol 1-klik untuk mengubah kapitalisasi tiap baris teks.
- **PIN Keamanan Bengkel (`4 - 6` angka):** Melindungi seluruh endpoint font, antrean pesanan, dan file `.svg` saat aplikasi di-hosting di internet publik (mendukung pengaturan lewat UI atau variabel `WORKSHOP_PIN`).
- **Stasiun PC Ringkas (`/pc-station`):** Pengaturan DPI tunggal tersimpan per komputer, tombol **Download Semua Lembar**, **Edit Desain**, **Duplikat Pesanan**, pencarian & filter status, pembersih antrean sudah dipotong (`> 7 Hari`, `> 30 Hari`, atau `Semua`), serta fitur eksperimen **`.tap` G-Code Beta** (disembunyikan secara default agar layar bersih).
- **Distribusi & Update APK Publik:** Tombol **Download APK** tampil otomatis di header web, layar PIN, menu *Pengaturan > Server & Update*, serta pintasan langsung `https://domain-anda.com/apk`.

---

## Cara Penggunaan Fitur

### 1. Menyusun Desain di Editor (`/`)
1. **Mulai dari Kanvas Bersih (`100 x 50 cm`):**
   - Ketik kalimat pada kolom **Isi Teks Baris 1**, lalu pilih huruf besar/kecil cepat dengan **Auto HURUF BESAR** / **Auto huruf kecil** jika diperlukan.
   - Pilih font dari dropdown **Font Workshop** (bawaan mencakup `Franklin Gothic Heavy`, `Libre Franklin Black`, `Sandler`, `Bernard MT Condensed`, dan `Playbill`).
   - Tambah baris baru dengan tombol **+ Tambah Baris**, atur urutan dengan **Naik / Turun**, atau gandakan gaya baris dengan **Duplikat**.
2. **Mengatur Ukuran Per Kalimat:**
   - Isi **Tinggi / Panjang Vertikal (cm)** (misalnya `10 cm`).
   - Centang **Atur Lebar Kalimat** bila ingin menentukan lebar horizontal persis (misalnya `150 cm`), atau matikan centang agar lebar mengikuti proporsi alami font.
3. **Menyambung Huruf & Lengkungan:**
   - Untuk huruf balok standar papan bunga Jakarta, pilih **Bridge A-k-u** lalu atur *Tebal Bridge*, *Panjang Bridge*, dan *Posisi Vertikal*.
   - Untuk huruf sambung seperti *Sandler*, pilih **Weld Script** dan geser **Jarak Huruf / Spacing** ke nilai negatif (misal `-1.5 mm`) hingga ekor huruf menyatu.
   - Bila huruf kecil terasa terlalu tipis setelah dipotong kawat panas, naikkan **Tebalkan Outline / Kompensasi Kawat** sekitar `+0.3` s/d `+0.8 mm`.
4. **Mengecek Garis Potong Sebelum Kirim:**
   - Klik **Pola Potong (Hemat Bahan)** dan aktifkan **Garis Potong (Wireframe)** untuk memeriksa apakah seluruh sambungan huruf sudah menyatu bersih tanpa garis tumpang tindih.
   - Bila jumlah baris melebihi kapasitas 1 lembaran, tab **Lembar 1**, **Lembar 2**, dst. muncul otomatis.
5. **Mengubah Ukuran Papan & Pengaturan Teknis:**
   - Pilih preset `100 x 50 cm`, `200 x 100 cm`, atau ketik ukuran custom di panel **Ukuran Lembaran Sterofoam**.
   - Buka **Ubah Teknis** bila perlu mengganti default DPI ekspor (`90 DPI` / `96 DPI`), `Margin (mm)`, atau opsi *Auto-Nesting*.
6. **Kirim ke Komputer Produksi:**
   - Masukkan **Nama Pemesan / Label Papan** dan **Tanggal Acara**, lalu tekan **Generate & Kirim ke PC**.

---

### 2. Mengunduh & Memproduksi di Stasiun PC (`/pc-station`)
1. Buka `http://ALAMAT-SERVER/pc-station` di browser komputer CNC.
2. Di bar atas kanan, pilih **DPI Inkscape** sesuai versi Inkscape komputer bengkel:
   - **90 DPI (Lama)** untuk Inkscape `<= 0.91` (tersimpan otomatis di browser PC tersebut).
   - **96 DPI (Baru)** untuk Inkscape `>= 0.92`.
3. Pada kartu pesanan pelanggan:
   - Klik **Download .svg** untuk mengunduh file lembar yang sedang dipilih, atau **Download Semua (N Lembar)** jika desain terpecah ke beberapa lembar.
   - Klik **Edit Desain** untuk memperbaiki teks/ukuran pada antrean yang sama, atau **Duplikat** untuk membuat pesanan baru dari desain pelanggan langganan.
   - Klik **Tandai Sudah Dipotong** setelah selesai dikerjakan.
4. Untuk menghemat penyimpanan server, klik **Bersihkan Sudah Dipotong** dan pilih rentang waktu (`> 7 Hari`, `> 30 Hari`, atau `Semua Sudah Dipotong`).
5. *(Opsional)* Centang **Fitur .tap (Beta)** di bar atas untuk menampilkan panel kalibrasi G-Code (Router/Hotwire, `Feed Rate`, `Z Aman`, `Z Potong`, `Header/Footer`) dan tombol **Download .tap** / **Pratinjau .tap**.

---

### 3. Pengaturan Font, Keamanan PIN & Server (`/settings`)
Menu **Pengaturan** menggabungkan tiga sub-tab:
- **Koleksi Font:** Unggah file `.ttf` / `.otf` baru milik bengkel (mendukung pilih banyak file sekaligus) atau hapus font kustom yang tidak terpakai.
- **Keamanan PIN:** Aktifkan, ubah, atau matikan PIN bengkel (`4 - 6` angka). Setelah aktif, siapa pun yang membuka Editor, Antrean PC, atau file `.svg` wajib memasukkan PIN tersebut sekali (tersimpan di perangkat).
- **Server & Update:**
  - Di aplikasi Android, masukkan alamat server (misalnya `http://192.168.1.13:3001` untuk Wi-Fi LAN rumah atau `https://domain-anda.com` untuk hosting online) lalu klik **Simpan & Uji Koneksi**.
  - Klik **Cek Pembaruan** untuk memeriksa dan mengunduh versi `.apk` terbaru langsung dari server.

---

## Arsitektur Monorepo & API

```text
styro-board-studio/
├── packages/
│   └── vector-engine/       # Core CAD: opentype.js + paper.js headless, pathOffset, Arc, Bridge, Weld, MaxRects, SVG & G-Code
├── apps/
│   ├── server/              # Express API + SQLite (better-sqlite3 / fallback node:sqlite) + serving build client & APK
│   │   ├── assets/builtin-fonts/
│   │   ├── data/            # Database SQLite (styro-studio.db)
│   │   └── storage/         # Font upload, cache .svg siap potong, dan file APK publik
│   └── client/              # React 19 + TypeScript + Vite + Tailwind CSS v3 + Capacitor Android
│       └── android/         # Proyek Android Studio & Gradle
├── docs/
│   ├── ANDROID-BUILD.md     # Panduan build APK & konfigurasi LAN
│   └── screenshots/         # Tangkapan layar aplikasi terbaru
├── Dockerfile               # Image produksi Node.js 22 siap deploy
└── package.json             # NPM workspaces + postinstall build untuk hosting PaaS/Hostinger
```

### Daftar Endpoint Backend Utama

| Method & Endpoint | Perlindungan PIN | Fungsi |
| --- | :---: | --- |
| `GET /api/health` | Publik | Cek status server, driver SQLite, jumlah font, antrean job, dan alamat LAN |
| `GET /api/app/version` | Publik | Info versi aplikasi web/Android terbaru (`versionCode`, ukuran APK, catatan rilis) |
| `GET /api/app/apk` dan `GET /apk` | Publik | Unduh langsung file installer Android `.apk` terbaru |
| `GET /api/auth/status`, `POST /api/auth/verify` | Publik | Cek status aktif PIN dan verifikasi PIN bengkel |
| `PUT /api/auth/pin`, `DELETE /api/auth/pin` | Validasi PIN | Aktifkan, ubah, atau matikan PIN bengkel |
| `GET /api/fonts`, `POST /api/fonts`, `DELETE /api/fonts/:id` | Wajib PIN (bila aktif) | Daftar font, upload `.ttf`/`.otf` multi-file, dan hapus font kustom |
| `GET /api/jobs`, `POST /api/jobs`, `PATCH /api/jobs/:id` | Wajib PIN (bila aktif) | Ambil antrean, buat pesanan baru + generate `.svg`, atau perbarui desain |
| `PATCH /api/jobs/:id/status` | Wajib PIN (bila aktif) | Ubah status antara `ready` (*Siap Potong*) dan `cut` (*Sudah Dipotong*) |
| `DELETE /api/jobs/:id`, `DELETE /api/jobs/cut?olderThanDays=N` | Wajib PIN (bila aktif) | Hapus satu pesanan atau bersihkan massal pesanan yang sudah dipotong |
| `GET /api/jobs/:id/svg?dpi=90\|96&sheet=N` | Wajib PIN (bila aktif) | Pratinjau atau unduh file `.svg` presisi per lembar (`90` / `96 DPI`) |
| `GET \| POST /api/jobs/:id/tap?sheet=N` | Wajib PIN (bila aktif) | Ekspor atau pratinjau file G-Code `.tap` Beta per lembar |

---

## Menjalankan Lokal & Deploy

### Prasyarat
- **Node.js `>= 18`** (disarankan **Node.js `20.x` atau `22.x` LTS**).
- npm `>= 10`.

### 1. Mode Development (PC Lokal)
```powershell
npm install
npm run dev
```
- Editor Web: `http://localhost:5173`
- Stasiun PC: `http://localhost:5173/pc-station`
- API Server: `http://localhost:3001/api/health`

### 2. Mode Produksi / Home Hosting LAN (1 Port)
Menjalankan server sekaligus menyajikan hasil build frontend React di port `3001`:
```powershell
# Build seluruh paket lalu jalankan server
npm run host

# Atau langsung nyalakan jika sudah pernah build
npm run host:fast
```
Server akan otomatis menampilkan alamat IP Wi-Fi/Ethernet lokal di terminal untuk dimasukkan ke pengaturan server aplikasi Android.

### 3. Deploy ke Hostinger Node.js Web Apps
Repository ini sudah dikonfigurasi agar langsung berjalan di Hostinger Node.js (`main`, `start`, dan `postinstall` auto-build di `package.json`):
- **Versi Node:** `22.x` (atau `20.x`)
- **Preset Framework:** `Express` (atau `Other`)
- **Build Command:** `Tidak ada` *(otomatis dijalankan lewat `postinstall` saat `npm install`)*
- **Direktori Output:** *(kosongkan)*
- **Entry File:** `apps/server/dist/index.js`

### 4. Deploy Menggunakan Docker
```bash
docker build -t styro-board-studio .
docker run -d -p 8080:8080 \
  -e WORKSHOP_PIN=123456 \
  -v styro_data:/app/apps/server/data \
  -v styro_storage:/app/apps/server/storage \
  --name styro-board-studio styro-board-studio
```

### Variabel Environment (Opsional)

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `PORT` | `3001` | Port HTTP server Express |
| `HOST` | `0.0.0.0` | Alamat bind network (`0.0.0.0` untuk LAN & hosting cloud) |
| `WORKSHOP_PIN` | *(kosong)* | Mengunci PIN bengkel (`4-6` angka) langsung dari level server |
| `SQLITE_PATH` | `apps/server/data/styro-studio.db` | Lokasi file database SQLite |
| `FONTS_DIR` | `apps/server/storage/fonts` | Folder penyimpanan font `.ttf`/`.otf` unggahan |
| `SVGS_DIR` | `apps/server/storage/svgs` | Folder cache file `.svg` hasil kompilasi |
| `APK_FILE_PATH` | `apps/server/storage/apk/styro-board-studio.apk` | Lokasi custom file APK untuk endpoint `/api/app/apk` & `/apk` |

---

## Build APK Android

Sinkronkan hasil build web terbaru ke proyek Capacitor Android, lalu bangun file `.apk`:

```powershell
# Sinkronkan aset frontend + vector-engine ke Android
npm run android:sync

# Build Debug APK lewat Gradle (pastikan JAVA_HOME mengarah ke JDK 17/21 Android Studio)
cd apps/client/android
.\gradlew.bat assembleDebug
```

Hasil file APK berada di `apps/client/android/app/build/outputs/apk/debug/app-debug.apk`. Salin ke `apps/server/storage/apk/styro-board-studio.apk` bila ingin menyajikannya lewat tombol **Download APK** publik dan fitur pembaruan di aplikasi.

Panduan lengkap konfigurasi IP LAN, Firewall Windows, dan Release APK tersedia di [docs/ANDROID-BUILD.md](docs/ANDROID-BUILD.md).

---

## Pengujian & Verifikasi

```powershell
# Jalankan seluruh unit test vector-engine (14 kasus) dan integrasi API server (5 kasus)
npm test

# Verifikasi tipe TypeScript di semua workspace
npm run typecheck

# Build produksi seluruh monorepo
npm run build
```
