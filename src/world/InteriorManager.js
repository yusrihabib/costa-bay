import * as THREE from 'three';
import { CharacterRig } from '../engine/CharacterRig.js';

/**
 * Manages 3 enterable, richly furnished 3D interior rooms built from Quaternius CC0 models:
 * - safehouse (Sunset Villas)
 * - cafe (Café Palma)
 * - market (Coastal Market)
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
    this.indoorRigs = [];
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
    const raw = this.assets.cloneStatic(key);
    const fitted = this.assets.fitModel(raw, { targetHeight, scale, rotY });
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
    // Floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.78 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // Ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color: 0xf6efe6, roughness: 0.9 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = h;
    group.add(ceil);

    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.82 });

    // Back wall (accent)
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), accentMat);
    back.position.set(0, h / 2, -d / 2);
    back.receiveShadow = true;
    group.add(back);

    // Front wall (with doorway visual)
    const front = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.35), wallMat);
    front.position.set(0, h / 2, d / 2);
    group.add(front);

    // Left & right walls
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, d), wallMat);
    left.position.set(-w / 2, h / 2, 0);
    left.receiveShadow = true;
    group.add(left);

    const right = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, d), wallMat);
    right.position.set(w / 2, h / 2, 0);
    right.receiveShadow = true;
    group.add(right);

    // Sunlit tropical window glow on left wall
    const win = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 2.0),
      new THREE.MeshBasicMaterial({ color: 0xffe4b8 })
    );
    win.rotation.y = Math.PI / 2;
    win.position.set(-w / 2 + 0.2, 2.5, -0.5);
    group.add(win);

    // Door frame on front wall
    const doorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 2.6, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.7 })
    );
    doorFrame.position.set(0, 1.3, d / 2 - 0.02);
    group.add(doorFrame);

    // Warm indoor lights
    const mainLight = new THREE.PointLight(0xffe6bf, 32, 22, 1.5);
    mainLight.position.set(0, h - 0.7, 0);
    group.add(mainLight);

    const accentLight = new THREE.PointLight(0xffc98b, 16, 14, 1.6);
    accentLight.position.set(-w * 0.28, 2.6, -d * 0.22);
    group.add(accentLight);

    // Glowing exit ring right in front of door
    const exitBeacon = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.07, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    exitBeacon.rotation.x = Math.PI / 2;
    exitBeacon.position.set(0, 0.06, d / 2 - 1.25);
    group.add(exitBeacon);
  }

  addIndoorNpc(group, charKey, x, z, rotY, npcMeta) {
    const raw = this.assets.cloneSkinned(charKey);
    const model = this.assets.fitModel(raw, { targetHeight: 1.78, rotY });
    model.position.set(x, 0, z);
    group.add(model);
    const rig = new CharacterRig(raw);
    this.indoorRigs.push(rig);
    return { ...npcMeta, x, z, mesh: model, rig };
  }

  buildRoom(id) {
    const group = new THREE.Group();
    this.root.add(group);
    const interactables = [];
    const indoorNpcs = [];
    const colliders = [];

    if (id === 'safehouse') {
      const w = 12, d = 10, h = 4.4;
      this.createRoomShell(group, { w, d, h, floorColor: 0xc89b6e, wallColor: 0xf4eadc, accentColor: 0xe6d4bc });

      this.placeProp(group, 'int_carpet', -1.8, -0.3, { scale: 0.45, y: 0.03 });
      this.placeProp(group, 'int_couch', -2.8, -2.5, { targetHeight: 1.15, rotY: 0.15, colliders, solid: true });
      this.placeProp(group, 'int_table_round', -1.8, -0.3, { targetHeight: 0.72, colliders, solid: true });
      this.placeProp(group, 'int_lamp', -1.8, -0.3, { targetHeight: 0.52, y: 0.72 });
      this.placeProp(group, 'int_bed', 3.4, -2.6, { targetHeight: 1.05, rotY: 0, colliders, solid: true });
      this.placeProp(group, 'int_bookshelf', 5.2, 0.5, { targetHeight: 2.25, rotY: -Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'int_fridge', -5.0, 2.2, { targetHeight: 2.1, rotY: Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'int_plant_1', -4.9, -3.9, { targetHeight: 1.55, colliders, solid: true });
      this.placeProp(group, 'int_plant_2', 4.9, 3.6, { targetHeight: 1.35, colliders, solid: true });
      this.placeProp(group, 'int_chair_1', 1.2, 1.4, { targetHeight: 1.0, rotY: -0.6, colliders, solid: true });

      interactables.push({
        id: 'rest_bed',
        label: 'ISTIRAHAT (PULIHKAN STAMINA)',
        x: 2.4,
        z: -1.4,
        radius: 2.2,
        action: 'heal',
      });

      return {
        id,
        name: 'SAFEHOUSE · SUNSET VILLAS',
        bounds: { minX: -w / 2 + 0.8, maxX: w / 2 - 0.8, minZ: -d / 2 + 0.9, maxZ: d / 2 - 0.8 },
        spawn: { x: 0, z: d / 2 - 2.3, yaw: Math.PI },
        exit: { x: 0, z: d / 2 - 1.25 },
        interactables,
        indoorNpcs,
        colliders,
        group,
      };
    }

    if (id === 'cafe') {
      const w = 13, d = 11, h = 4.5;
      this.createRoomShell(group, { w, d, h, floorColor: 0xd8be9e, wallColor: 0xfaefe1, accentColor: 0xd98a5f });

      this.placeProp(group, 'int_cabinet', -2.4, -4.1, { targetHeight: 1.0, colliders, solid: true });
      this.placeProp(group, 'int_cabinet', -0.4, -4.1, { targetHeight: 1.0, colliders, solid: true });
      this.placeProp(group, 'int_oven', 1.7, -4.1, { targetHeight: 1.05, colliders, solid: true });
      this.placeProp(group, 'int_fridge', 4.2, -4.1, { targetHeight: 2.1, colliders, solid: true });
      this.placeProp(group, 'int_lamp', -0.4, -4.0, { targetHeight: 0.45, y: 1.0 });

      this.placeProp(group, 'int_table_round', -3.6, 0.2, { targetHeight: 0.82, colliders, solid: true });
      this.placeProp(group, 'int_chair_1', -4.7, 0.2, { targetHeight: 0.95, rotY: Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'int_chair_1', -2.5, 0.2, { targetHeight: 0.95, rotY: -Math.PI / 2, colliders, solid: true });

      this.placeProp(group, 'int_table_large', 3.4, 0.8, { targetHeight: 0.84, colliders, solid: true });
      this.placeProp(group, 'int_chair_2', 2.0, 0.8, { targetHeight: 0.98, rotY: Math.PI / 2, colliders, solid: true });
      this.placeProp(group, 'int_chair_2', 4.8, 0.8, { targetHeight: 0.98, rotY: -Math.PI / 2, colliders, solid: true });

      this.placeProp(group, 'int_plant_1', -5.4, -4.2, { targetHeight: 1.75, colliders, solid: true });
      this.placeProp(group, 'int_plant_2', 5.4, 3.8, { targetHeight: 1.55, colliders, solid: true });
      this.placeProp(group, 'int_carpet', 0, 0.8, { scale: 0.45, y: 0.03 });

      indoorNpcs.push(this.addIndoorNpc(group, 'char_woman', -1.2, -2.7, 0, {
        id: 'maya',
        name: 'Maya',
        role: 'Barista Café Palma',
        personality: 'ramah, tahu semua gosip balap pantai dan rute cepat di Costa Bay',
      }));

      interactables.push({
        id: 'buy_coffee',
        label: 'BELI ESPRESSO (Rp5.000 · SPEED BOOST)',
        x: 0.8,
        z: -2.6,
        radius: 2.2,
        action: 'coffee',
      });

      return {
        id,
        name: 'CAFÉ PALMA · BEACHFRONT',
        bounds: { minX: -w / 2 + 0.8, maxX: w / 2 - 0.8, minZ: -d / 2 + 1.8, maxZ: d / 2 - 0.8 },
        spawn: { x: 0, z: d / 2 - 2.4, yaw: Math.PI },
        exit: { x: 0, z: d / 2 - 1.25 },
        interactables,
        indoorNpcs,
        colliders,
        group,
      };
    }

    const w = 13, d = 11, h = 4.6;
    this.createRoomShell(group, { w, d, h, floorColor: 0xd9d5cc, wallColor: 0xf3f5f7, accentColor: 0x3b8f7a });

    this.placeProp(group, 'int_bookshelf', -4.8, -2.5, { targetHeight: 2.3, rotY: Math.PI / 2, colliders, solid: true });
    this.placeProp(group, 'int_bookshelf', -4.8, 1.2, { targetHeight: 2.3, rotY: Math.PI / 2, colliders, solid: true });
    this.placeProp(group, 'int_fridge', 4.9, -2.8, { targetHeight: 2.2, rotY: -Math.PI / 2, colliders, solid: true });
    this.placeProp(group, 'int_fridge', 4.9, 0.2, { targetHeight: 2.2, rotY: -Math.PI / 2, colliders, solid: true });
    this.placeProp(group, 'int_cabinet', -0.8, -3.9, { targetHeight: 1.0, colliders, solid: true });
    this.placeProp(group, 'int_cabinet', 1.2, -3.9, { targetHeight: 1.0, colliders, solid: true });
    this.placeProp(group, 'int_table_large', 0, 0.2, { targetHeight: 0.85, colliders, solid: true });
    this.placeProp(group, 'int_plant_2', -5.2, 4.1, { targetHeight: 1.5, colliders, solid: true });
    this.placeProp(group, 'int_plant_1', 5.1, 4.0, { targetHeight: 1.6, colliders, solid: true });

    indoorNpcs.push(this.addIndoorNpc(group, 'char_suit', 0.4, -2.5, 0, {
      id: 'rico',
      name: 'Rico',
      role: 'Manajer Coastal Market',
      personality: 'tegas tapi dermawan, sering butuh kurir cepat keliling Costa Bay dengan bayaran tinggi',
    }));

    interactables.push({
      id: 'market_contract',
      label: 'AMBIL KONTRAK KURIR',
      x: -1.8,
      z: -2.4,
      radius: 2.2,
      action: 'mission_vip',
    });

    return {
      id,
      name: 'COASTAL MARKET · PLAZA',
      bounds: { minX: -w / 2 + 0.8, maxX: w / 2 - 0.8, minZ: -d / 2 + 1.8, maxZ: d / 2 - 0.8 },
      spawn: { x: 0, z: d / 2 - 2.4, yaw: Math.PI },
      exit: { x: 0, z: d / 2 - 1.25 },
      interactables,
      indoorNpcs,
      colliders,
      group,
    };
  }

  update(dt) {
    if (!this.activeRoom) return;
    for (const rig of this.indoorRigs) {
      rig.update(dt, { speed: 0, talking: true });
    }
  }
}
