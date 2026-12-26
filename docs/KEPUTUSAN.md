# KEPUTUSAN — COSTA BAY (`indonesia-update`)

Catatan keputusan otonom, kompromi teknis, dan fallback yang diambil selama pengerjaan.

1. **Branch & Keamanan:** Semua perubahan dikerjakan di branch `indonesia-update` agar branch `main` (yang auto-deploy ke GitHub Pages) tetap aman tidak berubah.
2. **Aset Asli Dipertahankan:** Semua aset lama di `public/models/{buildings,cars,characters,interior,nature,street}` tetap utuh sebagai cadangan; aset baru `PandhuWibowo/asia-3d-assets` diunduh mentah ke `raw_assets/asia/` (di-gitignore) dan salinan teroptimasi disimpan di `public/models/asia/`.
3. **Optimasi Tanpa Dependency Baru:** Optimasi tekstur GLB (resize max 512px/1024px + kompresi JPEG/PNG) dilakukan menggunakan Python 3.12 + Pillow 13.0 yang sudah terpasang di environment sehingga tidak menambah npm dependency.
4. **Adzan:** Tidak dibuat secara sintetis sesuai instruksi, karena tidak ada file rekaman adzan berlisensi bebas yang terverifikasi di repo aset.
5. **Landmark Besar:** `monas` dan `volcano` hanya menggunakan `_lod2` dan diletakkan di luar batas peta 208 m sebagai latar horizon (tanpa dikecilkan).
6. **Pengecualian Merek Nyata:** `kopi_tuku`, `fore_coffee`, `pondok_indah_mall`, semua aset berawalan `aeon_mall_bsd`, dan interior mal tidak diunduh atau digunakan.
7. **Gedung Pusat Kota:** Folder `foresta_loft_1` dan `foresta_loft_5` tidak tersedia di salinan hasil sparse checkout sehingga Pusat Kota menggunakan `shophouse`, `minimarket`, `fuel_station`, `tower_fins`, dan `tower_ribbon`.
8. **Skala Karakter & LOD:** Karakter berat (`villager_woman`, `balinese_woman`, `javanese_man`, `villager_man`) dimuat secara malas (*lazy load* per distrik) agar muatan awal (`loadCore`) tetap di bawah 12 MB (~9.0 MB).
