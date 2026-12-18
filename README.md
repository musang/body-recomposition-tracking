# Catatan Kebugaran Mingguan

Aplikasi web sederhana untuk mencatat hasil timbang body composition dari struk gym, protein, kalori, dan latihan, lalu melihat ringkasan mingguan dengan grafik tren dan satu saran tindakan.

- Tanpa login. Semua data tersimpan di browser (localStorage) perangkat ini.
- Tanpa build dan tanpa dependensi: HTML, CSS, dan JavaScript biasa.

## Cara mencoba (penguji / Teaching Assistant)
1. Buka tautan aplikasi.
2. Tekan **Coba dengan data contoh**. Ringkasan, grafik, dan saran langsung terisi.
3. Coba menu **Timbang** (isi `75` di Body Fat untuk melihat cek input), **Harian**, **Latihan**, dan **Data** (unduh dan pulihkan cadangan).
4. Tekan **Hapus data contoh** di pita kuning untuk kembali ke kosong.

## Fitur
- Form hasil timbang sesuai urutan struk: tanggal, weight, BMI, body fat, muscle mass, visceral fat, body age, body score.
- Catatan harian: protein (g), kalori masuk, kalori keluar.
- Rencana mingguan tetap, centang selesai dengan durasi, dan sesi tambahan di luar rencana.
- Ringkasan Senin-Minggu: tren 7 parameter, perubahan dari timbang sebelumnya, protein vs target (1,8 g/kg × berat terakhir), selisih kalori vs target defisit 200-400 kkal/hari, sesi selesai vs rencana, dan satu kalimat saran.
- Cek input (contoh: body fat > 70% atau protein negatif ditolak).
- Ekspor dan pulihkan semua data (file `.json`), dengan pemeriksaan file sebelum dipakai.

Target protein dan defisit kalori adalah titik awal umum, bukan saran medis.

## Menjalankan di komputer sendiri
Buka `index.html` langsung di browser, atau jalankan server lokal:

```bash
python3 -m http.server 8000
```

Lalu buka http://localhost:8000.

## Tes
Logika (validasi, ringkasan, saran, ekspor/pulihkan) punya tes otomatis:

```bash
node tests/logic.test.js
```

## Deploy ke Vercel
1. Push repo ini ke GitHub.
2. Di vercel.com pilih **Add New → Project**, impor repo ini.
3. Biarkan semua pengaturan bawaan (Framework Preset: Other, tanpa build command) lalu **Deploy**.
