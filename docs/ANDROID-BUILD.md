# Panduan Build APK Android (Capacitor)

Panduan ini menjelaskan cara membangun file `.apk` **Styro Board Studio** untuk HP Android workshop dan menghubungkannya ke komputer produksi PC (baik melalui jaringan Wi-Fi LAN lokal maupun domain HTTPS publik).

## 1. Prasyarat di Komputer Build

1. **Node.js** terpasang (minimal v20+).
2. **JDK 17 atau JDK 21** (sudah tersedia otomatis bila memasang Android Studio).
3. **Android Studio** beserta Android SDK (API 34 / 35) dan Android SDK Build-Tools.

## 2. Opsi URL Server Default (Opsional)

Aplikasi Android **sudah memiliki menu pengaturan URL server langsung di dalam aplikasi** (tab **Server & Diagnostik**), sehingga Anda tidak perlu build ulang `.apk` apabila IP Wi-Fi PC berubah.

Namun bila ingin menanam alamat server default sebelum build `.apk`:
1. Salin `apps/client/.env.example` menjadi `apps/client/.env.local`.
2. Isi variabel `VITE_API_BASE_URL`, misalnya:
   ```env
   VITE_API_BASE_URL=http://192.168.1.13:3001
   ```
   atau untuk server domain produksi:
   ```env
   VITE_API_BASE_URL=https://studio.workshop-anda.com
   ```

## 3. Sinkronisasi Web Build ke Proyek Android

Setiap kali ada perubahan kode frontend di `apps/client` atau `packages/vector-engine`, jalankan dari root folder proyek:

```powershell
npm run android:sync
```

Perintah ini akan mengompilasi `@styro/vector-engine`, membangun `apps/client/dist`, lalu menyalin aset web ke `apps/client/android/app/src/main/assets/public`.

## 4. Cara Build File `.apk`

### Cara A: Via Android Studio (Disarankan untuk Pemula)

1. Buka proyek Android dari root folder:
   ```powershell
   npm run android:open
   ```
2. Tunggu Gradle Sync di Android Studio selesai.
3. Untuk instalasi cepat di HP workshop: klik menu **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
4. Setelah selesai, klik **locate** pada notifikasi untuk menemukan file `app-debug.apk`.
5. Salin `app-debug.apk` ke HP Android lalu pasang (aktifkan izin *Install from unknown sources* bila diminta).

### Cara B: Via Terminal (Gradle CLI)

Pastikan `JAVA_HOME` dan `ANDROID_HOME` sudah mengarah ke JDK dan Android SDK, lalu jalankan:

```powershell
cd apps/client/android
.\gradlew.bat assembleDebug
```

File `.apk` hasil build tersimpan di:
`apps/client/android/app/build/outputs/apk/debug/app-debug.apk`

### Build Release `.apk` (Siap Distribusi Internal / Play Store)

1. Di Android Studio, pilih **Build > Generate Signed Bundle / APK... > APK**.
2. Buat atau pilih file `.keystore` milik bengkel Anda (file `*.keystore` sudah otomatis diabaikan oleh `.gitignore`).
3. Pilih varian **release** untuk menghasilkan `app-release.apk`.

## 5. Koneksi HP Android ke PC Produksi di Jaringan LAN Workshop

1. Jalankan server di PC produksi:
   ```powershell
   npm run dev
   ```
   Perhatikan log terminal saat server aktif. Server otomatis menampilkan alamat LAN PC, contoh:
   `[styro-server] Akses LAN HP/PC: http://192.168.1.13:3001`
2. Pastikan **Windows Firewall** di PC produksi mengizinkan koneksi masuk (Inbound Rule) untuk TCP port `3001` pada profil jaringan *Private*.
3. Pastikan HP Android dan PC produksi terhubung ke **jaringan Wi-Fi / router lokal yang sama**.
4. Buka aplikasi **Styro Board Studio** di HP Android, masuk ke tab **Server & Diagnostik**, masukkan alamat `http://192.168.1.13:3001`, lalu tekan **Simpan & Uji Koneksi**.
5. Jika status berubah menjadi **TERHUBUNG**, koleksi font workshop otomatis dimuat dan desain dari HP bisa langsung dikirim ke halaman `/pc-station` di komputer produksi.
