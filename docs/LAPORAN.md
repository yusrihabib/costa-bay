# LAPORAN — COSTA BAY Edisi Indonesia (`indonesia-update`)

Laporan akhir pengerjaan otonom 7 tahap di branch `indonesia-update` (`main` tidak disentuh agar situs live tidak berubah).

---

## 1. Perbandingan Performa & Ukuran Build

| Metrik | Baseline (`main` `f2fc001`) | Tahap 3 (sebelum instancing) | Final (`indonesia-update`) | Target |
|---|---:|---:|---:|---|
| Draw call (`Seimbang`) | — *(belum tercatat)* | 248 | **150** | ≤ 200 ✅ |
| Segitiga terlihat (`Seimbang`) | — *(belum tercatat)* | 220.052 | **211.186** | ≤ 350.000 ✅ |
| Draw call (`Ultra`) | — | — | **160** | — |
| Segitiga terlihat (`Ultra`) | — | — | **239.166** | — |
| Muatan awal (`loadCore`) | ~8,2 MB *(seluruh dist)* | 9,08 MB | **9,08 MB** | ≤ 12 MB ✅ |
| Aset Asia teroptimasi (`public/models/asia/`) | 0 MB | 61,13 MB *(dari 129,79 MB)* | **61,13 MB** *(hemat 53%)* | — |
| Total `dist/` | 8,2 MB | 70 MB | **70 MB** | — |
| JS bundle (`dist/assets/`) | 654,28 kB | 733,09 kB | **733,67 kB** *(gzip 197,42 kB)* | — |
| CSS bundle (`dist/assets/`) | 12,56 kB | 13,81 kB | **14,11 kB** *(gzip 3,62 kB)* | — |
| FPS browser headless (SwiftShader) | — | 20 FPS | **21 FPS** | 30–60 FPS di GPU HP fisik |

> Catatan: Optimasi terakhir di `src/world/CityBuilder.js` mengubah jalan, persimpangan, pad blok, selokan, deretan ruko (`shophouse`), tiang listrik (`utility_pole`), dan lampu lalu lintas (`traffic_light`) menjadi `InstancedMesh`, menurunkan draw call mode `Seimbang` sebesar **-40%** (248 → 150).

---

## 2. Status Fitur (Jujur)

