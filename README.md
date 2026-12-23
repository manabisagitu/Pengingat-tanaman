# 🌱 Pengingat Tanaman

Aplikasi Android: pilih tanaman, foto, lalu dapatkan pengingat siram, semprot, pupuk, dan pangkas.

## Unduh APK

1. Buka tab **Actions** → **Build APK** → pilih run terbaru yang centang hijau.
2. Unduh artifact **pengingat-tanaman-apk** (perlu login GitHub), ekstrak zip-nya.
3. Buka `app-debug.apk` di HP dan izinkan "instal dari sumber tidak dikenal". Minimal Android 8.

## Pembaruan tanpa kehilangan data

Secara bawaan tiap build memakai kunci tanda tangan baru, sehingga APK lama harus dihapus dulu
(data ikut hilang). Agar bisa ditimpa, buat kunci sekali:

    keytool -genkeypair -keystore debug.keystore -storepass android -keypass android \
      -alias androiddebugkey -keyalg RSA -validity 10000 -dname "CN=Android Debug"
    base64 -w0 debug.keystore

Simpan hasilnya sebagai secret `DEBUG_KEYSTORE_BASE64` (Settings → Secrets and variables → Actions).

## Pengembangan

    npm ci && npm run build

Tampilan ada di `www/`, logika di `src/app.js`. Folder `android/` dibuat otomatis saat build.
