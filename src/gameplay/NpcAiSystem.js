import * as THREE from 'three';
import { CharacterAnimator } from '../engine/CharacterAnimator.js';
import { getGroundHeight } from '../world/TerrainHeight.js';
import { formatRp, REPAIR_PRICE } from '../config/Economy.js';

// 6 Named Story Characters across Costa Bay Indonesia
const NAMED_NPCS = [
  {
    id: 'jaka',
    name: 'Bang Jaka',
    role: 'Mekanik Bengkel Melati',
    modelKey: 'farmer',
    fallbackKey: 'char_player',
    x: -63.5, z: 47.5, yaw: 0.4, stationary: true, hasKain: false,
    greeting: 'Selamat pulang merantau! Motor Bebek 125 di depan Rumah Kontrakan siap dipakai. Kalau lecet atau butuh servis, bawa ke bengkelku.',
    options: [
      { label: 'Servis Kendaraan (' + formatRp(REPAIR_PRICE) + ')', action: { type: 'repair_car' } },
      { label: 'Ambil Misi Ojek Penumpang (Rp200.000)', action: { type: 'start_mission', id: 'ojek_penumpang' } },
      { label: 'Cerita tentang Kampung Melati', action: { type: 'info', text: 'Kampung Melati tenang dan ramah. Di sebelah timur ada Masjid Al-Ikhlas — zona aman, kendaraan tidak boleh masuk ke halaman.' } },
    ],
  },
  {
    id: 'maya',
    name: 'Maya',
    role: 'Pemilik Warkop Palma',
    modelKey: 'shopkeeper',
    fallbackKey: 'char_woman',
    x: -4.2, z: 68.5, yaw: -0.3, stationary: true, hasKain: false,
    greeting: 'Mampir dulu di Warkop Palma! Angin Pantai Palma sore ini enak sekali. Kopi tubruk cuma Rp5.000 buat tambah tenaga!',
    options: [
      { label: 'Beli Kopi Tubruk (Rp5.000)', action: { type: 'buy_food', itemId: 'kopi' } },
      { label: 'Beli Es Kelapa Muda (Rp10.000)', action: { type: 'buy_food', itemId: 'es_kelapa' } },
      { label: 'Narik Angkot Keliling Halte (Rp250.000)', action: { type: 'start_mission', id: 'narik_angkot' } },
    ],
  },
  {
    id: 'bu_sri',
    name: 'Bu Sri',
    role: 'Penjual Pecel Lele Alun-Alun',
    modelKey: 'villager_woman',
    fallbackKey: 'char_woman',
    x: -6.2, z: 6.5, yaw: 0.6, stationary: true, hasKain: true,
    greeting: 'Alhamdulillah warung ramai terus. Tapi ada pengembang licik mau menggusur Pasar Rakyat & Alun-Alun! Tolong bantu antar pesanan pecel lele dulu ya, Nak.',
    options: [
      { label: 'Antar Pecel Lele (Rp150.000)', action: { type: 'start_mission', id: 'antar_pecel_lele' } },
      { label: 'Makan Pecel Lele (Rp20.000)', action: { type: 'buy_food', itemId: 'pecel_lele' } },
      { label: 'Cerita soal pengembang licik', action: { type: 'info', text: 'Mereka ingin menutup Pasar Rakyat untuk gedung beton. Pak Darto dan Kapten Bahar lagi siapkan festival warga supaya alun-alun tetap hidup!' } },
    ],
  },
  {
    id: 'pak_darto',
    name: 'Pak Darto',
    role: 'Ketua Pasar Rakyat',
    modelKey: 'villager_man',
    fallbackKey: 'char_suit',
    x: 2.5, z: -6.2, yaw: 0.0, stationary: true, hasKain: true,
    greeting: 'Kita harus buktikan Pasar Rakyat Alun-Alun tetap dicintai warga Costa Bay! Kalau pasokan ikan dari Pelabuhan Bahari masuk tepat waktu, festival rakyat pasti sukses.',
    options: [
      { label: 'Antar Ikan Festival (Rp500.000)', action: { type: 'start_mission', id: 'antar_ikan' } },
      { label: 'Makan Bakso Hangat (Rp18.000)', action: { type: 'buy_food', itemId: 'bakso' } },
      { label: 'Status perjuangan pasar', action: { type: 'info', text: 'Bantu Bu Sri, Maya, Rara, dan Kapten Bahar menyelesaikan misi warga. Makin ramai kota, pengembang tak berani menggusur!' } },
    ],
  },
  {
    id: 'rara',
    name: 'Rara',
    role: 'Fotografer Pantai Palma',
    modelKey: 'civil_servant_woman',
    fallbackKey: 'char_woman',
    x: 11.5, z: 92.2, yaw: Math.PI, stationary: true, hasKain: false,
    greeting: 'Cahaya sore di Pantai Palma luar biasa! Teman-teman pembalap lagi bikin Balap Pesisir persahabatan buat menggalang dana Pasar Rakyat.',
    options: [
      { label: 'Ikut Balap Pantai vs AI (Rp400.000)', action: { type: 'start_mission', id: 'balap_pantai' } },
      { label: 'Info spot foto Nusantara', action: { type: 'info', text: 'Coba mampir ke Taman Nusantara di barat tengah — ada Joglo, Rumah Gadang, Tongkonan, dan Stupa Borobudur.' } },
    ],
  },
  {
    id: 'kapten_bahar',
    name: 'Kapten Bahar',
    role: 'Nakhoda Pelabuhan Bahari',
    modelKey: 'farmer',
    fallbackKey: 'char_suit',
    x: 52.5, z: 68.5, yaw: -0.4, stationary: true, hasKain: false,
    greeting: 'Ombak tenang hari ini! Tangkapan ikan segar sudah siap di dermaga buat festival Pasar Rakyat Pak Darto. Bawa Pikap Bahari di sebelah sana!',
    options: [
      { label: 'Antar Ikan ke Pasar Rakyat (Rp500.000)', action: { type: 'start_mission', id: 'antar_ikan' } },
      { label: 'Info Pelabuhan Bahari', action: { type: 'info', text: 'Kapal kayu nelayan merapat setiap pagi dan sore. Hasil laut Costa Bay jadi penopang utama warung kuliner di Alun-Alun.' } },
    ],
  },
];

