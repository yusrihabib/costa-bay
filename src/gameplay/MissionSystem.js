import * as THREE from 'three';

export const MISSIONS = {
  coffee_express: {
    id: 'coffee_express',
    title: 'KOPI EKSPRES',
    reward: 350,
    timeLimit: 75,
    steps: [
      { label: 'Ambil pesanan di depan Café Palma', x: -8, z: 72, radius: 5.0 },
      { label: 'Antar cepat ke Marina Strip Depot', x: 74, z: 58, radius: 5.5 },
    ],
  },
  coastal_race: {
    id: 'coastal_race',
    title: 'BALAP PESISIR',
    reward: 600,
    timeLimit: 90,
    steps: [
      { label: 'Checkpoint 1/5 · Palma Boulevard Barat', x: -28, z: 84, radius: 6.5 },
      { label: 'Checkpoint 2/5 · Palma Beachfront', x: 28, z: 84, radius: 6.5 },
      { label: 'Checkpoint 3/5 · Tikungan Marina Timur', x: 84, z: 84, radius: 6.5 },
      { label: 'Checkpoint 4/5 · Marina Avenue Utara', x: 84, z: 0, radius: 6.5 },
      { label: 'Finish 5/5 · Central Plaza Timur', x: 28, z: 28, radius: 7.0 },
    ],
  },
  vip_delivery: {
    id: 'vip_delivery',
    title: 'PAKET VIP',
    reward: 450,
    timeLimit: 80,
    steps: [
      { label: 'Ambil paket di Coastal Market Plaza', x: 0, z: 2, radius: 5.5 },
      { label: 'Antar ke Palma Boutique Hotel', x: 9, z: 72, radius: 5.5 },
    ],
  },
  beach_taxi: {
    id: 'beach_taxi',
    title: 'TAKSI PANTAI',
    reward: 550,
    timeLimit: 85,
    steps: [
      { label: 'Jemput Elena di Palma Boardwalk', x: -6, z: 87, radius: 6.0 },
      { label: 'Antar ke Costa Tower Downtown', x: -8, z: -42, radius: 6.5 },
    ],
  },
  city_tour: {
    id: 'city_tour',
    title: 'TUR COSTA BAY',
    reward: 400,
    timeLimit: 0,
    steps: [
      { label: 'Kunjungi area Safehouse Sunset Villas', x: -62, z: 72, radius: 6.0 },
      { label: 'Kunjungi Café Palma di tepi pantai', x: -8, z: 72, radius: 6.0 },
      { label: 'Kunjungi Coastal Market di Central Plaza', x: 0, z: 2, radius: 6.0 },
    ],
  },
};

const MISSION_ORDER = ['coastal_race', 'coffee_express', 'vip_delivery', 'beach_taxi', 'city_tour'];

/**
 * GTA-style mission manager with 3D vertical light beacons, distance tracking,
 * timer, cash rewards, and automatic next-mission availability.
 */
export class MissionSystem {
  constructor(scene, sound) {
    this.scene = scene;
    this.sound = sound;
    this.active = null;
    this.stepIdx = 0;
    this.timeLeft = 0;
    this.completedCount = 0;
    this.orderIdx = 0;
    this.onNotify = null;
    this.onCashEarned = null;

    this.beacon = this.createBeacon();
    this.beacon.visible = false;
    this.scene.add(this.beacon);
  }

  createBeacon() {
    const g = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(2.4, 0.16, 12, 32);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    ring.position.y = 0.28;
    g.add(ring);

    const beamGeo = new THREE.CylinderGeometry(1.9, 2.3, 18, 20, 1, true);
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = 9.0;
    g.add(beam);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.7, 1.4, 4),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    arrow.rotation.x = Math.PI;
    arrow.position.y = 5.2;
    g.add(arrow);
    g.userData.arrow = arrow;
    return g;
  }

  startMission(id) {
    const def = MISSIONS[id];
    if (!def) return;
    this.active = def;
    this.stepIdx = 0;
    this.timeLeft = def.timeLimit || 0;
    this.syncBeacon();
    if (this.onNotify) this.onNotify(`MISI DIMULAI · ${def.title}`, def.steps[0].label);
  }

  startNextSuggested() {
    const id = MISSION_ORDER[this.orderIdx % MISSION_ORDER.length];
    this.orderIdx++;
    this.startMission(id);
  }

  get currentStep() {
    if (!this.active) return null;
    return this.active.steps[this.stepIdx] || null;
  }

  syncBeacon() {
    const step = this.currentStep;
    if (!step) {
      this.beacon.visible = false;
      return;
    }
    this.beacon.visible = true;
    this.beacon.position.set(step.x, 0.05, step.z);
  }

  setOutdoorVisible(isOutdoor) {
    this.beacon.visible = isOutdoor && Boolean(this.currentStep);
  }

  update(dt, elapsed, playerPos, isOutdoor) {
    if (!this.active || !this.currentStep) return;

    if (this.active.timeLimit > 0) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        const failedTitle = this.active.title;
        this.active = null;
        this.beacon.visible = false;
        if (this.onNotify) this.onNotify('WAKTU HABIS', `Misi ${failedTitle} gagal — bicara ke warga untuk ulang.`);
        return;
      }
    }

    this.beacon.visible = isOutdoor;
    if (!isOutdoor) return;

    // Animate beacon
    this.beacon.rotation.y = elapsed * 1.4;
    const arrow = this.beacon.userData.arrow;
    if (arrow) arrow.position.y = 5.2 + Math.sin(elapsed * 4.5) * 0.55;

    const step = this.currentStep;
    const dist = Math.hypot(playerPos.x - step.x, playerPos.z - step.z);
    if (dist <= step.radius) {
      this.stepIdx++;
      if (this.stepIdx >= this.active.steps.length) {
        const reward = this.active.reward;
        const title = this.active.title;
        this.completedCount++;
        this.active = null;
        this.beacon.visible = false;
        if (this.sound) this.sound.playMissionComplete();
        if (this.onCashEarned) this.onCashEarned(reward);
        if (this.onNotify) this.onNotify(`MISI SELESAI · +$${reward}`, `${title} berhasil dituntaskan!`);
      } else {
        if (this.sound) this.sound.playCash();
        this.syncBeacon();
        if (this.onNotify) this.onNotify(this.active.title, this.currentStep.label);
      }
    }
  }
}
