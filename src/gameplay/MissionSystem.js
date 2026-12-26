import * as THREE from 'three';
import { MISSION_REWARDS, formatRp } from '../config/Economy.js';
import { getGroundHeight } from '../world/TerrainHeight.js';

export const MISSIONS = {
  antar_pecel_lele: {
    id: 'antar_pecel_lele',
    title: 'ANTAR PECEL LELE',
    reward: MISSION_REWARDS.antar_pecel_lele,
    timeLimit: 85,
    storyFlag: 'pecel',
    steps: [
      { label: 'Ambil pesanan di Tenda Bu Sri (Alun-Alun)', x: -7.5, z: 6.5, radius: 5.5 },
      { label: 'Antar hangat ke Rumah Kampung Melati', x: -62, z: 72, radius: 6.5 },
      { label: 'Antar pesanan terakhir ke Mart Nusantara', x: 2, z: -44, radius: 6.5 },
    ],
  },
  ojek_penumpang: {
    id: 'ojek_penumpang',
    title: 'OJEK PENUMPANG',
    reward: MISSION_REWARDS.ojek_penumpang,
    timeLimit: 90,
    requiresBike: true,
    storyFlag: 'ojek',
    steps: [
      { label: 'Jemput penumpang di Pos Ronda (naik motor)', x: -41, z: 74, radius: 6.0, onReach: 'mount_passenger' },
      { label: 'Antar penumpang dengan aman ke Pusat Kota', x: 2, z: -42, radius: 6.5, onReach: 'unmount_passenger' },
    ],
  },
  narik_angkot: {
    id: 'narik_angkot',
    title: 'NARIK ANGKOT',
    reward: MISSION_REWARDS.narik_angkot,
    timeLimit: 110,
    storyFlag: 'angkot',
    steps: [
      { label: 'Halte 1/4 · Kampung Melati', x: -42, z: 80, radius: 6.5, stopBonus: 25000 },
      { label: 'Halte 2/4 · Pantai Palma', x: 0, z: 80, radius: 6.5, stopBonus: 25000 },
      { label: 'Halte 3/4 · Pelabuhan Bahari', x: 56, z: 80, radius: 6.5, stopBonus: 25000 },
      { label: 'Halte 4/4 · Alun-Alun Selatan', x: 0, z: 24, radius: 7.0, stopBonus: 25000 },
    ],
  },
  balap_pantai: {
    id: 'balap_pantai',
    title: 'BALAP PANTAI vs AI',
    reward: MISSION_REWARDS.balap_pantai,
    timeLimit: 110,
    isRace: true,
    storyFlag: 'balap',
    steps: [
      { label: 'Start 1/5 · Palma Boulevard Barat', x: -56, z: 84, radius: 7.5 },
      { label: 'CP 2/5 · Pantai Palma', x: 0, z: 84, radius: 7.5 },
      { label: 'CP 3/5 · Tikungan Pelabuhan Timur', x: 84, z: 84, radius: 8.0 },
      { label: 'CP 4/5 · Jalur Timur Utara', x: 84, z: 0, radius: 8.0 },
      { label: 'Finish 5/5 · Alun-Alun Timur', x: 28, z: 28, radius: 8.5 },
    ],
  },
  antar_ikan: {
    id: 'antar_ikan',
    title: 'ANTAR IKAN FESTIVAL',
    reward: MISSION_REWARDS.antar_ikan,
    timeLimit: 95,
    storyFlag: 'ikan_climax',
    steps: [
      { label: 'Muat ikan segar dari Kapten Bahar (Pelabuhan)', x: 52, z: 72, radius: 6.5 },
      { label: 'Kirim cepat ke Pasar Rakyat Pak Darto!', x: 0, z: -2, radius: 7.0 },
    ],
  },
};

export const MISSION_ORDER = [
  'antar_pecel_lele',
  'ojek_penumpang',
  'narik_angkot',
  'balap_pantai',
  'antar_ikan',
];

/**
 * GTA-style Mission Manager supporting:
 * - 5 complete Indonesian missions with Rupiah rewards
 * - Ojek pillion passenger mounting callback
 * - Angkot halte bonuses
 * - Head-to-head Beach Race against an AI Rival vehicle
 * - Repeatable missions on failure + Story completion climax
 */
