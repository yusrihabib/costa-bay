# PLAN — COSTA BAY Indonesia Update (`indonesia-update`)

## Baseline (Before Update)
- Branch: `main` commit `f2fc001`
- Build size `dist/`: `8.2M` (JS `654.28 kB`, CSS `12.56 kB`)
- Live deploy: `main` (auto-deploy GitHub Pages) — **JANGAN disentuh/di-push.**

## Ringkasan 7 Tahap Eksekusi
1. **Tahap 1 — Bug, Ban, Pergerakan, Jalur Kiri & Input:**
   - `src/world/TerrainHeight.js`: `getGroundHeight(x, z, speedBumps)` (jalan `0.015`, trotoar `0.18`, rumput plaza `0.27`, boardwalk `0.19`, pasir melandai masuk air `z≈110`, rumput luar `-0.04`).
   - `src/engine/VehicleEffects.js`: Object pool untuk jejak ban (skidmarks) dan asap (ban, mesin rusak, wajan pecel lele).
   - `src/gameplay/VehicleSystem.js`: Hierarki `steerPivot (Y) > spinPivot (X) > mesh`, radius asli dari Box3, suspensi visual, collision tanpa pengali 0.35/0.72 per frame, lalu lintas **JALUR KIRI**, setir kanan, keluar sisi kanan, belok kurva Bézier, patuh lampu merah, pemecah deadlock 4 detik, rem tangan mobile.
   - `src/main.js`, `HudController.js`, `InteriorManager.js`: jalan `2.2`, jog `4.5`, sprint `7.5 m/s`, animasi terikat jarak tempuh, collision kendaraan/furnitur/tiang, kamera anti-tembus & snap saat masuk/keluar interior, joystick kembali ke posisi awal, `resetAllInputs()`, kunci aksi saat fade + retry interior, timer misi jeda saat dialog/pause/fade, traffic jalan saat dialog, suara mesin mati saat pause, DOM dirty-check.
2. **Tahap 2 — Cahaya, Shader, PMREM & Siklus 12 Menit:**
   - `#include <tonemapping_fragment>` & `#include <colorspace_fragment>` di shader langit & laut + kalibrasi warna.
   - `PMREMGenerator` environment map (`scene.environment` & `scene.environmentIntensity`).
   - Satukan warna horizon & fog; landaikan pasir sampai masuk air (`z≈110`).
   - Snap bayangan per texel di light space.
   - Siklus 12 menit (pagi, siang, senja, malam) + lampu malam emissive & sprite halo (bukan PointLight per lampu).
   - Preset Ultra, Seimbang, Hemat. Auto di HP mulai dari **Seimbang**.
3. **Tahap 3 — Download, Audit & Optimasi Aset (`PandhuWibowo/asia-3d-assets`):**
   - Download GLB pilihan (`_lod1`, `_lod2`, karakter full) ke `raw_assets/asia/`. Lewati `.blend`, `kopi_tuku`, `fore_coffee`, `pondok_indah_mall`, `aeon_mall_bsd*`, dan interior mal.
   - Optimasi tekstur via `scripts/optimize_asia_assets.py` (Pillow, max 512px/1024px, JPEG opaque, compressed PNG alpha) ke `public/models/asia/`.
   - Buat `docs/ASSETS.md`. Muatan awal <= 12 MB, sisanya dimuat per distrik.
   - Leaf `alphaTest = 0.45`, skala meter asli (tanpa `targetHeight` untuk `asia-3d-assets`).
4. **Tahap 4 — Dunia Indonesia (6 Distrik, Kuliner, Masjid, Kendaraan & Warga):**
   - `src/world/ProceduralIndonesia.js`: Rumah Gadang, Tongkonan, perahu nelayan, kapal kayu, bajaj fiksi, gerobak sate/nasgor/martabak/es kelapa, spanduk Pecel Lele Bu Sri, jemuran, umbul-umbul, polisi tidur, selokan, papan info budaya.
   - 6 Distrik: **KAMPUNG MELATI**, **PANTAI PALMA**, **PELABUHAN BAHARI**, **ALUN-ALUN**, **PUSAT KOTA**, **TAMAN NUSANTARA**.
   - Landmark jauh: `volcano_lod2.glb` & `monas_lod2.glb` di luar batas peta.
   - Marka jalan putih (bukan garis ganda kuning), `utility_pole` tiap 30 m, `pedestrian_bridge` di jalur bebas bangunan.
   - Masjid Al-Ikhlas: zona aman (tanpa kejaran, misi kriminal, atau kendaraan masuk). Tanpa adzan sintetis.
   - Kendaraan: motor (`sit` pose + miring saat belok + setang), skutik, angkot, pikap, MPV, bus, becak, bajaj, delman (diam), gerobak bakso.
   - Warga: `AnimationMixer` (`idle, walk, run, talk, sit`), `timeScale` sinkron kecepatan, karakter berkain hanya jalan, maks 10 NPC beranimasi terlihat pada Seimbang.
5. **Tahap 5 — UI Bahasa Indonesia, Radar Kiri Atas, Peta Besar + GPS, Rupiah & Kredit:**
   - Radar persegi `1:1` HiDPI di kiri atas; kiri bawah khusus joystick/setir.
   - 1–2 tombol aksi kontekstual sesuai target terdekat.
   - Peta Besar interaktif + GPS mengikuti graf jalan + ikon Masjid, Kuliner, SPBU, Bengkel, Rumah, Misi.
   - Rupiah format `id-ID` (`Rp25.000`). Motif batik halus hanya di loading & menu.
   - Tombol minimal `48px`, teks minimal `12px`. Uji di `667x375`, `844x390`, `932x430`.
   - Menu Kredit lengkap dengan CC BY 4.0 dan isi `LICENSE-Rocketbox.txt`.
6. **Tahap 6 — Alur Game, Cerita, 5 Misi Tuntas, Ekonomi, Save & Bengkel/Garasi:**
   - `src/config/Economy.js`, `src/gameplay/SaveSystem.js` (v2, try/catch).
   - Menu `Lanjutkan` & `Game Baru`.
   - Dialog aksi eksplisit (tanpa pencocokan kata).
   - 6 Tokoh: Bang Jaka, Maya, Pak Darto, Rara, Bu Sri, Kapten Bahar.
   - 5 Misi tuntas: `antar_pecel_lele`, `ojek_penumpang`, `narik_angkot`, `balap_pantai` (AI rival), `antar_ikan`.
   - HP, kerusakan kendaraan, asap mesin, bengkel/SPBU (`Rp25.000`), garasi (beli motor `Rp3.000.000` & mobil `Rp15.000.000`).
7. **Tahap 7 — Optimasi, Uji Browser Menyeluruh, Screenshot & `docs/LAPORAN.md`:**
   - LOD `_lod1`/`_lod2`, culling animasi NPC jauh, `window.__COSTA_STATS`.
   - Target Seimbang: `<= 200` draw call & `<= 350.000` segitiga terlihat.
   - Screenshot tiap distrik siang & malam di `docs/screenshots/`.
   - `docs/LAPORAN.md` jujur dalam bahasa Indonesia. Push `indonesia-update`.
