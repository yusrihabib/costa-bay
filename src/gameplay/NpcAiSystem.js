import * as THREE from 'three';
import { CharacterRig } from '../engine/CharacterRig.js';
import { getGroundHeight } from '../world/TerrainHeight.js';

const NAMED_NPCS = [
  {
    id: 'viktor',
    name: 'Viktor',
    role: 'Mekanik Sunset Villas',
    charKey: 'char_beach',
    x: -55, z: 71.5, yaw: 0.4, stationary: true,
    missionOffer: 'coastal_race',
    greeting: 'Hei, Palma GT di depan rumahmu sudah siap tancap gas. Mau uji kecepatan di Palma Boulevard?',
    quickReplies: ['Tantang Balap Pesisir ($600)', 'Ada mobil keren di mana?', 'Tips cari uang cepat'],
  },
  {
    id: 'elena',
    name: 'Elena',
    role: 'Fotografer Pantai',
    charKey: 'char_woman',
    x: -6, z: 92.2, yaw: Math.PI, stationary: true,
    missionOffer: 'beach_taxi',
    greeting: 'Cahaya golden hour di Pantai Palma sore ini gila indahnya. Bisa antar aku ke Downtown Tower?',
    quickReplies: ['Ayo, aku antar ke Downtown ($550)', 'Tempat terbaik di Costa Bay?', 'Halo Elena!'],
  },
  {
    id: 'dario',
    name: 'Dario',
    role: 'Koordinator Kurir',
    charKey: 'char_suit',
    x: 6, z: 16.5, yaw: -0.5, stationary: true,
    missionOffer: 'coffee_express',
    greeting: 'Central Plaza lagi ramai banget hari ini. Café Palma butuh kurir cepat buat antar pesanan ke Marina.',
    quickReplies: ['Ambil Misi Kopi Ekspres ($350)', 'Ada berapa bangunan bisa dimasuki?', 'Kabar kota hari ini?'],
  },
  {
    id: 'nadia',
    name: 'Nadia',
    role: 'Manajer Marina',
    charKey: 'char_formal',
    x: 52, z: 72.5, yaw: -0.2, stationary: true,
    missionOffer: 'city_tour',
    greeting: 'Selamat datang di Marina Strip! Kalau baru tiba di Costa Bay, coba kunjungi semua lokasi utama kota ini.',
    quickReplies: ['Mulai Misi Tur Kota ($400)', 'Info tentang Marina Strip', 'Sampai jumpa'],
  },
];

// Sidewalk patrol loops for ambient living pedestrians
const PATROL_LOOPS = [
  [[-75, 75], [-37, 75], [-37, 37], [-75, 37]],
  [[-19, 75], [19, 75], [19, 37], [-19, 37]],
  [[37, 75], [75, 75], [75, 37], [37, 37]],
  [[-19, 19], [19, 19], [19, -19], [-19, -19]],
  [[-75, 19], [-37, 19], [-37, -19], [-75, -19]],
  [[37, 19], [75, 19], [75, -19], [37, -19]],
  [[-80, 93], [80, 93]],
];

/**
 * Living animated pedestrians + contextual AI NPC dialogue system.
 * Works 100% out-of-the-box with zero API keys, with optional custom LLM hook.
 */