export class MissionSystem {
  constructor(scene, sound) {
    this.scene = scene;
    this.sound = sound;
    this.active = null;
    this.stepIdx = 0;
    this.timeLeft = 0;
    this.completedIds = new Set();
    this.orderIdx = 0;
    this.lastFailedId = null;

    this.onNotify = null;
    this.onCashEarned = null;
    this.onCompleteMission = null;
    this.onEvent = null; // (eventName, mission) => void

    this.beacon = this.createBeacon();
    this.beacon.visible = false;
    this.scene.add(this.beacon);
  }

  createBeacon() {
    const g = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(2.5, 0.16, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    ring.position.y = 0.25;
    g.add(ring);

    const beamGeo = new THREE.CylinderGeometry(1.9, 2.3, 20, 18, 1, true);
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = 10;
    g.add(beam);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.7, 1.4, 4),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    arrow.rotation.x = Math.PI;
    arrow.position.y = 5.4;
    g.add(arrow);
    g.userData.arrow = arrow;
    return g;
  }

  get completedCount() {
    return this.completedIds.size;
  }

  startMission(id) {
    const def = MISSIONS[id];
    if (!def) return;
    if (this.active && this.active.isRace) this.onEvent?.('clear_race', this.active);
    this.onEvent?.('unmount_passenger', def);

    this.active = def;
    this.stepIdx = 0;
    this.timeLeft = def.timeLimit || 0;
    this.lastFailedId = null;
    this.syncBeacon();
    if (def.isRace) this.onEvent?.('start_race', def);
    this.onNotify?.(`MISI DIMULAI · ${def.title}`, def.steps[0].label);
  }

  startNextSuggested() {
    if (this.lastFailedId) {
      this.startMission(this.lastFailedId);
      return;
    }
    const nextUnfinished = MISSION_ORDER.find((id) => !this.completedIds.has(id));
    if (nextUnfinished) {
      this.startMission(nextUnfinished);
      return;
    }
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
    this.beacon.position.set(step.x, getGroundHeight(step.x, step.z), step.z);
  }

  setOutdoorVisible(isOutdoor) {
    this.beacon.visible = isOutdoor && Boolean(this.currentStep);
  }

  update(dt, elapsed, playerPos, isOutdoor, rivalInfo = null) {
    if (!this.active || !this.currentStep) return;

    if (dt > 0 && this.active.timeLimit > 0) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        const failed = this.active;
        this.lastFailedId = failed.id;
        this.active = null;
        this.beacon.visible = false;
        this.onEvent?.('unmount_passenger', failed);
        if (failed.isRace) this.onEvent?.('clear_race', failed);
        this.onNotify?.('WAKTU HABIS', `Misi ${failed.title} gagal — tekan MISI untuk ulang.`);
        return;
      }
    }

    this.beacon.visible = isOutdoor;
    if (!isOutdoor) return;

    this.beacon.rotation.y = elapsed * 1.4;
    const arrow = this.beacon.userData.arrow;
    if (arrow) arrow.position.y = 5.4 + Math.sin(elapsed * 4.5) * 0.55;

    const step = this.currentStep;
    const dist = Math.hypot(playerPos.x - step.x, playerPos.z - step.z);
    if (dist <= step.radius) {
      if (step.onReach) this.onEvent?.(step.onReach, this.active);
      if (step.stopBonus) {
        this.onCashEarned?.(step.stopBonus);
        this.onNotify?.(`PENUMPANG NAIK · +${formatRp(step.stopBonus)}`, step.label);
      }

      this.stepIdx++;
      if (this.stepIdx >= this.active.steps.length) {
        const finished = this.active;
        let reward = finished.reward;
        let titleNote = `${finished.title} tuntas!`;
        if (finished.isRace && rivalInfo && rivalInfo.rivalFinishedFirst) {
          reward = Math.round(finished.reward * 0.4);
          titleNote = `Finis ke-2! Tetap dapat ${formatRp(reward)}.`;
        }
        this.completedIds.add(finished.id);
        this.active = null;
        this.beacon.visible = false;
        this.onEvent?.('unmount_passenger', finished);
        if (finished.isRace) this.onEvent?.('clear_race', finished);
        this.sound?.playMissionComplete();
        this.onCashEarned?.(reward);
        this.onCompleteMission?.(finished.id, reward);
        if (finished.id === 'antar_ikan') {
          this.onNotify?.(`PASAR RAKYAT SELAMAT! · +${formatRp(reward)}`, 'Festival warga sukses, pengembang mundur!');
        } else {
          this.onNotify?.(`MISI SELESAI · +${formatRp(reward)}`, titleNote);
        }
      } else {
        this.sound?.playCash();
        this.syncBeacon();
        this.onNotify?.(this.active.title, this.currentStep.label);
      }
    }
  }
}