### Selesai & Terverifikasi
- **Tahap 1 (Bug, Ban, Pergerakan, Lalu Lintas):** `getGroundHeight(x, z)` terpadu untuk pemain/NPC/roda; hierarki `steerPivot > spinPivot > mesh` & suspensi visual; object pool jejak ban & asap (`VehicleEffects.js`); kolisi normal tembok tanpa pengali `0.35`/`0.72`; rem tangan (`TARIK`); jalur kiri Indonesia & keluar dari sisi kanan; lampu lalu lintas & pemecah deadlock 4 detik; `resetAllInputs()`, kunci transisi fade + `try/catch`, jeda timer misi saat dialog/pause/fade, suara mesin berhenti saat pause, dirty-check DOM.
- **Tahap 2 (Cahaya & Langit):** `tonemapping_fragment` dan `colorspace_fragment` pada shader langit & laut; `PMREMGenerator` (`scene.environmentIntensity`); sinkronisasi horizon = fog & pasir landai masuk laut sekitar `z=110`; snap bayangan per texel; siklus 12 menit (Pagi/Siang/Senja/Malam) dengan halo lampu sprite emissive; preset `Ultra`, `Seimbang` (default HP), dan `Hemat`.
- **Tahap 3 (Aset & Optimasi):** Unduhan `PandhuWibowo/asia-3d-assets` ke `raw_assets/` (gitignored), optimasi tekstur via `scripts/optimize_asia_assets.py` (129,79 MB → 61,13 MB), dokumentasi `docs/ASSETS.md`, pemuatan malas per distrik (`loadCore` **9,08 MB**), alpha cutout (`alphaTest = 0.45`) untuk daun, skala asli 1:1 m, dan seluruh **73 URL manifest** terverifikasi ada di `dist/` (`0` hilang). Merek nyata (`kopi_tuku`, `fore_coffee`, `pondok_indah_mall`, `aeon_mall_bsd`) dan interior mal **tidak digunakan**.
- **Tahap 4 (Dunia Indonesia):** 6 distrik (**Kampung Melati**, **Pantai Palma**, **Pelabuhan Bahari**, **Alun-Alun**, **Pusat Kota**, **Taman Nusantara**), Masjid Al-Ikhlas sebagai zona aman tanpa kendaraan/kejahatan, ruko tiap 4,5 m, tiang listrik tiap 30 m, jembatan penyeberangan, `volcano_lod2` & `monas_lod2` di luar batas peta 208 m, gerobak kuliner & tenda pecel lele Bu Sri (buka 16:00–02:00), marka putih & polisi tidur, umbul-umbul, jemuran, kapal kayu, bajaj prosedural, motor Bebek 125 (pengendara duduk & miring saat belok).
- **Tahap 5 (UI Bahasa Indonesia):** Radar 1:1 HiDPI kiri atas (ketuk membuka **Peta Besar** + rute GPS mengikuti jalan); joystick/setir khusus kiri bawah; hingga 2 tombol aksi kontekstual; mata uang Rupiah `id-ID`; motif batik Kawung halus hanya di loading/menu; tombol ≥ 48 px & teks ≥ 12 px; teruji tanpa tumpang tindih di `667×375` (jarak banner misi ke panel status `8 px`), `844×390`, dan `932×430`; menu **Kredit** memuat atribusi wajib CC BY 4.0 + `LICENSE-Rocketbox.txt`.
- **Tahap 6 (Alur Game, Ekonomi, Save v2):** Auto-save berversi (`costa_bay_id_save_v2`) + menu **Lanjutkan** (teruji muncul setelah `ISTIRAHAT` & muat ulang) dan **Game Baru**; dialog aksi eksplisit (tanpa pencocokan kata) untuk 6 tokoh (Bang Jaka, Maya, Bu Sri, Pak Darto, Rara, Kapten Bahar); konfigurasi ekonomi terpusat (`src/config/Economy.js`); modal **Garasi** (`Skutik 160` Rp3.000.000, `MPV Nusantara` Rp15.000.000); interior **Rumah Kontrakan** teruji (`MASUK`, `ISTIRAHAT`, `GARASI`, `KELUAR`).

### Sebagian
- **Misi (5 Misi Terimplementasi):** Kelima misi (`antar_pecel_lele`, `ojek_penumpang`, `narik_angkot`, `balap_pantai`, `antar_ikan`) sudah ditulis di `src/gameplay/MissionSystem.js`, namun pengujian browser baru memverifikasi pemicuan misi #1 (`ANTAR PECEL LELE`), navigasi GPS, dan timer — belum menyelesaikan seluruh 5 misi dari awal hingga akhir secara manual.
- **Kontrol Audio:** Tersedia tombol mute/unmute di Pause menu (`#btn-mute`), namun belum berupa slider volume terpisah untuk musik/SFX.
- **Adzan:** Sengaja tidak dibuat sintetis sesuai aturan; belum ada rekaman adzan berlisensi bebas yang disertakan.
- **Handlebar Motor `_lod2`:** File `_lod2` motor bebek/skutik tidak menyertakan node `steering` terpisah (hanya `wheel_front`/`wheel_rear`); belokan roda depan tetap berputar melalui `steerPivot`, sementara `_lod1` disiapkan untuk upgrade opsional.

### Belum (Fitur Bonus Opsional)
- Wanted level / kejaran polisi, cuaca hujan, ganti pakaian karakter, manajemen usaha warung, dan sistem koleksi belum dikerjakan karena berada di daftar bonus opsional.

---