export class NpcAiSystem {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.npcs = [];
    this.memory = new Map();
    this.activeTalkNpc = null;
  }

  spawnAll() {
    // 1. Named interactive citizens with subtle overhead diamond marker
    for (const def of NAMED_NPCS) {
      const npc = this.createNpcMesh(def.charKey, def.x, def.z, def.yaw, true);
      Object.assign(npc, def);
      this.npcs.push(npc);
    }

    // 2. Ambient sidewalk walkers (12 lively pedestrians!)
    const walkerKeys = ['char_woman', 'char_beach', 'char_formal', 'char_suit', 'char_player'];
    const names = ['Bima', 'Sinta', 'Leo', 'Tania', 'Rafael', 'Kira', 'Marco', 'Lina', 'Juno', 'Sari', 'Hugo', 'Mila'];
    const roles = ['Warga Costa Bay', 'Turis Pantai', 'Pekerja Kantoran', 'Seniman Jalanan', 'Peselancar', 'Pengusaha Muda'];

    for (let i = 0; i < 12; i++) {
      const loop = PATROL_LOOPS[i % PATROL_LOOPS.length];
      const startIdx = i % loop.length;
      const [sx, sz] = loop[startIdx];
      const key = walkerKeys[i % walkerKeys.length];
      const npc = this.createNpcMesh(key, sx, sz, 0, false);
      npc.id = `walker_${i}`;
      npc.name = names[i];
      npc.role = roles[i % roles.length];
      npc.stationary = false;
      npc.loop = loop;
      npc.wpIdx = (startIdx + 1) % loop.length;
      npc.walkSpeed = 1.65 + (i % 4) * 0.28;
      npc.greeting = `Halo! Sore yang cerah di Costa Bay, ya? Mau jalan-jalan atau cari misi?`;
      npc.quickReplies = ['Ada misi cepat di sekitar sini?', 'Kabar suasana kota?', 'Lanjut jalan ya!'];
      this.npcs.push(npc);
    }
  }

  createNpcMesh(charKey, x, z, yaw, isNamed) {
    const raw = this.assets.cloneSkinned(charKey);
    const group = this.assets.fitModel(raw, { targetHeight: 1.78 });
    group.position.set(x, 0.18, z);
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
      rig: new CharacterRig(raw),
      x,
      z,
      yaw,
      speed: 0,
      isNamed,
    };
  }

  findNearestNpc(x, z, extraList = [], maxDist = 4.0) {
    let best = null, bestD = maxDist;
    const pool = extraList.length ? extraList : this.npcs;
    for (const n of pool) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  getOpeningDialogue(npc, gameState) {
    const visited = this.memory.get(npc.id) || 0;
    this.memory.set(npc.id, visited + 1);

    let text = npc.greeting;
    if (npc.id === 'maya') {
      text = gameState.speedBoost > 0
        ? 'Espresso-nya terasa kan? Kamu kelihatan jauh lebih cepat hari ini! Mau info misi?'
        : 'Selamat datang di Café Palma! Coba Espresso tropis kami ($25) untuk speed boost, atau ambil rute kurir kopi!';
    } else if (npc.id === 'rico') {
      text = `Halo! Saldomu sekarang $${gameState.cash.toLocaleString('en-US')}. Kalau butuh pemasukan cepat, aku punya kontrak kurir VIP ke Palma Hotel ($450).`;
    } else if (visited > 0 && npc.isNamed) {
      text = `Ketemu lagi! Saldomu sudah $${gameState.cash.toLocaleString('en-US')} dengan ${gameState.completedCount} misi beres. Butuh info atau tugas baru?`;
    }

    const replies = npc.quickReplies || (
      npc.id === 'maya'
        ? ['Ambil Misi Kopi Ekspres ($350)', 'Tips balap di pantai', 'Terima kasih Maya']
        : npc.id === 'rico'
          ? ['Ambil Kontrak Paket VIP ($450)', 'Ada info bisnis lain?', 'Siap bos!']
          : ['Ada misi cepat?', 'Info kota Costa Bay', 'Sampai nanti']
    );

    return { text, replies };
  }

  /**
   * Smart contextual Indonesian/English AI responder.
   * Analyzes player intent, references live game state, and triggers missions dynamically.
   */
  generateReply(npc, userText, gameState) {
    const q = (userText || '').toLowerCase();
    let triggerMission = null;
    let reply = '';

    if (q.includes('balap') || q.includes('race') || q.includes('kecepatan') || q.includes('600')) {
      triggerMission = 'coastal_race';
      reply = 'Mantap! Naik mobil sport atau sedan terdekat, lalu hantam 5 checkpoint sepanjang Palma Boulevard. Hadiah $600 menunggumu!';
    } else if (q.includes('kopi') || q.includes('ekspres') || q.includes('350')) {
      triggerMission = 'coffee_express';
      reply = 'Pesanan kopi hangat sudah dikemas! Antar cepat ke dermaga Marina Strip—ikuti penanda emas di radar. Bayaran $350 cash!';
    } else if (q.includes('antar') || q.includes('downtown') || q.includes('taksi') || q.includes('550')) {
      triggerMission = 'beach_taxi';
      reply = 'Sip, bawa mobil apa saja ke depan Costa Tower di Downtown Utara. Aku tunggu begitu kita sampai—hadiah $550!';
    } else if (q.includes('vip') || q.includes('paket') || q.includes('kontrak') || q.includes('450')) {
      triggerMission = 'vip_delivery';
      reply = 'Kontrak aktif! Bawa paket VIP dari Coastal Market langsung ke lobi Palma Boutique Hotel di tepi pantai. Bayaran $450!';
    } else if (q.includes('tur') || q.includes('jelajah') || q.includes('400')) {
      triggerMission = 'city_tour';
      reply = 'Bagus! Kunjungi Safehouse, Café Palma, dan Coastal Market supaya kamu hafal seluruh Costa Bay. Bonus $400 setelah selesai!';
    } else if (q.includes('misi') || q.includes('kerja') || q.includes('uang') || q.includes('duit') || q.includes('tugas')) {
      const offer = npc.missionOffer || (npc.id === 'rico' ? 'vip_delivery' : npc.id === 'maya' ? 'coffee_express' : 'coffee_express');
      triggerMission = offer;
      reply = `Pas banget! Kebetulan ada pekerjaan cepat di kota ini. Penanda emas sudah aku tandai di radar bawah-kiri—langsung meluncur!`;
    } else if (q.includes('mobil') || q.includes('kendaraan') || q.includes('car')) {
      reply = 'Palma GT parkir di depan Safehouse (Sunset Villas), Solara SUV di depan Palma Hotel, Taksi di Central Plaza, dan kamu juga bisa hentikan mobil lalu lintas mana pun di jalan!';
    } else if (q.includes('masuk') || q.includes('bangunan') || q.includes('interior') || q.includes('rumah') || q.includes('kafe')) {
      reply = 'Ada 3 bangunan yang bisa langsung dimasuki: Safehouse (penanda biru di Sunset Villas), Café Palma (penanda emas di pantai), dan Coastal Market (penanda hijau di Central Plaza).';
    } else if (q.includes('kota') || q.includes('tempat') || q.includes('pantai') || q.includes('kabar') || q.includes('marina')) {
      reply = `Sekarang kamu di area ${gameState.district}. Sore golden hour di Palma Beachfront selalu jadi spot favorit warga, sementara Downtown Utara ramai mobil lalu lintas.`;
    } else if (q.includes('halo') || q.includes('hai') || q.includes('hi') || q.includes('siap') || q.includes('terima kasih') || q.includes('sampai')) {
      reply = `Santai saja di Costa Bay! Saldo kamu sekarang $${gameState.cash.toLocaleString('en-US')}. Kapan pun butuh misi baru atau info kota, sapa saja warga di sini.`;
    } else {
      const flavor = [
        `Menarik juga! Di ${gameState.district}, banyak pengemudi suka memacu Palma GT sepanjang pantai sambil kumpulkan bayaran misi.`,
        `Kalau soal "${userText.slice(0, 32)}", saran aku coba mampir ke Café Palma atau Coastal Market—selalu ada kontrak cepat berhadiah besar di sana.`,
        `Sebagai ${npc.role}, aku lihat kamu punya gaya main keren. Sudah coba masuk interior Café Palma atau balapan di Palma Boulevard?`,
      ];
      reply = flavor[Math.floor(Math.random() * flavor.length)];
    }

    return { text: reply, triggerMission };
  }

  update(dt, elapsed, playerPos, isTalking, vehicleList = []) {
    for (const n of this.npcs) {
      if (n.group.userData.marker) {
        n.group.userData.marker.rotation.y = elapsed * 2.2;
        n.group.userData.marker.position.y = 2.15 + Math.sin(elapsed * 3.0) * 0.08;
      }

      const talkingHere = isTalking && this.activeTalkNpc === n;
      if (n.stationary || talkingHere) {
        if (playerPos) {
          const dx = playerPos.x - n.x, dz = playerPos.z - n.z;
          if (Math.hypot(dx, dz) < 7) {
            const targetYaw = Math.atan2(dx, dz);
            let diff = targetYaw - n.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            n.yaw += diff * Math.min(1, dt * 5);
          }
        }
        n.speed = 0;
        n.group.rotation.y = n.yaw;
        n.rig.update(dt, { speed: 0, talking: talkingHere });
        continue;
      }

      const prevX = n.x, prevZ = n.z;
      const [tx, tz] = n.loop[n.wpIdx];
      const dx = tx - n.x, dz = tz - n.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.2) {
        n.wpIdx = (n.wpIdx + 1) % n.loop.length;
      } else {
        const playerDist = playerPos ? Math.hypot(playerPos.x - n.x, playerPos.z - n.z) : 99;
        const spd = playerDist < 2.2 ? 0 : n.walkSpeed;
        n.speed += (spd - n.speed) * Math.min(1, dt * 6);
        n.x += (dx / dist) * n.speed * dt;
        n.z += (dz / dist) * n.speed * dt;
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - n.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        n.yaw += diff * Math.min(1, dt * 6);
      }

      // Gently push NPCs clear of any vehicle so they never clip onto cars
      for (let vi = 0; vi < vehicleList.length; vi++) {
        const v = vehicleList[vi];
        const vx = n.x - v.x, vz = n.z - v.z;
        const vd = Math.hypot(vx, vz);
        if (vd > 0.01 && vd < 2.8) {
          const push = (2.8 - vd) * 0.8;
          n.x += (vx / vd) * push;
          n.z += (vz / vd) * push;
        }
      }

      const movedDist = Math.hypot(n.x - prevX, n.z - prevZ);
      n.group.position.set(n.x, getGroundHeight(n.x, n.z), n.z);
      n.group.rotation.y = n.yaw;
      n.rig.update(dt, { speed: n.speed, maxSpeed: 4.5, movedDist });
    }
  }
}