const PATROL_LOOPS = [
  [[-73, 74], [-38, 74], [-38, 52], [-73, 52]],
  [[-19, 75], [19, 75], [19, 44], [-19, 44]],
  [[38, 75], [74, 75], [74, 48], [38, 48]],
  [[-18, 18], [18, 18], [18, -18], [-18, -18]],
  [[-73, 18], [-38, 18], [-38, -18], [-73, -18]],
];

/**
 * Indonesian Citizens & Explicit-Action AI Dialogue System.
 * Uses THREE.AnimationMixer with SkeletonUtils.clone for asia-3d-assets characters,
 * enforces cloth/kain walk-only safety, and caps visible animated mixers to <=10 on Seimbang.
 */
export class NpcAiSystem {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.npcs = [];
    this.activeTalkNpc = null;
    this.passengerNpc = null;
    this.maxAnimatedNpcs = 10;
  }

  setQuality(preset) {
    this.maxAnimatedNpcs = preset === 'ultra' ? 18 : preset === 'balanced' ? 10 : 5;
  }

  spawnAll() {
    for (const def of NAMED_NPCS) {
      const npc = this.createNpc(def.modelKey, def.fallbackKey, def.x, def.z, def.yaw, true, def.hasKain);
      Object.assign(npc, def);
      this.npcs.push(npc);
    }

    // 8 Ambient citizens (respectful everyday activities)
    const ambientPool = [
      { key: 'ojol_rider', name: 'Bima', role: 'Pengemudi Ojol', hasKain: false },
      { key: 'shopkeeper', name: 'Sinta', role: 'Warga Costa Bay', hasKain: false },
      { key: 'civil_servant_woman', name: 'Tania', role: 'Pegawai Kota', hasKain: false },
      { key: 'farmer', name: 'Joko', role: 'Warga Kampung', hasKain: false },
      { key: 'villager_man', name: 'Hendra', role: 'Warga Melati', hasKain: true },
      { key: 'villager_woman', name: 'Dewi', role: 'Pedagang Bunga', hasKain: true },
    ];
    for (let i = 0; i < 6; i++) {
      const def = ambientPool[i % ambientPool.length];
      const loop = PATROL_LOOPS[i % PATROL_LOOPS.length];
      const [sx, sz] = loop[i % loop.length];
      const npc = this.createNpc(def.key, 'char_player', sx, sz, 0, false, def.hasKain);
      npc.id = `warga_${i}`;
      npc.name = def.name;
      npc.role = def.role;
      npc.hasKain = def.hasKain;
      npc.stationary = false;
      npc.loop = loop;
      npc.wpIdx = (i + 1) % loop.length;
      // Cloth/kain characters strictly walk <= 2.0 m/s
      npc.walkSpeed = def.hasKain ? 1.55 : 1.75 + (i % 3) * 0.2;
      npc.greeting = 'Sore yang cerah di Costa Bay! Sudah coba mampir ke kuliner Alun-Alun atau Pantai Palma?';
      npc.options = [
        { label: 'Ada info menarik?', action: { type: 'info', text: 'Di sore sampai malam (16:00–02:00), Tenda Pecel Lele Bu Sri buka di Alun-Alun. Ramai banget!' } },
        { label: 'Sampai jumpa!', action: { type: 'close' } },
      ];
      this.npcs.push(npc);
    }
  }

  /**
   * Swap/upgrade an NPC's visual model once its lazy-loaded GLB finishes downloading!
   */
  upgradeLoadedModels() {
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (n.modelKey && n.loadedKey !== n.modelKey && this.assets.has(n.modelKey)) {
        const old = n.group;
        const fresh = this.createNpc(n.modelKey, n.fallbackKey, n.x, n.z, n.yaw, n.isNamed, n.hasKain);
        this.root.remove(old);
        n.group = fresh.group;
        n.animator = fresh.animator;
        n.loadedKey = n.modelKey;
      }
    }
  }

  createNpc(modelKey, fallbackKey, x, z, yaw, isNamed, hasKain = false) {
    const useKey = this.assets.has(modelKey) ? modelKey : (this.assets.has(fallbackKey) ? fallbackKey : 'ojol_rider');
    const isAsia = this.assets.isAsia(useKey);
    const raw = this.assets.cloneSkinned(useKey);
    const group = isAsia
      ? this.assets.fitModel(raw, { isAsia: true })
      : this.assets.fitModel(raw, { targetHeight: 1.76 });
    const anims = this.assets.getAnimations(useKey);
    const animator = new CharacterAnimator(raw, anims, { hasKain });

    const y = getGroundHeight(x, z);
    group.position.set(x, y, z);
    group.rotation.y = yaw;

    if (isNamed) {
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      marker.position.y = 2.15;
      group.add(marker);
      group.userData.marker = marker;
    }

    this.root.add(group);
    return {
      group,
      animator,
      loadedKey: useKey,
      x, z, yaw,
      speed: 0,
      isNamed,
      hasKain,
      seated: false,
    };
  }

  findNearestNpc(x, z, extraList = [], maxDist = 4.2) {
    let best = null, bestD = maxDist;
    const pool = extraList.length ? extraList : this.npcs;
    for (let i = 0; i < pool.length; i++) {
      const n = pool[i];
      if (n.seated) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  mountPassenger(vehicle, modelKey = 'civil_servant_woman') {
    this.unmountPassenger();
    const useKey = this.assets.has(modelKey) ? modelKey : 'ojol_rider';
    const raw = this.assets.cloneSkinned(useKey);
    const group = this.assets.fitModel(raw, { isAsia: true });
    const animator = new CharacterAnimator(raw, this.assets.getAnimations(useKey), { hasKain: false });
    const off = vehicle.spec.pillionOffset || [0, 0.24, -0.6];
    group.position.set(off[0], off[1], off[2]);
    vehicle.chassisPivot.add(group);
    animator.update(0.016, { seated: true });
    this.passengerNpc = { group, animator, parent: vehicle.chassisPivot };
  }

  unmountPassenger() {
    if (!this.passengerNpc) return;
    this.passengerNpc.parent.remove(this.passengerNpc.group);
    this.passengerNpc = null;
  }

  update(dt, elapsed, playerPos, isTalking, vehicleList = []) {
    if (this.passengerNpc) {
      this.passengerNpc.animator.update(dt, { seated: true });
    }

    // Distance-cull active AnimationMixers to honor Seimbang <= 10 limit
    let activeMixers = 0;
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (n.group.userData.marker) {
        n.group.userData.marker.rotation.y = elapsed * 2.2;
        n.group.userData.marker.position.y = 2.15 + Math.sin(elapsed * 3.0) * 0.08;
      }

      const distToPlayer = playerPos ? Math.hypot(playerPos.x - n.x, playerPos.z - n.z) : 0;
      const shouldAnimate = distToPlayer < 55 && activeMixers < this.maxAnimatedNpcs;

      const talkingHere = isTalking && this.activeTalkNpc === n;
      if (n.stationary || talkingHere) {
        if (playerPos && distToPlayer < 8) {
          const targetYaw = Math.atan2(playerPos.x - n.x, playerPos.z - n.z);
          let diff = targetYaw - n.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          n.yaw += diff * Math.min(1, dt * 5);
        }
        n.speed = 0;
        n.group.position.y = getGroundHeight(n.x, n.z);
        n.group.rotation.y = n.yaw;
        if (shouldAnimate || talkingHere) {
          activeMixers++;
          n.animator.update(dt, { speed: 0, talking: talkingHere });
        }
        continue;
      }

      const prevX = n.x, prevZ = n.z;
      const [tx, tz] = n.loop[n.wpIdx];
      const dx = tx - n.x, dz = tz - n.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.2) {
        n.wpIdx = (n.wpIdx + 1) % n.loop.length;
      } else {
        const spd = distToPlayer < 2.2 ? 0 : n.walkSpeed;
        n.speed += (spd - n.speed) * Math.min(1, dt * 6);
        n.x += (dx / dist) * n.speed * dt;
        n.z += (dz / dist) * n.speed * dt;
        let diff = Math.atan2(dx, dz) - n.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        n.yaw += diff * Math.min(1, dt * 6);
      }

      // Avoid clipping vehicles
      for (let vi = 0; vi < vehicleList.length; vi++) {
        const v = vehicleList[vi];
        const vx = n.x - v.x, vz = n.z - v.z;
        const vd = Math.hypot(vx, vz);
        if (vd > 0.01 && vd < 2.6) {
          n.x += (vx / vd) * (2.6 - vd) * 0.8;
          n.z += (vz / vd) * (2.6 - vd) * 0.8;
        }
      }

      const movedDist = Math.hypot(n.x - prevX, n.z - prevZ);
      n.group.position.set(n.x, getGroundHeight(n.x, n.z), n.z);
      n.group.rotation.y = n.yaw;

      if (shouldAnimate) {
        activeMixers++;
        n.animator.update(dt, { speed: n.speed, maxSpeed: n.hasKain ? 2.2 : 4.5, movedDist });
      }
    }
  }
}
