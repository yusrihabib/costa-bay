import * as THREE from 'three';
import { CharacterAnimator } from '../engine/CharacterAnimator.js';
import { formatRp, FOOD_ITEMS } from '../config/Economy.js';

/**
 * Indonesian enterable 3D interiors with accurate furniture colliders:
 * - safehouse (Rumah Kontrakan Kampung Melati — istirahat & garasi)
 * - cafe (Warkop Palma — Kopi Tubruk Rp5.000, Es Kelapa Rp10.000, Maya)
 * - market (Pasar Rakyat Alun-Alun — Pak Darto, kuliner & cerita)
 */
export class InteriorManager {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.activeRoom = null;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this.builtRooms = new Map();
    this.returnInfo = null;
    this.indoorAnimators = [];
  }

  get isInside() {
    return this.activeRoom !== null;
  }

  async enter(doorInfo, onReady) {
    await this.assets.loadInteriors();
    this.returnInfo = doorInfo;
    if (!this.builtRooms.has(doorInfo.id)) {
      this.builtRooms.set(doorInfo.id, this.buildRoom(doorInfo.id));
    }
    for (const [id, r] of this.builtRooms.entries()) {
      r.group.visible = id === doorInfo.id;
    }
    this.activeRoom = this.builtRooms.get(doorInfo.id);
    this.root.visible = true;
    if (onReady) onReady(this.activeRoom);
  }

  exit() {
    const ret = this.returnInfo;
    this.activeRoom = null;
    this.root.visible = false;
    return ret;
  }

  placeProp(group, key, x, z, { targetHeight = null, scale = 1, rotY = 0, y = 0, colliders = null, solid = false } = {}) {
    if (!this.assets.has(key)) return null;
    const raw = this.assets.cloneStatic(key);
    const isAsia = this.assets.isAsia(key);
    const fitted = this.assets.fitModel(raw, { targetHeight, scale, rotY, isAsia });
    fitted.position.set(x, y, z);
    group.add(fitted);
    if (solid && colliders) {
      fitted.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(fitted);
      colliders.push({
        minX: box.min.x + 0.08,
        maxX: box.max.x - 0.08,
        minZ: box.min.z + 0.08,
        maxZ: box.max.z - 0.08,
      });
    }
    return fitted;
  }

  createRoomShell(group, { w, d, h, floorColor, wallColor, accentColor }) {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.78 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: 0xf6efe6, roughness: 0.92 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = h;
    group.add(ceil);

    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.82 });

    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), accentMat);
    back.position.set(0, h / 2, -d / 2);
    back.receiveShadow = true;
    group.add(back);

    const front = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), wallMat);
    front.position.set(0, h / 2, d / 2);
    group.add(front);

    const left = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, d), wallMat);
    left.position.set(-w / 2, h / 2, 0);
    group.add(left);

    const right = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, d), wallMat);
    right.position.set(w / 2, h / 2, 0);
    group.add(right);

    const win = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 1.9),
      new THREE.MeshBasicMaterial({ color: 0xffe4b8 })
    );
    win.rotation.y = Math.PI / 2;
    win.position.set(-w / 2 + 0.2, 2.5, -0.5);
    group.add(win);

    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 2.6, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.7 })
    );
    doorFrame.position.set(0, 1.3, d / 2 - 0.02);
    group.add(doorFrame);

    const mainLight = new THREE.PointLight(0xffe6bf, 36, 22, 1.4);
    mainLight.position.set(0, h - 0.7, 0);
    group.add(mainLight);

    const exitBeacon = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.07, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    exitBeacon.rotation.x = Math.PI / 2;
    exitBeacon.position.set(0, 0.06, d / 2 - 1.25);
    group.add(exitBeacon);
  }

  addIndoorNpc(group, key, x, z, rotY, meta) {
    const useKey = this.assets.has(key) ? key : 'ojol_rider';
    const raw = this.assets.cloneSkinned(useKey);
    const isAsia = this.assets.isAsia(useKey);
    const model = this.assets.fitModel(raw, { isAsia, rotY, targetHeight: isAsia ? null : 1.76 });
    model.position.set(x, 0, z);
    group.add(model);
    const animator = new CharacterAnimator(raw, this.assets.getAnimations(useKey), { hasKain: Boolean(meta.hasKain) });
    this.indoorAnimators.push(animator);
    return { ...meta, x, z, mesh: model, animator };
  }

  buildRoom(id) {
    const group = new THREE.Group();
    this.root.add(group);
    const interactables = [];
    const indoorNpcs = [];
    const colliders = [];

    if (id === 'safehouse') {
      const w = 12, d = 10, h = 4.4;
      this.createRoomShell(group, { w, d, h, floorColor: 0xc9ab88, wallColor: 0xf4eadc, accentColor: 0xdfcdb4 });

      this.placeProp(group, 'int_carpet', -1.8, -0.3, { scale: 0.45, y: 0.03 });
      this.placeProp(group, 'int_couch', -2.8, -2.5, { targetHeight: 1.15, rotY: 0.15, colliders, solid: true });
      this.placeProp(group, 'wooden_table', -1.8, -0.3, { colliders, solid: true });
      this.placeProp(group, 'int_lamp', -1.8, -0.3, { targetHeight: 0.52, y: 0.75 });
      this.placeProp(group, 'int_bed', 3.4, -2.6, { targetHeight: 1.05, colliders, solid: true });
      this.placeProp(group, 'int_bookshelf', 5.2, 0.5, { targetHeight: 2.25, rotY: -Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'int_fridge', -5.0, 2.2, { targetHeight: 2.1, rotY: Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'int_plant_1', -4.9, -3.9, { targetHeight: 1.55, colliders, solid: true });
      this.placeProp(group, 'wooden_chair', 1.2, 1.4, { rotY: -0.6, colliders, solid: true });

      interactables.push({ id: 'rest_bed', label: 'ISTIRAHAT', x: 2.4, z: -1.4, radius: 2.2, action: 'heal' });
      interactables.push({ id: 'open_garage', label: 'GARASI', x: -3.2, z: 2.6, radius: 2.2, action: 'garage' });

      return {
        id,
        name: 'RUMAH KONTRAKAN · MELATI',
        bounds: { minX: -w / 2 + 0.8, maxX: w / 2 - 0.8, minZ: -d / 2 + 0.9, maxZ: d / 2 - 0.8 },
        spawn: { x: 0, z: d / 2 - 2.3, yaw: Math.PI },
        exit: { x: 0, z: d / 2 - 1.25 },
        interactables, indoorNpcs, colliders, group,
      };
    }

    if (id === 'cafe') {
      const w = 13, d = 11, h = 4.5;
      this.createRoomShell(group, { w, d, h, floorColor: 0xd8be9e, wallColor: 0xfaefe1, accentColor: 0xc97b4c });

      this.placeProp(group, 'int_cabinet', -2.4, -4.1, { targetHeight: 1.0, colliders, solid: true });
      this.placeProp(group, 'int_cabinet', -0.4, -4.1, { targetHeight: 1.0, colliders, solid: true });
      this.placeProp(group, 'int_oven', 1.7, -4.1, { targetHeight: 1.05, colliders, solid: true });
      this.placeProp(group, 'int_fridge', 4.2, -4.1, { targetHeight: 2.1, colliders, solid: true });
      this.placeProp(group, 'int_lamp', -0.4, -4.0, { targetHeight: 0.45, y: 1.0 });

      this.placeProp(group, 'wooden_table', -3.6, 0.2, { colliders, solid: true });
      this.placeProp(group, 'plastic_chair', -4.7, 0.2, { rotY: Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'plastic_chair', -2.5, 0.2, { rotY: -Math.PI / 2, colliders, solid: true });

      this.placeProp(group, 'wooden_table', 3.4, 0.8, { colliders, solid: true });
      this.placeProp(group, 'wooden_chair', 2.2, 0.8, { rotY: Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'wooden_chair', 4.6, 0.8, { rotY: -Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'int_carpet', 0, 0.8, { scale: 0.45, y: 0.03 });

      indoorNpcs.push(this.addIndoorNpc(group, 'shopkeeper', -1.2, -2.7, 0, {
        id: 'maya',
        name: 'Maya',
        role: 'Pemilik Warkop Palma',
        greeting: 'Selamat datang di dalam Warkop Palma! Mau Kopi Tubruk Rp5.000 atau Es Kelapa Rp10.000?',
        options: [
          { label: `Beli Kopi Tubruk (${formatRp(FOOD_ITEMS.kopi.price)})`, action: { type: 'buy_food', itemId: 'kopi' } },
          { label: `Beli Es Kelapa (${formatRp(FOOD_ITEMS.es_kelapa.price)})`, action: { type: 'buy_food', itemId: 'es_kelapa' } },
          { label: 'Narik Angkot (Rp250.000)', action: { type: 'start_mission', id: 'narik_angkot' } },
        ],
      }));

      interactables.push({ id: 'buy_coffee', label: 'KOPI (Rp5rb)', x: 0.8, z: -2.6, radius: 2.2, action: 'coffee' });

      return {
        id,
        name: 'WARKOP PALMA · PANTAI',
        bounds: { minX: -w / 2 + 0.8, maxX: w / 2 - 0.8, minZ: -d / 2 + 1.8, maxZ: d / 2 - 0.8 },
        spawn: { x: 0, z: d / 2 - 2.4, yaw: Math.PI },
        exit: { x: 0, z: d / 2 - 1.25 },
        interactables, indoorNpcs, colliders, group,
      };
    }

    // Pasar Rakyat
    const w = 13, d = 11, h = 4.6;
    this.createRoomShell(group, { w, d, h, floorColor: 0xd8d3c8, wallColor: 0xf3f5f7, accentColor: 0x2f7e6c });

    this.placeProp(group, 'int_bookshelf', -4.8, -2.5, { targetHeight: 2.3, rotY: Math.PI / 2, colliders, solid: true });
    this.placeProp(group, 'int_fridge', 4.9, -2.8, { targetHeight: 2.2, rotY: -Math.PI / 2, colliders, solid: true });
    this.placeProp(group, 'goods_sack', -4.2, 2.0, { colliders, solid: true });
    this.placeProp(group, 'wooden_crate', 4.2, 2.0, { colliders, solid: true });
    this.placeProp(group, 'wooden_table', 0, 0.2, { colliders, solid: true });

    indoorNpcs.push(this.addIndoorNpc(group, 'villager_man', 0.4, -2.5, 0, {
      id: 'pak_darto',
      name: 'Pak Darto',
      role: 'Ketua Pasar Rakyat',
      hasKain: true,
      greeting: 'Terima kasih sudah mampir! Bantu kami membuktikan Pasar Rakyat Costa Bay tetap ramai agar tidak digusur pengembang.',
      options: [
        { label: 'Antar Ikan Festival (Rp500.000)', action: { type: 'start_mission', id: 'antar_ikan' } },
        { label: `Makan Bakso (${formatRp(FOOD_ITEMS.bakso.price)})`, action: { type: 'buy_food', itemId: 'bakso' } },
      ],
    }));

    interactables.push({ id: 'market_contract', label: 'MISI PASAR', x: -1.8, z: -2.4, radius: 2.2, action: 'mission_fish' });

    return {
      id,
      name: 'PASAR RAKYAT · ALUN-ALUN',
      bounds: { minX: -w / 2 + 0.8, maxX: w / 2 - 0.8, minZ: -d / 2 + 1.8, maxZ: d / 2 - 0.8 },
      spawn: { x: 0, z: d / 2 - 2.4, yaw: Math.PI },
      exit: { x: 0, z: d / 2 - 1.25 },
      interactables, indoorNpcs, colliders, group,
    };
  }

  update(dt) {
    if (!this.activeRoom) return;
    for (let i = 0; i < this.indoorAnimators.length; i++) {
      this.indoorAnimators[i].update(dt, { speed: 0, talking: true });
    }
  }
}