## 3. Bug Tersisa & Hal Belum Teruji

1. **HTTP 403 di Browser Sandbox (Lazy `.glb`):** Saat uji main di browser headless sandbox, beberapa permintaan lazy-load `.glb` (`/models/asia/...` dan `/models/interior/...`) mencatat status `403 (Forbidden)` di console meski `curl -I` ke server lokal mengembalikan **`200 OK` (`model/gltf-binary`)** dan semua 73 file ada di `dist/` dengan izin `644`. Aplikasi tetap berjalan tanpa crash/exception JS karena fallback aman di `AssetManager.js`. Perlu dicek ulang langsung di browser normal/GitHub Pages setelah merge.
2. **Perangkat HP Fisik & FPS Nyata:** Pengujian dilakukan di browser headless software renderer (`21 FPS` di SwiftShader). Target 30–60 FPS di HP kelas menengah belum diuji pada perangkat fisik.
3. **Distrik Selain Kampung Melati & Interior Lain:** Screenshot langsung baru terambil untuk Kampung Melati (Siang, Senja, Malam), berkendara motor malam + GPS, Peta Besar, responsive `667×375`, interior **Rumah Kontrakan**, modal **Garasi**, dan layar judul **Lanjutkan**. Interior **Warkop Palma** dan **Pasar Rakyat** serta peninjauan visual dekat Alun-Alun (saat pecel lele aktif), Pantai Palma, Pelabuhan Bahari, Pusat Kota, dan Taman Nusantara belum didokumentasikan lewat screenshot terpisah.

---

## 4. Galeri Screenshot

| Layar Judul (`Lanjutkan` & `Game Baru`) | Kampung Melati — Siang (`12:00`) |
|---|---|
| ![Title Lanjutkan](./screenshots/10_title_lanjutkan.png) | ![Kampung Melati Siang](./screenshots/02_kampung_melati_siang.png) |

| Kampung Melati — Senja (`17:45`) | Kampung Melati — Malam (`21:30`) |
|---|---|
| ![Kampung Melati Senja](./screenshots/03_kampung_melati_senja.png) | ![Kampung Melati Malam](./screenshots/04_kampung_melati_malam.png) |

| Motor Bebek 125 Malam + GPS | Peta Besar + Rute GPS |
|---|---|
| ![Motor Malam GPS](./screenshots/05_motor_malam_gps.png) | ![Peta Besar GPS](./screenshots/06_peta_besar_gps.png) |

| Responsive `667×375` (Misi Aktif) | Interior Rumah Kontrakan |
|---|---|
| ![Responsive 667x375](./screenshots/07_responsive_667x375.png) | ![Interior Rumah Kontrakan](./screenshots/08_interior_rumah_kontrakan.png) |

| Modal Garasi (Rupiah) |
|---|
| ![Modal Garasi](./screenshots/09_garasi_modal.png) |

---

## 5. Cara Menjalankan Game Lokal

```bash
git checkout indonesia-update
npm install
npm run dev      # server pengembangan
npm run build    # build produksi ke dist/
npm run preview  # pratinjau hasil build (http://localhost:4173)
```

---

## 6. Cara Merge ke `main` (Saat Anda Siap)

> **Peringatan:** Push/merge ke `main` akan memicu deployment otomatis GitHub Pages. Lakukan hanya setelah Anda memeriksa build lokal dari branch `indonesia-update`.

```bash
git checkout main
git pull origin main
git merge indonesia-update
npm run build
git push origin main
```

---

## 7. Kredit Aset

- **Asia 3D Assets** by PandhuWibowo, https://github.com/PandhuWibowo/asia-3d-assets, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Models optimized and modified for COSTA BAY.
- Karakter mencakup lisensi **Microsoft Rocketbox Avatar Library (MIT)** — teks lengkap tersimpan di `LICENSE-Rocketbox.txt` dan ditampilkan di menu Kredit dalam game.
